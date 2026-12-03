import { Hono } from "hono";
import { prisma } from "../prisma";
import { auth } from "../auth";
import { authGuard } from "../middleware/auth-guard";
import { sendPushToUsers } from "../lib/push";
import {
  publishDmMessageCreated,
  publishUserInboxUpdated,
  publishDmPinUpdated,
} from "../lib/realtime-hub";
import { MAX_CHAT_PINS } from "../lib/ensure-pinned-message-schema";
import { env } from "../env";
import {
  assertParticipantsShareWorkspaceWithCreator,
  assertPersonalGroupParticipantsAllowed,
  listGroupMemberCandidates,
  resolveGroupConversationContext,
} from "../lib/group-conversation-workspace";
import {
  canMessage,
  dmMessagingStatusFromPermission,
  isBlockedEitherWay,
  messagePermissionErrorMessage,
} from "../lib/messaging-permission";
import { recordAccountActivity } from "../lib/account-activity";
import { buildDmPairKey } from "../lib/dm-pair-key";
import {
  canDeleteGroup,
  canManageGroupAdmins,
  canAddGroupMembers,
  canManageGroupMembers,
  canRemoveGroupParticipant,
  canTransferGroupOwnership,
  formatGroupParticipants,
} from "../lib/group-conversation-roles";
import {
  deleteReplacedStorageObject,
  deleteOwnedStorageUrls,
  deleteStorageObjectByUrlIfOwned,
} from "../lib/firebase-storage";
import type { ConversationParticipantRole } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { serializeWorkplaceConnectedUser } from "../lib/workplace-connected";
import { isConnectionActiveNow } from "../lib/presence";
import {
  assertNoBlockedPairsInVoluntaryGroup,
  findBlockedDirectMentionIds,
} from "../lib/relationship-blocks";
import {
  copySenecaGenerationToChatMedia,
  SenecaChatMediaError,
} from "../lib/seneca-chat-media";
import { postConversationSystemMessage } from "../lib/conversation-system-message";
import { ensureWorkspaceChatsForUser } from "../lib/workspace-chat";

type Variables = {
  user: typeof auth.$Infer.Session.user | null;
  session: typeof auth.$Infer.Session.session | null;
};

const dmsRouter = new Hono<{ Variables: Variables }>();
dmsRouter.use("*", authGuard);

const participantUserSelect = {
  id: true,
  name: true,
  email: true,
  image: true,
  _count: { select: { teamMembers: true } },
} as const;

const conversationListUserSelect = {
  ...participantUserSelect,
  lastActiveAt: true,
  showActiveStatus: true,
} as const;

async function getGroupParticipant(conversationId: string, userId: string) {
  return prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    include: {
      conversation: {
        select: {
          id: true,
          isGroup: true,
          image: true,
          teamId: true,
          workspaceChatKey: true,
        },
      },
    },
  });
}

function workspaceChatForbidden() {
  return {
    error: {
      message:
        "This is your workspace chat. Membership follows the workspace roster — leave or manage members from Workspace settings.",
      code: "WORKSPACE_CHAT_LOCKED",
    },
  };
}

function myGroupRole(
  participants: Array<{ userId: string; role: ConversationParticipantRole }>,
  userId: string,
): ConversationParticipantRole | null {
  return (
    participants.find((participant) => participant.userId === userId)?.role ??
    null
  );
}

// GET /api/dms - list all conversations for current user
dmsRouter.get("/", async (c) => {
  const user = c.get("user")!;

  // Lazy backfill: every workspace membership gets a Chat-tab workplace thread.
  try {
    await ensureWorkspaceChatsForUser(user.id);
  } catch (err) {
    console.warn("[dms] ensure workspace chats failed", err);
  }

  const participations = await prisma.conversationParticipant.findMany({
    where: { userId: user.id, hiddenAt: null },
    include: {
      conversation: {
        include: {
          participants: {
            include: {
              user: { select: conversationListUserSelect },
            },
          },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: {
              sender: { select: { id: true, name: true, image: true } },
            },
          },
        },
      },
    },
    orderBy: { conversation: { updatedAt: "desc" } },
  });

  const directOtherIds = Array.from(
    new Set(
      participations.flatMap((participation) =>
        participation.conversation.isGroup
          ? []
          : participation.conversation.participants
              .filter((participant) => participant.userId !== user.id)
              .map((participant) => participant.userId),
      ),
    ),
  );
  const [connectionRows, blocks] =
    directOtherIds.length === 0
      ? [[], []]
      : await Promise.all([
          prisma.connection.findMany({
            where: {
              status: { in: ["accepted", "reconnect_required"] },
              OR: [
                { requesterId: user.id, recipientId: { in: directOtherIds } },
                { recipientId: user.id, requesterId: { in: directOtherIds } },
              ],
            },
            select: { requesterId: true, recipientId: true, status: true },
          }),
          prisma.userBlock.findMany({
            where: {
              OR: [
                { blockerId: user.id, blockedId: { in: directOtherIds } },
                { blockedId: user.id, blockerId: { in: directOtherIds } },
              ],
            },
            select: { blockerId: true, blockedId: true },
          }),
        ]);
  const acceptedIds = new Set(
    connectionRows
      .filter((row) => row.status === "accepted")
      .map((row) =>
        row.requesterId === user.id ? row.recipientId : row.requesterId,
      ),
  );
  const reconnectRequiredIds = new Set(
    connectionRows
      .filter((row) => row.status === "reconnect_required")
      .map((row) =>
        row.requesterId === user.id ? row.recipientId : row.requesterId,
      ),
  );
  const blockedIds = new Set(
    blocks.map((row) =>
      row.blockerId === user.id ? row.blockedId : row.blockerId,
    ),
  );
  const messagingStatusByPersonId = new Map<
    string,
    "blocked_by_me" | "connection_required" | "unavailable"
  >();
  for (const row of blocks) {
    const otherId = row.blockerId === user.id ? row.blockedId : row.blockerId;
    // If both people blocked each other, the viewer should still be offered
    // their own unblock action rather than the generic privacy-safe state.
    if (row.blockerId === user.id || !messagingStatusByPersonId.has(otherId)) {
      messagingStatusByPersonId.set(
        otherId,
        row.blockerId === user.id ? "blocked_by_me" : "unavailable",
      );
    }
  }
  for (const personId of reconnectRequiredIds) {
    if (!messagingStatusByPersonId.has(personId)) {
      messagingStatusByPersonId.set(personId, "connection_required");
    }
  }
  // After Remove connection there is no Connection row. Re-evaluate so an old
  // 1:1 thread stays readable but the composer locks unless workspace/group/privacy allows.
  const unresolvedDirectIds = directOtherIds.filter(
    (personId) =>
      !messagingStatusByPersonId.has(personId) && !acceptedIds.has(personId),
  );
  if (unresolvedDirectIds.length > 0) {
    await Promise.all(
      unresolvedDirectIds.map(async (personId) => {
        const permission = await canMessage(user.id, personId);
        if (!permission.allowed) {
          messagingStatusByPersonId.set(
            personId,
            dmMessagingStatusFromPermission(permission),
          );
        }
      }),
    );
  }
  const serializeListUser = (
    participant: (typeof participations)[number]["conversation"]["participants"][number]["user"],
  ) => {
    const { lastActiveAt, showActiveStatus, ...userWithCount } = participant;
    const connectionAccepted = acceptedIds.has(participant.id);
    const blockedEitherWay = blockedIds.has(participant.id);
    const canSharePresence = connectionAccepted && !blockedEitherWay && showActiveStatus;
    return {
      ...serializeWorkplaceConnectedUser(userWithCount),
      activeNow: isConnectionActiveNow({
        connectionAccepted,
        blockedEitherWay,
        showActiveStatus,
        lastActiveAt,
      }),
      // Only when they opted into status — never leak a timestamp they hid.
      lastActiveAt: canSharePresence && lastActiveAt ? lastActiveAt.toISOString() : null,
    };
  };

  const conversations = await Promise.all(
    participations.map(async (p) => {
      const conv = p.conversation;
      const rawLastMessage = conv.messages[0] ?? null;
      // After delete-for-me, preview only messages newer than this user's clear point.
      const lastMessage =
        p.clearedAt &&
        rawLastMessage &&
        rawLastMessage.createdAt <= p.clearedAt
          ? null
          : rawLastMessage;

      if (conv.isGroup) {
        const isWorkspaceChat = !!conv.workspaceChatKey;
        const workspaceContext = await resolveGroupConversationContext(
          user.id,
          conv.participants.map((cp) => cp.userId),
          conv.teamId,
        );

        return {
          id: conv.id,
          type: isWorkspaceChat ? ("WORKSPACE" as const) : ("GROUP" as const),
          isGroup: true,
          isWorkspaceChat,
          name: conv.name,
          image: conv.image ?? null,
          teamId: conv.teamId ?? null,
          workspaceId: conv.teamId ?? null,
          participants: formatGroupParticipants(conv.participants),
          myRole: myGroupRole(conv.participants, user.id),
          recipient: null,
          workspaceContext,
          messagingStatus: "available" as const,
          lastMessage,
          createdAt: conv.createdAt,
          updatedAt: conv.updatedAt,
        };
      }

      const participantUsers = conv.participants.map((cp) =>
        serializeListUser(cp.user),
      );

      const other = conv.participants.find((cp) => cp.userId !== user.id);
      return {
        id: conv.id,
        type: "DIRECT" as const,
        isGroup: false,
        isWorkspaceChat: false,
        name: null,
        teamId: null,
        workspaceId: null,
        participants: participantUsers,
        recipient: other ? serializeListUser(other.user) : null,
        workspaceContext: null,
        messagingStatus: other
          ? (messagingStatusByPersonId.get(other.userId) ??
            ("available" as const))
          : ("unavailable" as const),
        lastMessage,
        createdAt: conv.createdAt,
        updatedAt: conv.updatedAt,
      };
    }),
  );

  return c.json({ data: conversations });
});

// POST /api/dms/find-or-create - get or create a DM conversation with another user
dmsRouter.post("/find-or-create", async (c) => {
  const user = c.get("user")!;
  const body = await c.req.json();
  const { recipientId } = body;

  if (!recipientId) {
    return c.json(
      {
        error: { message: "recipientId is required", code: "VALIDATION_ERROR" },
      },
      400,
    );
  }
  if (recipientId === user.id) {
    return c.json(
      { error: { message: "Cannot DM yourself", code: "VALIDATION_ERROR" } },
      400,
    );
  }

  const pairKey = buildDmPairKey(user.id, recipientId);

  const includeShape = {
    participants: {
      include: {
        user: { select: participantUserSelect },
      },
    },
    messages: {
      orderBy: { createdAt: "desc" as const },
      take: 1,
      include: { sender: { select: { id: true, name: true, image: true } } },
    },
  };

  const formatDm = (
    existing: {
      id: string;
      createdAt: Date;
      updatedAt: Date;
      participants: Array<{
        userId: string;
        user: {
          id: string;
          name: string | null;
          email: string | null;
          image: string | null;
          _count: { teamMembers: number };
        };
      }>;
      messages: Array<unknown>;
    },
    messagingStatus: "available" | "connection_required" | "unavailable",
    status: 200 | 201 = 200,
  ) => {
    const other = existing.participants.find((p) => p.userId !== user.id);
    return c.json(
      {
        data: {
          id: existing.id,
          type: "DIRECT" as const,
          isGroup: false,
          name: null,
          participants: existing.participants.map((cp) =>
            serializeWorkplaceConnectedUser(cp.user),
          ),
          recipient: other ? serializeWorkplaceConnectedUser(other.user) : null,
          messagingStatus,
          lastMessage: existing.messages[0] ?? null,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        },
      },
      status,
    );
  };

  // A block closes an existing thread too. Remove connection keeps history
  // readable; new sends still follow canMessage (workspace / group / privacy).
  const permission = await canMessage(user.id, recipientId);
  if (permission.reason === "blocked") {
    return c.json(
      {
        error: {
          message: messagePermissionErrorMessage("blocked"),
          code: "MESSAGING_BLOCKED",
        },
      },
      403,
    );
  }
  const threadMessagingStatus =
    dmMessagingStatusFromPermission(permission) === "available"
      ? ("available" as const)
      : ("connection_required" as const);

  const byKey = await prisma.conversation.findUnique({
    where: { dmPairKey: pairKey },
    include: includeShape,
  });
  if (byKey && !byKey.isGroup) {
    // Opening the thread again restores it after delete-for-me.
    await prisma.conversationParticipant.updateMany({
      where: {
        conversationId: byKey.id,
        userId: user.id,
        hiddenAt: { not: null },
      },
      data: { hiddenAt: null },
    });
    return formatDm(byKey, threadMessagingStatus);
  }

  // Legacy rows without dmPairKey
  const existing = await prisma.conversation.findFirst({
    where: {
      isGroup: false,
      participants: { every: { userId: { in: [user.id, recipientId] } } },
      AND: [
        { participants: { some: { userId: user.id } } },
        { participants: { some: { userId: recipientId } } },
      ],
    },
    include: includeShape,
  });

  if (existing) {
    await prisma.conversationParticipant.updateMany({
      where: {
        conversationId: existing.id,
        userId: user.id,
        hiddenAt: { not: null },
      },
      data: { hiddenAt: null },
    });
    if (!existing.dmPairKey) {
      try {
        await prisma.conversation.update({
          where: { id: existing.id },
          data: { dmPairKey: pairKey },
        });
      } catch (err) {
        if (
          !(
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === "P2002"
          )
        ) {
          throw err;
        }
        const winner = await prisma.conversation.findUnique({
          where: { dmPairKey: pairKey },
          include: includeShape,
        });
        if (winner) return formatDm(winner, threadMessagingStatus);
      }
    }
    return formatDm(existing, threadMessagingStatus);
  }

  if (!permission.allowed) {
    return c.json(
      {
        error: {
          message: messagePermissionErrorMessage(permission.reason),
          code: "MESSAGING_NOT_ALLOWED",
        },
      },
      403,
    );
  }

  try {
    let created = false;
    const conversation = await prisma.$transaction(async (tx) => {
      const raced = await tx.conversation.findUnique({
        where: { dmPairKey: pairKey },
        include: includeShape,
      });
      if (raced && !raced.isGroup) return raced;

      created = true;
      return tx.conversation.create({
        data: {
          isGroup: false,
          dmPairKey: pairKey,
          participants: {
            create: [{ userId: user.id }, { userId: recipientId }],
          },
        },
        include: includeShape,
      });
    });

    return formatDm(conversation, "available", created ? 201 : 200);
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const winner = await prisma.conversation.findUnique({
        where: { dmPairKey: pairKey },
        include: includeShape,
      });
      if (winner) return formatDm(winner, threadMessagingStatus);
    }
    throw err;
  }
});

// GET /api/dms/group-member-candidates — teammates across all of the user's workspaces
dmsRouter.get("/group-member-candidates", async (c) => {
  const user = c.get("user")!;
  const q = c.req.query("q")?.trim() ?? "";
  const teamId = c.req.query("teamId")?.trim() || null;
  const personal = c.req.query("scope")?.trim() === "personal";
  const candidates = await listGroupMemberCandidates(user.id, q, teamId, {
    personal,
  });
  return c.json({ data: candidates });
});

// POST /api/dms/seneca-image-media — make an owned ephemeral Seneca image durable for chat
dmsRouter.post("/seneca-image-media", async (c) => {
  const user = c.get("user")!;
  const body = await c.req.json<{ generationId?: unknown }>();
  const generationId =
    typeof body.generationId === "string" ? body.generationId.trim() : "";
  if (!generationId) {
    return c.json(
      {
        error: {
          message: "generationId is required",
          code: "GENERATION_ID_REQUIRED",
        },
      },
      400,
    );
  }

  try {
    const media = await copySenecaGenerationToChatMedia({
      generationId,
      userId: user.id,
    });
    return c.json({ data: media }, 201);
  } catch (error) {
    if (error instanceof SenecaChatMediaError) {
      return c.json(
        { error: { message: error.message, code: error.code } },
        error.status,
      );
    }
    console.error("[dms] Seneca image copy failed:", error);
    return c.json(
      {
        error: {
          message: "Seneca image could not be copied into chat storage.",
          code: "SENECA_IMAGE_COPY_FAILED",
        },
      },
      500,
    );
  }
});

// POST /api/dms/create-group - create a group conversation
dmsRouter.post("/create-group", async (c) => {
  const user = c.get("user")!;
  const body = await c.req.json();
  const { name, participantIds, teamId: rawTeamId, image: rawImage } = body;
  const teamId =
    typeof rawTeamId === "string" && rawTeamId.trim() ? rawTeamId.trim() : null;
  const image =
    typeof rawImage === "string" && rawImage.trim() ? rawImage.trim() : null;

  if (!name?.trim()) {
    return c.json(
      {
        error: { message: "Group name is required", code: "VALIDATION_ERROR" },
      },
      400,
    );
  }
  if (!Array.isArray(participantIds) || participantIds.length < 1) {
    return c.json(
      {
        error: {
          message: "At least one participant is required",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  const allIds = Array.from(new Set([user.id, ...participantIds]));

  try {
    // Workspace groups keep the organization's membership rules; personal groups
    // (no teamId) are governed by messaging permission instead.
    if (teamId) {
      await assertParticipantsShareWorkspaceWithCreator(
        user.id,
        participantIds,
        teamId,
      );
    } else {
      await assertPersonalGroupParticipantsAllowed(user.id, participantIds);
    }
    await assertNoBlockedPairsInVoluntaryGroup(allIds);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid group participants.";
    return c.json({ error: { message, code: "VALIDATION_ERROR" } }, 400);
  }

  const conversation = await prisma.conversation.create({
    data: {
      name: name.trim(),
      isGroup: true,
      teamId,
      image,
      participants: {
        create: allIds.map((userId) => ({
          userId,
          role: userId === user.id ? "owner" : "member",
        })),
      },
    },
    include: {
      participants: {
        include: {
          user: { select: participantUserSelect },
        },
      },
    },
  });

  const workspaceContext = await resolveGroupConversationContext(
    user.id,
    conversation.participants.map((participant) => participant.userId),
    conversation.teamId,
  );

  return c.json(
    {
      data: {
        id: conversation.id,
        type: "GROUP" as const,
        isGroup: true,
        name: conversation.name,
        image: conversation.image ?? null,
        teamId: conversation.teamId ?? null,
        workspaceId: conversation.teamId ?? null,
        participants: formatGroupParticipants(conversation.participants),
        myRole: "owner" as const,
        recipient: null,
        workspaceContext,
        lastMessage: null,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
    },
    201,
  );
});

// PATCH /api/dms/:conversationId — update group name/photo (owner only)
dmsRouter.patch("/:conversationId", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();
  const body = await c.req.json<{ image?: string | null; name?: string }>();

  const actor = await getGroupParticipant(conversationId, user.id);
  if (!actor?.conversation.isGroup) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (actor.conversation.workspaceChatKey) {
    return c.json(workspaceChatForbidden(), 403);
  }
  if (!canManageGroupMembers(actor.role)) {
    return c.json(
      {
        error: {
          message: "Only group owners and admins can update group details",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const data: { image?: string | null; name?: string } = {};
  if (body.image !== undefined) {
    if (body.image === null) {
      data.image = null;
    } else if (typeof body.image === "string" && body.image.trim()) {
      data.image = body.image.trim();
    } else {
      return c.json(
        { error: { message: "Invalid image", code: "VALIDATION_ERROR" } },
        400,
      );
    }
  }
  if (typeof body.name === "string") {
    const name = body.name.trim();
    if (!name) {
      return c.json(
        {
          error: {
            message: "Group name is required",
            code: "VALIDATION_ERROR",
          },
        },
        400,
      );
    }
    data.name = name;
  }

  if (Object.keys(data).length === 0) {
    return c.json(
      { error: { message: "Nothing to update", code: "VALIDATION_ERROR" } },
      400,
    );
  }

  if (data.image !== undefined) {
    await deleteReplacedStorageObject(actor.conversation.image, data.image);
  }

  const updated = await prisma.conversation.update({
    where: { id: conversationId },
    data,
    include: {
      participants: {
        include: { user: { select: participantUserSelect } },
      },
    },
  });

  const workspaceContext = await resolveGroupConversationContext(
    user.id,
    updated.participants.map((participant) => participant.userId),
    updated.teamId,
  );

  return c.json({
    data: {
      id: updated.id,
      type: "GROUP" as const,
      isGroup: true,
      name: updated.name,
      image: updated.image ?? null,
      teamId: updated.teamId ?? null,
      workspaceId: updated.teamId ?? null,
      participants: formatGroupParticipants(updated.participants),
      myRole: myGroupRole(updated.participants, user.id),
      recipient: null,
      workspaceContext,
      lastMessage: null,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    },
  });
});

// GET /api/dms/:conversationId/messages/pin
dmsRouter.get("/:conversationId/messages/pin", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();

  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: user.id } },
  });
  if (!participant)
    return c.json({ error: { message: "Not found", code: "NOT_FOUND" } }, 404);

  const pins = await prisma.conversationPin.findMany({
    where: {
      conversationId,
      ...(participant.clearedAt
        ? { directMessage: { createdAt: { gt: participant.clearedAt } } }
        : {}),
    },
    orderBy: [{ sortOrder: "asc" }, { pinnedAt: "asc" }],
    include: {
      directMessage: {
        select: {
          id: true,
          content: true,
          mediaUrl: true,
          mediaType: true,
          createdAt: true,
          sender: { select: { id: true, name: true, image: true } },
        },
      },
      pinnedBy: { select: { id: true, name: true, image: true } },
    },
    take: MAX_CHAT_PINS,
  });

  return c.json({
    data: pins.map((pin) => ({
      messageId: pin.directMessage.id,
      content: pin.directMessage.content,
      mediaUrl: pin.directMessage.mediaUrl,
      mediaType: pin.directMessage.mediaType as "image" | "video" | null,
      sender: pin.directMessage.sender,
      pinnedAt: pin.pinnedAt.toISOString(),
      pinnedBy: pin.pinnedBy,
    })),
  });
});

// PUT /api/dms/:conversationId/messages/pin
dmsRouter.put("/:conversationId/messages/pin", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();
  const body = await c.req.json<{ messageId?: string }>();
  const messageId = body.messageId?.trim();
  if (!messageId) {
    return c.json(
      { error: { message: "messageId required", code: "BAD_REQUEST" } },
      400,
    );
  }

  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: user.id } },
  });
  if (!participant)
    return c.json({ error: { message: "Not found", code: "NOT_FOUND" } }, 404);

  const message = await prisma.directMessage.findFirst({
    where: { id: messageId, conversationId },
    select: {
      id: true,
      content: true,
      mediaUrl: true,
      mediaType: true,
      sender: { select: { id: true, name: true, image: true } },
    },
  });
  if (!message) {
    return c.json(
      { error: { message: "Message not found", code: "NOT_FOUND" } },
      404,
    );
  }

  const existing = await prisma.conversationPin.findUnique({
    where: {
      conversationId_directMessageId: {
        conversationId,
        directMessageId: messageId,
      },
    },
  });
  if (!existing) {
    const count = await prisma.conversationPin.count({
      where: { conversationId },
    });
    if (count >= MAX_CHAT_PINS) {
      return c.json(
        {
          error: {
            message: `You can pin up to ${MAX_CHAT_PINS} messages`,
            code: "PIN_LIMIT",
          },
        },
        400,
      );
    }
    await prisma.conversationPin.create({
      data: {
        conversationId,
        directMessageId: messageId,
        pinnedById: user.id,
        sortOrder: count,
      },
    });
  }

  const pins = await prisma.conversationPin.findMany({
    where: { conversationId },
    orderBy: [{ sortOrder: "asc" }, { pinnedAt: "asc" }],
    include: {
      directMessage: {
        select: {
          id: true,
          content: true,
          mediaUrl: true,
          mediaType: true,
          sender: { select: { id: true, name: true, image: true } },
        },
      },
      pinnedBy: { select: { id: true, name: true, image: true } },
    },
    take: MAX_CHAT_PINS,
  });
  const summaries = pins.map((pin) => ({
    messageId: pin.directMessage.id,
    content: pin.directMessage.content,
    mediaUrl: pin.directMessage.mediaUrl,
    mediaType: pin.directMessage.mediaType as "image" | "video" | null,
    sender: pin.directMessage.sender,
    pinnedAt: pin.pinnedAt.toISOString(),
    pinnedBy: pin.pinnedBy,
  }));
  publishDmPinUpdated({ conversationId, pinnedMessages: summaries });
  return c.json({ data: summaries });
});

// DELETE /api/dms/:conversationId/messages/pin?messageId=
dmsRouter.delete("/:conversationId/messages/pin", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();
  const messageId = c.req.query("messageId")?.trim();
  if (!messageId) {
    return c.json(
      { error: { message: "messageId required", code: "BAD_REQUEST" } },
      400,
    );
  }

  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: user.id } },
  });
  if (!participant)
    return c.json({ error: { message: "Not found", code: "NOT_FOUND" } }, 404);

  await prisma.conversationPin.deleteMany({
    where: { conversationId, directMessageId: messageId },
  });

  const remaining = await prisma.conversationPin.findMany({
    where: { conversationId },
    orderBy: [{ sortOrder: "asc" }, { pinnedAt: "asc" }],
  });
  await Promise.all(
    remaining.map((pin, index) =>
      prisma.conversationPin.update({
        where: { id: pin.id },
        data: { sortOrder: index },
      }),
    ),
  );

  const pins = await prisma.conversationPin.findMany({
    where: { conversationId },
    orderBy: [{ sortOrder: "asc" }, { pinnedAt: "asc" }],
    include: {
      directMessage: {
        select: {
          id: true,
          content: true,
          mediaUrl: true,
          mediaType: true,
          sender: { select: { id: true, name: true, image: true } },
        },
      },
      pinnedBy: { select: { id: true, name: true, image: true } },
    },
    take: MAX_CHAT_PINS,
  });
  const summaries = pins.map((pin) => ({
    messageId: pin.directMessage.id,
    content: pin.directMessage.content,
    mediaUrl: pin.directMessage.mediaUrl,
    mediaType: pin.directMessage.mediaType as "image" | "video" | null,
    sender: pin.directMessage.sender,
    pinnedAt: pin.pinnedAt.toISOString(),
    pinnedBy: pin.pinnedBy,
  }));
  publishDmPinUpdated({ conversationId, pinnedMessages: summaries });
  return c.json({ data: summaries });
});

// GET /api/dms/:conversationId/messages
dmsRouter.get("/:conversationId/messages", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();

  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: user.id } },
  });
  if (!participant) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }

  const limitParam = c.req.query("limit");
  const beforeId = c.req.query("before");
  const parsedLimit = limitParam ? parseInt(limitParam, 10) : 50;
  const take =
    Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, 100)
      : 50;

  let beforeCreatedAt: Date | undefined;
  if (beforeId) {
    const beforeMessage = await prisma.directMessage.findFirst({
      where: { id: beforeId, conversationId },
      select: { createdAt: true },
    });
    if (!beforeMessage) {
      return c.json({
        data: { messages: [], hasMore: false, nextCursor: null },
      });
    }
    beforeCreatedAt = beforeMessage.createdAt;
  }

  const messageInclude = {
    sender: { select: { id: true, name: true, email: true, image: true } },
    reactions: {
      include: { user: { select: { id: true, name: true, image: true } } },
    },
    replyTo: {
      select: {
        id: true,
        content: true,
        mediaUrl: true,
        mediaType: true,
        sender: { select: { id: true, name: true, image: true } },
      },
    },
  } as const;

  const clearedAt = participant.clearedAt;
  const createdAtFilter =
    beforeCreatedAt && clearedAt
      ? { lt: beforeCreatedAt, gt: clearedAt }
      : beforeCreatedAt
        ? { lt: beforeCreatedAt }
        : clearedAt
          ? { gt: clearedAt }
          : undefined;

  const messages = await prisma.directMessage.findMany({
    where: {
      conversationId,
      ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
    },
    include: messageInclude,
    orderBy: { createdAt: "desc" },
    take: take + 1,
  });

  const hasMore = messages.length > take;
  const page = messages.slice(0, take).reverse();
  const nextCursor = hasMore && page.length > 0 ? page[0]!.id : null;

  // Touch updatedAt on conversation so list re-sorts
  await prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });

  return c.json({ data: { messages: page, hasMore, nextCursor } });
});

// POST /api/dms/:conversationId/messages
dmsRouter.post("/:conversationId/messages", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();

  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: user.id } },
    include: { conversation: { select: { isGroup: true } } },
  });
  if (!participant) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }

  // Defence in depth for 1:1 threads: blocks and post-unblock reconnection
  // requirements must stop new messages, not just new conversations.
  if (!participant.conversation.isGroup) {
    const other = await prisma.conversationParticipant.findFirst({
      where: { conversationId, userId: { not: user.id } },
      select: { userId: true },
    });
    const permission = other
      ? await canMessage(user.id, other.userId)
      : { allowed: false, reason: "not_connected" as const };
    if (!permission.allowed) {
      return c.json(
        {
          error: {
            message: messagePermissionErrorMessage(permission.reason),
            code:
              permission.reason === "blocked"
                ? "MESSAGING_BLOCKED"
                : "CONNECTION_REQUIRED",
          },
        },
        403,
      );
    }
  }

  const body = await c.req.json();
  const { content, mediaUrl, mediaType, replyToId, mentionedUserIds } = body;
  const mentionIds = Array.isArray(mentionedUserIds)
    ? [
        ...new Set(
          mentionedUserIds.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          ),
        ),
      ]
    : [];

  if (!content?.trim() && !mediaUrl) {
    return c.json(
      {
        error: {
          message: "Content or media is required",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  if ((await findBlockedDirectMentionIds(user.id, mentionIds)).length > 0) {
    return c.json(
      {
        error: {
          message:
            "You cannot directly mention someone when either person has blocked the other.",
          code: "MENTION_BLOCKED",
        },
      },
      403,
    );
  }

  const message = await prisma.directMessage.create({
    data: {
      content: content?.trim() || null,
      mediaUrl: mediaUrl || null,
      mediaType: mediaType || null,
      replyToId: replyToId || null,
      conversationId,
      senderId: user.id,
      mentionedUserIds: JSON.stringify(mentionIds),
    },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      reactions: {
        include: { user: { select: { id: true, name: true, image: true } } },
      },
      replyTo: {
        select: {
          id: true,
          content: true,
          mediaUrl: true,
          mediaType: true,
          sender: { select: { id: true, name: true, image: true } },
        },
      },
    },
  });

  // Update conversation updatedAt for list sorting
  await prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });

  // A new message brings the thread back for anyone who hid it (delete-for-me).
  await prisma.conversationParticipant.updateMany({
    where: { conversationId, hiddenAt: { not: null } },
    data: { hiddenAt: null },
  });

  publishDmMessageCreated({
    conversationId,
    message,
  });

  void prisma.conversationParticipant
    .findMany({
      where: { conversationId, userId: { not: user.id } },
      select: { userId: true },
    })
    .then((participants) => {
      publishUserInboxUpdated(
        participants.map((p) => p.userId),
        { kind: "dm", conversationId },
      );
    })
    .catch((err) => console.error("[dms] inbox fanout failed:", err));

  // Fire-and-forget push — never block the message response on Expo
  const senderName = user.name ?? "Someone";
  const msgText = content?.trim() || "📷 Photo";
  const capturedMentionIds = mentionIds;
  void (async () => {
    try {
      const [conversation, senderRecord] = await Promise.all([
        prisma.conversation.findUnique({
          where: { id: conversationId },
          include: { participants: { select: { userId: true } } },
        }),
        prisma.user.findUnique({
          where: { id: user.id },
          select: { image: true },
        }),
      ]);
      if (!conversation) return;

      const otherIds = conversation.participants
        .map((p) => p.userId)
        .filter((id) => id !== user.id);

      const participantIds = new Set(
        conversation.participants.map((p) => p.userId),
      );
      const validMentionIds = capturedMentionIds.filter(
        (id) => id !== user.id && participantIds.has(id),
      );
      const mentionedSet = new Set(validMentionIds);
      // Mentioned people get one dedicated push — skip them in the regular fanout.
      const regularIds = otherIds.filter((id) => !mentionedSet.has(id));

      const notifTitle = conversation.name ? conversation.name : senderName;
      const notifBody = conversation.name
        ? `${senderName}: ${msgText}`
        : msgText;
      const ALENIO_LOGO_URL = `${env.BACKEND_URL}/static/alenio-logo.png`;
      const senderImage = senderRecord?.image ?? ALENIO_LOGO_URL;

      console.log(
        `[dms] push fanout conversation=${conversationId} recipients=${regularIds.length} mentions=${validMentionIds.length}`,
      );
      if (regularIds.length > 0) {
        await sendPushToUsers(
          regularIds,
          notifTitle,
          notifBody,
          { conversationId },
          "notifMessages",
          undefined,
          senderImage,
        );
      }

      if (validMentionIds.length > 0) {
        await sendPushToUsers(
          validMentionIds,
          `${senderName} mentioned you`,
          content?.trim() || "mentioned you in a message",
          { conversationId },
          "notifMessages",
          undefined,
          senderImage,
        );
        // Account-level so a mention in a personal DM still reaches Activity
        // for someone who belongs to no workspace.
        await Promise.all(
          validMentionIds.map((mentionedId) =>
            recordAccountActivity({
              userId: mentionedId,
              type: "mention_in_conversation",
              content: `${senderName} mentioned you in ${conversation.name ?? "a conversation"}`,
              metadata: {
                actorUserId: user.id,
                actorName: senderName,
                actorImage: user.image ?? null,
                conversationId,
              },
            }),
          ),
        );
      }
    } catch (err) {
      console.error("[dms] push fanout failed:", err);
    }
  })();

  return c.json({ data: message }, 201);
});

// POST /api/dms/:conversationId/messages/:messageId/reactions - toggle reaction
dmsRouter.post("/:conversationId/messages/:messageId/reactions", async (c) => {
  const user = c.get("user")!;
  const { conversationId, messageId } = c.req.param();

  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: user.id } },
    include: { conversation: { select: { isGroup: true } } },
  });
  if (!participant)
    return c.json({ error: { message: "Not found", code: "NOT_FOUND" } }, 404);

  if (!participant.conversation.isGroup) {
    const other = await prisma.conversationParticipant.findFirst({
      where: { conversationId, userId: { not: user.id } },
      select: { userId: true },
    });
    const permission = other
      ? await canMessage(user.id, other.userId)
      : { allowed: false, reason: "not_connected" as const };
    if (!permission.allowed) {
      return c.json(
        {
          error: {
            message: "Reactions are unavailable in this conversation.",
            code:
              permission.reason === "blocked"
                ? "MESSAGING_BLOCKED"
                : "CONNECTION_REQUIRED",
          },
        },
        403,
      );
    }
  }

  const body = await c.req.json();
  const { emoji } = body;
  if (!emoji)
    return c.json(
      { error: { message: "Emoji is required", code: "VALIDATION_ERROR" } },
      400,
    );

  const targetMessage = await prisma.directMessage.findFirst({
    where: { id: messageId, conversationId },
    select: { id: true },
  });
  if (!targetMessage) {
    return c.json(
      { error: { message: "Message not found", code: "NOT_FOUND" } },
      404,
    );
  }

  // Enforce 1 reaction per user — swap if different emoji, toggle off if same
  const existingAny = await prisma.directMessageReaction.findFirst({
    where: { directMessageId: messageId, userId: user.id },
  });

  if (existingAny) {
    await prisma.directMessageReaction.delete({
      where: { id: existingAny.id },
    });
    if (existingAny.emoji !== emoji) {
      await prisma.directMessageReaction.create({
        data: { directMessageId: messageId, userId: user.id, emoji },
      });
    }
  } else {
    await prisma.directMessageReaction.create({
      data: { directMessageId: messageId, userId: user.id, emoji },
    });
  }

  const message = await prisma.directMessage.findUnique({
    where: { id: messageId },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      reactions: {
        include: { user: { select: { id: true, name: true, image: true } } },
      },
      replyTo: {
        select: {
          id: true,
          content: true,
          mediaUrl: true,
          mediaType: true,
          sender: { select: { id: true, name: true, image: true } },
        },
      },
    },
  });

  return c.json({ data: message });
});

// DELETE /api/dms/:conversationId/messages/:messageId
dmsRouter.delete("/:conversationId/messages/:messageId", async (c) => {
  const user = c.get("user")!;
  const { conversationId, messageId } = c.req.param();

  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: user.id } },
    include: { conversation: { select: { isGroup: true } } },
  });
  if (!participant)
    return c.json({ error: { message: "Not found", code: "NOT_FOUND" } }, 404);

  const message = await prisma.directMessage.findUnique({
    where: { id: messageId },
  });
  if (!message || message.conversationId !== conversationId) {
    return c.json(
      { error: { message: "Message not found", code: "NOT_FOUND" } },
      404,
    );
  }

  const isOwnMessage = message.senderId === user.id;
  const canModerateGroup =
    participant.conversation.isGroup &&
    (participant.role === "owner" || participant.role === "admin");
  if (!isOwnMessage && !canModerateGroup) {
    return c.json(
      {
        error: {
          message: "Cannot delete someone else's message",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const pinCleared = await prisma.conversationPin.deleteMany({
    where: { conversationId, directMessageId: messageId },
  });

  await prisma.directMessage.delete({ where: { id: messageId } });
  await deleteStorageObjectByUrlIfOwned(message.mediaUrl);
  if (pinCleared.count > 0) {
    const pins = await prisma.conversationPin.findMany({
      where: { conversationId },
      orderBy: [{ sortOrder: "asc" }, { pinnedAt: "asc" }],
      include: {
        directMessage: {
          select: {
            id: true,
            content: true,
            mediaUrl: true,
            mediaType: true,
            sender: { select: { id: true, name: true, image: true } },
          },
        },
        pinnedBy: { select: { id: true, name: true, image: true } },
      },
      take: MAX_CHAT_PINS,
    });
    publishDmPinUpdated({
      conversationId,
      pinnedMessages: pins.map((pin) => ({
        messageId: pin.directMessage.id,
        content: pin.directMessage.content,
        mediaUrl: pin.directMessage.mediaUrl,
        mediaType: pin.directMessage.mediaType,
        sender: pin.directMessage.sender,
        pinnedAt: pin.pinnedAt.toISOString(),
        pinnedBy: pin.pinnedBy,
      })),
    });
  }
  return new Response(null, { status: 204 });
});

// POST /api/dms/:conversationId/members — add people to a group (owner or admin)
dmsRouter.post("/:conversationId/members", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();
  const { participantIds } = await c.req.json<{ participantIds?: string[] }>();

  if (!Array.isArray(participantIds) || participantIds.length < 1) {
    return c.json(
      {
        error: {
          message: "At least one participant is required",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  const actor = await getGroupParticipant(conversationId, user.id);
  if (!actor?.conversation.isGroup) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (actor.conversation.workspaceChatKey) {
    return c.json(workspaceChatForbidden(), 403);
  }
  if (!canAddGroupMembers(actor.role)) {
    return c.json(
      {
        error: {
          message: "You must be in this group to add members",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const uniqueIds = Array.from(
    new Set(participantIds.filter((id) => id && id !== user.id)),
  );
  if (uniqueIds.length === 0) {
    return c.json(
      {
        error: {
          message: "No valid participants to add",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  const existing = await prisma.conversationParticipant.findMany({
    where: { conversationId },
    select: { userId: true },
  });
  const existingIds = new Set(existing.map((row) => row.userId));
  const toAdd = uniqueIds.filter((id) => !existingIds.has(id));
  if (toAdd.length === 0) {
    return c.json(
      {
        error: {
          message: "Everyone selected is already in the group",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  try {
    // Mirror create-group: the conversation's own scope decides which rule applies.
    if (actor.conversation.teamId) {
      await assertParticipantsShareWorkspaceWithCreator(
        user.id,
        toAdd,
        actor.conversation.teamId,
      );
    } else {
      await assertPersonalGroupParticipantsAllowed(user.id, toAdd);
    }
    await assertNoBlockedPairsInVoluntaryGroup(
      [...existingIds, ...toAdd],
      toAdd,
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid group participants.";
    return c.json({ error: { message, code: "VALIDATION_ERROR" } }, 400);
  }

  await prisma.conversationParticipant.createMany({
    data: toAdd.map((userId) => ({
      conversationId,
      userId,
      role: "member" as const,
    })),
    skipDuplicates: true,
  });

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });

  const addedUsers = await prisma.user.findMany({
    where: { id: { in: toAdd } },
    select: { id: true, name: true },
  });
  for (const added of addedUsers) {
    const label = added.name?.trim() || "Someone";
    try {
      await postConversationSystemMessage({
        db: prisma,
        conversationId,
        actorUserId: added.id,
        content: `${label} joined the group`,
      });
    } catch (err) {
      console.warn("[dms] group join system message failed", err);
    }
  }

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      participants: {
        include: { user: { select: participantUserSelect } },
      },
    },
  });
  if (!conversation) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }

  return c.json({
    data: {
      participants: formatGroupParticipants(conversation.participants),
      myRole: myGroupRole(conversation.participants, user.id),
    },
  });
});

// DELETE /api/dms/:conversationId/members/:userId — remove someone from a group
dmsRouter.delete("/:conversationId/members/:userId", async (c) => {
  const user = c.get("user")!;
  const { conversationId, userId: targetUserId } = c.req.param();

  const actor = await getGroupParticipant(conversationId, user.id);
  if (!actor?.conversation.isGroup) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (actor.conversation.workspaceChatKey) {
    return c.json(workspaceChatForbidden(), 403);
  }
  if (!canManageGroupMembers(actor.role)) {
    return c.json(
      {
        error: {
          message: "Only group owners and admins can remove members",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const target = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: targetUserId } },
  });
  if (!target) {
    return c.json(
      { error: { message: "Member not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (!canRemoveGroupParticipant(actor.role, target.role)) {
    return c.json(
      {
        error: { message: "You cannot remove this member", code: "FORBIDDEN" },
      },
      403,
    );
  }

  const removedUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { name: true },
  });
  const removedLabel = removedUser?.name?.trim() || "Someone";
  try {
    // Post while they are still a participant so the thread stays current.
    await postConversationSystemMessage({
      db: prisma,
      conversationId,
      actorUserId: targetUserId,
      content: `${removedLabel} left the group`,
    });
  } catch (err) {
    console.warn("[dms] group remove system message failed", err);
  }

  await prisma.conversationParticipant.delete({
    where: { conversationId_userId: { conversationId, userId: targetUserId } },
  });

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      participants: {
        include: { user: { select: participantUserSelect } },
      },
    },
  });
  if (!conversation) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }

  return c.json({
    data: {
      participants: formatGroupParticipants(conversation.participants),
      myRole: myGroupRole(conversation.participants, user.id),
    },
  });
});

// POST /api/dms/:conversationId/transfer-ownership — promote another member to owner
dmsRouter.post("/:conversationId/transfer-ownership", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();
  const { userId: newOwnerId } = await c.req.json<{ userId?: string }>();

  if (!newOwnerId) {
    return c.json(
      { error: { message: "userId is required", code: "VALIDATION_ERROR" } },
      400,
    );
  }
  if (newOwnerId === user.id) {
    return c.json(
      {
        error: {
          message: "You are already the owner",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  const actor = await getGroupParticipant(conversationId, user.id);
  if (!actor?.conversation.isGroup) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (actor.conversation.workspaceChatKey) {
    return c.json(workspaceChatForbidden(), 403);
  }
  if (!canTransferGroupOwnership(actor.role)) {
    return c.json(
      {
        error: {
          message: "Only the group owner can transfer ownership",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const target = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: newOwnerId } },
  });
  if (!target) {
    return c.json(
      { error: { message: "Member not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (target.role === "owner") {
    return c.json(
      {
        error: {
          message: "Member is already the owner",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  await prisma.$transaction([
    prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: newOwnerId } },
      data: { role: "owner" },
    }),
    prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: user.id } },
      data: { role: "member" },
    }),
  ]);

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      participants: {
        include: { user: { select: participantUserSelect } },
      },
    },
  });
  if (!conversation) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }

  return c.json({
    data: {
      participants: formatGroupParticipants(conversation.participants),
      myRole: myGroupRole(conversation.participants, user.id),
    },
  });
});

// PATCH /api/dms/:conversationId/participants/:userId/role — promote or demote group admins
dmsRouter.patch("/:conversationId/participants/:userId/role", async (c) => {
  const user = c.get("user")!;
  const { conversationId, userId: targetUserId } = c.req.param();
  const { role } = await c.req.json<{ role?: ConversationParticipantRole }>();

  if (role !== "admin" && role !== "member") {
    return c.json(
      {
        error: {
          message: "Role must be admin or member",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  const actor = await getGroupParticipant(conversationId, user.id);
  if (!actor?.conversation.isGroup) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (actor.conversation.workspaceChatKey) {
    return c.json(workspaceChatForbidden(), 403);
  }
  if (!canManageGroupAdmins(actor.role)) {
    return c.json(
      {
        error: {
          message: "Only the group owner can manage admins",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const target = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: targetUserId } },
  });
  if (!target) {
    return c.json(
      { error: { message: "Member not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (target.role === "owner") {
    return c.json(
      {
        error: {
          message: "Use transfer ownership instead",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }
  if (target.role === role) {
    return c.json(
      {
        error: {
          message: `Member is already ${role === "admin" ? "an admin" : "a member"}`,
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  await prisma.conversationParticipant.update({
    where: { conversationId_userId: { conversationId, userId: targetUserId } },
    data: { role },
  });

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      participants: {
        include: { user: { select: participantUserSelect } },
      },
    },
  });
  if (!conversation) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }

  return c.json({
    data: {
      participants: formatGroupParticipants(conversation.participants),
      myRole: myGroupRole(conversation.participants, user.id),
    },
  });
});

// POST /api/dms/:conversationId/leave — leave a conversation (removes self from participants)
dmsRouter.post("/:conversationId/leave", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, isGroup: true, image: true, workspaceChatKey: true },
  });
  if (!conversation) {
    return c.json(
      { error: { message: "Conversation not found", code: "NOT_FOUND" } },
      404,
    );
  }
  if (conversation.workspaceChatKey) {
    return c.json(workspaceChatForbidden(), 403);
  }

  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId: user.id } },
  });
  if (!participant)
    return c.json(
      { error: { message: "Not a participant", code: "FORBIDDEN" } },
      403,
    );

  if (conversation.isGroup && participant.role === "owner") {
    return c.json(
      {
        error: {
          message:
            "Group owners cannot leave. Transfer ownership to another member first.",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const remainingBeforeLeave = await prisma.conversationParticipant.count({
    where: { conversationId },
  });
  const isLastParticipant = remainingBeforeLeave <= 1;

  const mediaRows =
    conversation.isGroup && isLastParticipant
      ? await prisma.directMessage.findMany({
          where: { conversationId, mediaUrl: { not: null } },
          select: { mediaUrl: true },
        })
      : [];

  if (conversation.isGroup && !isLastParticipant) {
    const label = user.name?.trim() || "Someone";
    try {
      await postConversationSystemMessage({
        db: prisma,
        conversationId,
        actorUserId: user.id,
        content: `${label} left the group`,
      });
    } catch (err) {
      console.warn("[dms] group leave system message failed", err);
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.conversationParticipant.delete({
      where: { conversationId_userId: { conversationId, userId: user.id } },
    });

    if (conversation.isGroup && isLastParticipant) {
      await tx.directMessageReaction.deleteMany({
        where: { directMessage: { conversationId } },
      });
      await tx.directMessage.deleteMany({ where: { conversationId } });
      await tx.conversationParticipant.deleteMany({
        where: { conversationId },
      });
      await tx.conversation.delete({ where: { id: conversationId } });
      return;
    }

    const remaining = await tx.conversationParticipant.count({
      where: { conversationId },
    });
    if (remaining === 0) {
      await tx.conversation.delete({ where: { id: conversationId } });
    }
  });

  if (conversation.isGroup && isLastParticipant) {
    await deleteOwnedStorageUrls([
      conversation.image,
      ...mediaRows.map((row) => row.mediaUrl),
    ]);
  }

  return new Response(null, { status: 204 });
});

// DELETE /api/dms/:conversationId
// - Direct chats: hide for the current user only (delete-for-me)
// - Groups: owner may still permanently delete for everyone
dmsRouter.delete("/:conversationId", async (c) => {
  const user = c.get("user")!;
  const { conversationId } = c.req.param();

  const participant = await getGroupParticipant(conversationId, user.id);
  if (!participant)
    return c.json(
      { error: { message: "Not a participant", code: "FORBIDDEN" } },
      403,
    );
  if (participant.conversation.workspaceChatKey) {
    return c.json(workspaceChatForbidden(), 403);
  }

  // 1:1 — hide from this user's inbox and cut history; the other person keeps theirs.
  if (!participant.conversation.isGroup) {
    const now = new Date();
    await prisma.conversationParticipant.update({
      where: {
        conversationId_userId: { conversationId, userId: user.id },
      },
      data: { hiddenAt: now, clearedAt: now },
    });
    return new Response(null, { status: 204 });
  }

  if (!canDeleteGroup(participant.role)) {
    return c.json(
      {
        error: {
          message: "Only the group owner can delete the group",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const mediaRows = await prisma.directMessage.findMany({
    where: { conversationId, mediaUrl: { not: null } },
    select: { mediaUrl: true },
  });
  const urlsToDelete = [
    participant.conversation.image,
    ...mediaRows.map((row) => row.mediaUrl),
  ];

  await prisma.conversation.delete({ where: { id: conversationId } });
  await deleteOwnedStorageUrls(urlsToDelete);
  return new Response(null, { status: 204 });
});

// POST /api/dms/unread-counts - returns unread message counts for DM conversations
dmsRouter.post("/unread-counts", async (c) => {
  const user = c.get("user")!;
  const { lastReadIds } = await c.req.json<{
    lastReadIds: Record<string, string>;
  }>();

  const counts: Record<string, number> = {};

  const validLastReadIds = Object.values(lastReadIds).filter(
    (id): id is string => Boolean(id),
  );
  const lastReadMessages = await prisma.directMessage.findMany({
    where: { id: { in: validLastReadIds } },
    select: { id: true, createdAt: true },
  });
  const lastReadMap = Object.fromEntries(
    lastReadMessages.map((m) => [m.id, m.createdAt]),
  );

  const hiddenOrCleared = await prisma.conversationParticipant.findMany({
    where: {
      userId: user.id,
      conversationId: { in: Object.keys(lastReadIds) },
    },
    select: { conversationId: true, hiddenAt: true, clearedAt: true },
  });
  const visibilityByConv = Object.fromEntries(
    hiddenOrCleared.map((row) => [row.conversationId, row]),
  );

  await Promise.all(
    Object.entries(lastReadIds).map(async ([convId, lastReadId]) => {
      const visibility = visibilityByConv[convId];
      if (!visibility || visibility.hiddenAt) {
        counts[convId] = 0;
        return;
      }
      const afterDate: Date | null = lastReadId
        ? (lastReadMap[lastReadId] ?? null)
        : null;
      const lowerBound =
        visibility.clearedAt && afterDate
          ? visibility.clearedAt > afterDate
            ? visibility.clearedAt
            : afterDate
          : (visibility.clearedAt ?? afterDate);
      counts[convId] = await prisma.directMessage.count({
        where: {
          conversationId: convId,
          senderId: { not: user.id },
          ...(lowerBound ? { createdAt: { gt: lowerBound } } : {}),
        },
      });
    }),
  );

  return c.json({ data: counts });
});

export { dmsRouter };
