import { Hono } from "hono";
import { prisma } from "../prisma";
import { auth } from "../auth";
import { authGuard } from "../middleware/auth-guard";
import { sendPushToUsers } from "../lib/push";
import { publishTeamMessageCreated, publishUserInboxUpdated, publishTeamPinUpdated } from "../lib/realtime-hub";
import { MAX_CHAT_PINS } from "../lib/ensure-pinned-message-schema";
import { deleteStorageObjectByUrlIfOwned } from "../lib/firebase-storage";
import { findBlockedDirectMentionIds } from "../lib/relationship-blocks";
import { canModerateWorkspaceContent } from "../lib/workspace-role-policy";
import { recordAccountActivity } from "../lib/account-activity";

type Variables = {
  user: typeof auth.$Infer.Session.user | null;
  session: typeof auth.$Infer.Session.session | null;
};

const messagesRouter = new Hono<{ Variables: Variables }>();
messagesRouter.use("*", authGuard);

async function getMembership(userId: string, teamId: string) {
  return prisma.teamMember.findUnique({
    where: { userId_teamId: { userId, teamId } },
  });
}

async function assertTopicAccess(userId: string, teamId: string, topicId: string | null | undefined) {
  if (!topicId) return true;
  const topic = await prisma.topic.findFirst({
    where: { id: topicId, teamId, archivedAt: null },
    select: { id: true, privacy: true },
  });
  if (!topic) return false;
  if (topic.privacy === "open") return true;
  const membership = await prisma.topicMember.findUnique({
    where: { topicId_userId: { topicId, userId } },
  });
  return !!membership;
}

function normalizeTopicKey(topicIdParam: string | undefined): string | null {
  if (!topicIdParam || topicIdParam === "general") return null;
  return topicIdParam;
}

function channelKeyFromTopicId(topicId: string | null): string {
  return topicId ?? "general";
}

type PinSummaryMessage = {
  id: string;
  content: string | null;
  mediaUrl: string | null;
  mediaType: string | null;
  sender: { id: string; name: string | null; image: string | null };
};

function toPinnedSummary(
  message: PinSummaryMessage,
  pinnedAt: Date,
  pinnedBy: { id: string; name: string | null; image: string | null },
) {
  return {
    messageId: message.id,
    content: message.content,
    mediaUrl: message.mediaUrl,
    mediaType: message.mediaType as "image" | "video" | null,
    sender: {
      id: message.sender.id,
      name: message.sender.name,
      image: message.sender.image,
    },
    pinnedAt: pinnedAt.toISOString(),
    pinnedBy: { id: pinnedBy.id, name: pinnedBy.name, image: pinnedBy.image },
  };
}

const pinMessageSelect = {
  id: true,
  content: true,
  mediaUrl: true,
  mediaType: true,
  sender: { select: { id: true, name: true, image: true } },
} as const;

async function listTeamPins(teamId: string, topicId: string | null) {
  const channelKey = channelKeyFromTopicId(topicId);
  const pins = await prisma.teamChatPin.findMany({
    where: { teamId, channelKey },
    orderBy: [{ sortOrder: "asc" }, { pinnedAt: "asc" }],
    include: {
      message: { select: pinMessageSelect },
      pinnedBy: { select: { id: true, name: true, image: true } },
    },
    take: MAX_CHAT_PINS,
  });
  return pins.map((pin) => toPinnedSummary(pin.message, pin.pinnedAt, pin.pinnedBy));
}

// GET /api/teams/:teamId/messages/pin
messagesRouter.get("/pin", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;
  const topicId = normalizeTopicKey(c.req.query("topicId"));

  const membership = await getMembership(user.id, teamId);
  if (!membership) {
    return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);
  }
  if (topicId) {
    const allowed = await assertTopicAccess(user.id, teamId, topicId);
    if (!allowed) {
      return c.json({ error: { message: "Space not found", code: "NOT_FOUND" } }, 404);
    }
  }

  return c.json({ data: await listTeamPins(teamId, topicId) });
});

// PUT /api/teams/:teamId/messages/pin
messagesRouter.put("/pin", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;
  const body = await c.req.json<{ messageId?: string; topicId?: string | null }>();
  const messageId = body.messageId?.trim();
  const topicId = normalizeTopicKey(
    body.topicId === null || body.topicId === undefined
      ? c.req.query("topicId") ?? undefined
      : body.topicId,
  );

  if (!messageId) {
    return c.json({ error: { message: "messageId required", code: "BAD_REQUEST" } }, 400);
  }

  const membership = await getMembership(user.id, teamId);
  if (!membership) {
    return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);
  }
  if (topicId) {
    const allowed = await assertTopicAccess(user.id, teamId, topicId);
    if (!allowed) {
      return c.json({ error: { message: "Space not found", code: "NOT_FOUND" } }, 404);
    }
  }

  const message = await prisma.message.findFirst({
    where: {
      id: messageId,
      teamId,
      topicId: topicId,
    },
    select: pinMessageSelect,
  });
  if (!message) {
    return c.json({ error: { message: "Message not found", code: "NOT_FOUND" } }, 404);
  }

  const channelKey = channelKeyFromTopicId(topicId);
  const existing = await prisma.teamChatPin.findUnique({
    where: {
      teamId_channelKey_messageId: { teamId, channelKey, messageId },
    },
  });
  if (!existing) {
    const count = await prisma.teamChatPin.count({ where: { teamId, channelKey } });
    if (count >= MAX_CHAT_PINS) {
      return c.json(
        { error: { message: `You can pin up to ${MAX_CHAT_PINS} messages`, code: "PIN_LIMIT" } },
        400,
      );
    }
    await prisma.teamChatPin.create({
      data: {
        teamId,
        channelKey,
        messageId,
        pinnedById: user.id,
        sortOrder: count,
      },
    });
  }

  const pins = await listTeamPins(teamId, topicId);
  publishTeamPinUpdated({ teamId, topicId, pinnedMessages: pins });
  return c.json({ data: pins });
});

// DELETE /api/teams/:teamId/messages/pin?messageId=
messagesRouter.delete("/pin", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;
  const topicId = normalizeTopicKey(c.req.query("topicId"));
  const messageId = c.req.query("messageId")?.trim();

  if (!messageId) {
    return c.json({ error: { message: "messageId required", code: "BAD_REQUEST" } }, 400);
  }

  const membership = await getMembership(user.id, teamId);
  if (!membership) {
    return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);
  }
  if (topicId) {
    const allowed = await assertTopicAccess(user.id, teamId, topicId);
    if (!allowed) {
      return c.json({ error: { message: "Space not found", code: "NOT_FOUND" } }, 404);
    }
  }

  const channelKey = channelKeyFromTopicId(topicId);
  await prisma.teamChatPin.deleteMany({
    where: { teamId, channelKey, messageId },
  });

  const remaining = await prisma.teamChatPin.findMany({
    where: { teamId, channelKey },
    orderBy: [{ sortOrder: "asc" }, { pinnedAt: "asc" }],
  });
  await Promise.all(
    remaining.map((pin, index) =>
      prisma.teamChatPin.update({
        where: { id: pin.id },
        data: { sortOrder: index },
      }),
    ),
  );

  const pins = await listTeamPins(teamId, topicId);
  publishTeamPinUpdated({ teamId, topicId, pinnedMessages: pins });
  return c.json({ data: pins });
});

// GET /api/teams/:teamId/messages - paginated history, oldest first within each page
messagesRouter.get("/", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;

  const membership = await getMembership(user.id, teamId);
  if (!membership) {
    return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);
  }

  const topicIdParam = c.req.query("topicId");
  const limitParam = c.req.query("limit");
  const beforeId = c.req.query("before");
  const parsedLimit = limitParam ? parseInt(limitParam, 10) : 50;
  const take = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 50;

  let topicFilter: { topicId?: string | null } = {};
  if (topicIdParam === "general") {
    topicFilter = { topicId: null };
  } else if (topicIdParam !== undefined) {
    const allowed = await assertTopicAccess(user.id, teamId, topicIdParam);
    if (!allowed) {
      return c.json({ error: { message: "Space not found", code: "NOT_FOUND" } }, 404);
    }
    topicFilter = { topicId: topicIdParam };
  }

  let beforeCreatedAt: Date | undefined;
  if (beforeId) {
    const beforeMessage = await prisma.message.findFirst({
      where: { id: beforeId, teamId, ...topicFilter },
      select: { createdAt: true },
    });
    if (!beforeMessage) {
      return c.json({ data: { messages: [], hasMore: false, nextCursor: null } });
    }
    beforeCreatedAt = beforeMessage.createdAt;
  }

  const messageInclude = {
    sender: { select: { id: true, name: true, email: true, image: true } },
    reactions: { include: { user: { select: { id: true, name: true, image: true } } } },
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

  const messages = await prisma.message.findMany({
    where: {
      teamId,
      ...topicFilter,
      ...(beforeCreatedAt ? { createdAt: { lt: beforeCreatedAt } } : {}),
    },
    include: messageInclude,
    orderBy: { createdAt: "desc" },
    take: take + 1,
  });

  const hasMore = messages.length > take;
  const page = messages.slice(0, take).reverse();
  const nextCursor = hasMore && page.length > 0 ? page[0]?.id ?? null : null;

  return c.json({ data: { messages: page, hasMore, nextCursor } });
});

// POST /api/teams/:teamId/messages - send a message
messagesRouter.post("/", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;

  const membership = await getMembership(user.id, teamId);
  if (!membership) {
    return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);
  }

  const body = await c.req.json();
  const { content, mediaUrl, mediaType, replyToId, topicId, mentionedUserIds } = body;
  const mentionIds = Array.isArray(mentionedUserIds)
    ? [...new Set(mentionedUserIds.filter((id): id is string => typeof id === "string" && id.length > 0))]
    : [];

  if (!content?.trim() && !mediaUrl) {
    return c.json({ error: { message: "Content or media is required", code: "VALIDATION_ERROR" } }, 400);
  }

  if ((await findBlockedDirectMentionIds(user.id, mentionIds)).length > 0) {
    return c.json(
      {
        error: {
          message: "You cannot directly mention someone when either person has blocked the other.",
          code: "MENTION_BLOCKED",
        },
      },
      403,
    );
  }

  if (topicId) {
    const allowed = await assertTopicAccess(user.id, teamId, topicId);
    if (!allowed) {
      return c.json({ error: { message: "Space not found", code: "NOT_FOUND" } }, 404);
    }
  }

  const message = await prisma.message.create({
    data: {
      content: content?.trim() || null,
      mediaUrl: mediaUrl || null,
      mediaType: mediaType || null,
      replyToId: replyToId || null,
      topicId: topicId || null,
      teamId,
      senderId: user.id,
      mentionedUserIds: JSON.stringify(mentionIds),
    },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      reactions: { include: { user: { select: { id: true, name: true, image: true } } } },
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

  publishTeamMessageCreated({
    teamId,
    topicId: message.topicId ?? null,
    message,
  });

  // Notify other members' inbox channels so unread badges update immediately.
  void prisma.teamMember
    .findMany({
      where: { teamId, userId: { not: user.id } },
      select: { userId: true },
    })
    .then((members) => {
      publishUserInboxUpdated(
        members.map((m) => m.userId),
        { kind: "team", teamId, topicId: message.topicId ?? null },
      );
    })
    .catch((err) => console.error("[messages] inbox fanout failed:", err));

  // Fire-and-forget push notifications — do not block the response
  const senderName = user.name ?? "Someone";
  const messageText = content?.trim()
    ? content.trim().slice(0, 100) + (content.trim().length > 100 ? "…" : "")
    : "📷 Photo";
  const capturedTopicId: string | undefined = topicId || undefined;
  const capturedMentionIds = mentionIds;

  void (async () => {
    try {
      const [members, team] = await Promise.all([
        prisma.teamMember.findMany({
          where: { teamId, userId: { not: user.id } },
          select: { userId: true },
        }),
        prisma.team.findUnique({ where: { id: teamId }, select: { name: true } }),
      ]);

      let channelPrefix = `#Team Chat`;
      if (capturedTopicId) {
        const topic = await prisma.topic.findUnique({ where: { id: capturedTopicId }, select: { name: true } });
        if (topic) channelPrefix = `#${topic.name}`;
      }

      const notifTitle = team?.name ?? senderName;
      const notifBody = `${senderName}: ${messageText}`;
      const notifData = { teamId, teamName: team?.name ?? "", topicId: capturedTopicId, type: "message" };
      const memberIds = members.map((m: { userId: string }) => m.userId);
      const memberIdSet = new Set(memberIds);
      const validMentionIds = capturedMentionIds.filter(
        (mentionedId) =>
          mentionedId !== user.id && memberIdSet.has(mentionedId),
      );
      const mentionedSet = new Set(validMentionIds);
      // Mentioned people get one dedicated push — skip them in the regular fanout.
      const regularIds = memberIds.filter((id) => !mentionedSet.has(id));

      console.log(
        `[messages] push fanout team=${teamId} recipients=${regularIds.length} mentions=${validMentionIds.length}`,
      );
      if (regularIds.length > 0) {
        await sendPushToUsers(
          regularIds,
          notifTitle,
          notifBody,
          notifData,
          "notifMessages",
          teamId,
        );
      }

      if (validMentionIds.length > 0) {
        await sendPushToUsers(
          validMentionIds,
          notifTitle,
          `${channelPrefix}: ${senderName} mentioned you — ${messageText}`,
          notifData,
          "notifMessages",
          teamId,
        );
        await Promise.all(
          validMentionIds.map((mentionedId) =>
            recordAccountActivity({
              userId: mentionedId,
              type: "mention_in_conversation",
              content: `${senderName} mentioned you in ${channelPrefix}`,
              metadata: {
                actorUserId: user.id,
                actorName: senderName,
                actorImage: user.image ?? null,
                teamId,
                topicId: capturedTopicId ?? null,
              },
            }),
          ),
        );
      }
    } catch (err) {
      console.error("[messages] push fanout failed:", err);
    }
  })();

  return c.json({ data: message }, 201);
});

// POST /api/teams/:teamId/messages/:messageId/reactions - toggle reaction
messagesRouter.post("/:messageId/reactions", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;
  const { messageId } = c.req.param();

  const membership = await getMembership(user.id, teamId);
  if (!membership) return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);

  const body = await c.req.json();
  const { emoji } = body;
  if (!emoji) return c.json({ error: { message: "Emoji is required", code: "VALIDATION_ERROR" } }, 400);

  // Enforce 1 reaction per user — swap if different emoji, toggle off if same
  const existingAny = await prisma.messageReaction.findFirst({
    where: { messageId, userId: user.id },
  });

  if (existingAny) {
    await prisma.messageReaction.delete({ where: { id: existingAny.id } });
    if (existingAny.emoji !== emoji) {
      await prisma.messageReaction.create({ data: { messageId, userId: user.id, emoji } });
    }
  } else {
    await prisma.messageReaction.create({ data: { messageId, userId: user.id, emoji } });
  }

  const message = await prisma.message.findFirst({
    where: { id: messageId, teamId },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      reactions: { include: { user: { select: { id: true, name: true, image: true } } } },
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

// PATCH /api/teams/:teamId/messages/:messageId - edit own message within 15 minutes
messagesRouter.patch("/:messageId", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;
  const { messageId } = c.req.param();

  const membership = await getMembership(user.id, teamId);
  if (!membership) return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);

  const message = await prisma.message.findFirst({ where: { id: messageId, teamId } });
  if (!message) return c.json({ error: { message: "Message not found", code: "NOT_FOUND" } }, 404);
  if (message.senderId !== user.id) return c.json({ error: { message: "Forbidden", code: "FORBIDDEN" } }, 403);

  const ageMs = Date.now() - new Date(message.createdAt).getTime();
  if (ageMs > 15 * 60 * 1000) {
    return c.json({ error: { message: "Edit window expired", code: "EDIT_EXPIRED" } }, 400);
  }

  const body = await c.req.json();
  const content = body.content?.trim();
  if (!content) return c.json({ error: { message: "Content is required", code: "VALIDATION_ERROR" } }, 400);

  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { content, editedAt: new Date() },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      reactions: { include: { user: { select: { id: true, name: true, image: true } } } },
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

  return c.json({ data: updated });
});

// DELETE /api/teams/:teamId/messages/:messageId - delete own message or admin/owner
messagesRouter.delete("/:messageId", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;
  const { messageId } = c.req.param();

  const membership = await getMembership(user.id, teamId);
  if (!membership) {
    return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);
  }

  const message = await prisma.message.findFirst({ where: { id: messageId, teamId } });
  if (!message) {
    return c.json({ error: { message: "Message not found", code: "NOT_FOUND" } }, 404);
  }

  // Senders may delete their own message; workspace managers may moderate.
  if (
    message.senderId !== user.id &&
    !canModerateWorkspaceContent(membership.role)
  ) {
    return c.json({ error: { message: "Forbidden", code: "FORBIDDEN" } }, 403);
  }

  const topicId = message.topicId ?? null;
  const channelKey = topicId ?? "general";
  const pinCleared = await prisma.teamChatPin.deleteMany({
    where: { teamId, channelKey, messageId },
  });

  await prisma.message.delete({ where: { id: messageId } });
  await deleteStorageObjectByUrlIfOwned(message.mediaUrl);
  if (pinCleared.count > 0) {
    const pins = await prisma.teamChatPin.findMany({
      where: { teamId, channelKey },
      orderBy: [{ sortOrder: "asc" }, { pinnedAt: "asc" }],
      include: {
        message: {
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
      take: 5,
    });
    publishTeamPinUpdated({
      teamId,
      topicId,
      pinnedMessages: pins.map((pin) => ({
        messageId: pin.message.id,
        content: pin.message.content,
        mediaUrl: pin.message.mediaUrl,
        mediaType: pin.message.mediaType,
        sender: pin.message.sender,
        pinnedAt: pin.pinnedAt.toISOString(),
        pinnedBy: pin.pinnedBy,
      })),
    });
  }
  return c.body(null, 204);
});

// POST /api/teams/:teamId/messages/unread-counts - returns unread message counts for team channels
messagesRouter.post("/unread-counts", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;
  const { lastReadIds } = await c.req.json<{ lastReadIds: Record<string, string> }>();

  const counts: Record<string, number> = {};

  await Promise.all(
    Object.entries(lastReadIds).map(async ([key, lastReadId]) => {
      let topicFilter: { topicId?: string | null } = {};
      if (key === `team:${teamId}`) {
        topicFilter = { topicId: null };
      } else if (key.startsWith("topic:")) {
        topicFilter = { topicId: key.replace("topic:", "") };
      } else {
        return;
      }

      let afterDate: Date | null = null;
      if (lastReadId) {
        const msg = await prisma.message.findUnique({
          where: { id: lastReadId },
          select: { createdAt: true },
        });
        if (msg) afterDate = msg.createdAt;
      }

      counts[key] = await prisma.message.count({
        where: {
          teamId,
          ...topicFilter,
          senderId: { not: user.id },
          ...(afterDate ? { createdAt: { gt: afterDate } } : {}),
        },
      });
    })
  );

  return c.json({ data: counts });
});

export { messagesRouter };
