import { randomUUID } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../prisma";
import {
  publishDmMessageCreated,
  publishUserInboxUpdated,
} from "./realtime-hub";

type Db = PrismaClient | Prisma.TransactionClient;

async function postWorkspaceChatSystemMessage(input: {
  db: Db;
  conversationId: string;
  actorUserId: string;
  content: string;
}): Promise<void> {
  const message = await input.db.directMessage.create({
    data: {
      id: randomUUID(),
      conversationId: input.conversationId,
      senderId: input.actorUserId,
      content: input.content,
      mediaType: "system",
    },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      reactions: true,
    },
  });

  await input.db.conversation.update({
    where: { id: input.conversationId },
    data: { updatedAt: new Date() },
  });

  publishDmMessageCreated({
    conversationId: input.conversationId,
    message,
  });

  const audience = await input.db.conversationParticipant.findMany({
    where: { conversationId: input.conversationId, hiddenAt: null },
    select: { userId: true },
  });
  publishUserInboxUpdated(
    audience.map((row) => row.userId),
    { kind: "dm", conversationId: input.conversationId },
  );
}

function conversationRoleForTeamRole(
  role: string,
): "owner" | "admin" | "member" {
  if (role === "owner") return "owner";
  if (role === "team_leader" || role === "workspace_admin") return "admin";
  return "member";
}

async function applyRosterDiff(
  db: Db,
  conversationId: string,
  team: { name: string; image: string | null },
  conversation: {
    name: string | null;
    image: string | null;
    participants: Array<{
      userId: string;
      role: string;
      hiddenAt: Date | null;
    }>;
  },
  desired: Map<string, "owner" | "admin" | "member">,
) {
  const existing = new Map(
    conversation.participants.map((row) => [row.userId, row]),
  );

  const toAdd: Array<{ userId: string; role: "owner" | "admin" | "member" }> =
    [];
  const toUpdate: Array<{ userId: string; role: "owner" | "admin" | "member" }> =
    [];
  const toRemove: string[] = [];
  const unhide: string[] = [];

  for (const [userId, role] of desired) {
    const row = existing.get(userId);
    if (!row) {
      toAdd.push({ userId, role });
      continue;
    }
    if (row.role !== role) toUpdate.push({ userId, role });
    if (row.hiddenAt) unhide.push(userId);
  }
  for (const userId of existing.keys()) {
    if (!desired.has(userId)) toRemove.push(userId);
  }

  const nameDirty = conversation.name !== team.name;
  const imageDirty = (conversation.image ?? null) !== (team.image ?? null);

  if (
    !toAdd.length &&
    !toUpdate.length &&
    !toRemove.length &&
    !unhide.length &&
    !nameDirty &&
    !imageDirty
  ) {
    return;
  }

  if (nameDirty || imageDirty) {
    await db.conversation.update({
      where: { id: conversationId },
      data: {
        ...(nameDirty ? { name: team.name } : {}),
        ...(imageDirty ? { image: team.image } : {}),
      },
    });
  }
  for (const row of toAdd) {
    await db.conversationParticipant.create({
      data: {
        id: randomUUID(),
        conversationId,
        userId: row.userId,
        role: row.role,
      },
    });
  }
  for (const row of toUpdate) {
    await db.conversationParticipant.update({
      where: {
        conversationId_userId: { conversationId, userId: row.userId },
      },
      data: { role: row.role },
    });
  }
  for (const userId of unhide) {
    await db.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { hiddenAt: null },
    });
  }
  if (toRemove.length) {
    await db.conversationParticipant.deleteMany({
      where: { conversationId, userId: { in: toRemove } },
    });
  }
}

/**
 * Find or create the designated Chat-tab conversation for a workspace and
 * reconcile participants with the current TeamMember roster.
 */
export async function ensureWorkspaceChat(
  teamId: string,
  db: Db = defaultPrisma,
): Promise<{ id: string; participantUserIds: string[] } | null> {
  const team = await db.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      name: true,
      image: true,
      members: { select: { userId: true, role: true } },
    },
  });
  if (!team || team.members.length === 0) return null;

  let conversation = await db.conversation.findUnique({
    where: { workspaceChatKey: teamId },
    select: {
      id: true,
      name: true,
      image: true,
      participants: { select: { userId: true, role: true, hiddenAt: true } },
    },
  });

  if (!conversation) {
    try {
      conversation = await db.conversation.create({
        data: {
          id: randomUUID(),
          name: team.name,
          image: team.image,
          isGroup: true,
          teamId: team.id,
          workspaceChatKey: team.id,
          participants: {
            create: team.members.map((member) => ({
              id: randomUUID(),
              userId: member.userId,
              role: conversationRoleForTeamRole(member.role),
            })),
          },
        },
        select: {
          id: true,
          name: true,
          image: true,
          participants: { select: { userId: true, role: true, hiddenAt: true } },
        },
      });
    } catch {
      conversation = await db.conversation.findUnique({
        where: { workspaceChatKey: teamId },
        select: {
          id: true,
          name: true,
          image: true,
          participants: { select: { userId: true, role: true, hiddenAt: true } },
        },
      });
      if (!conversation) return null;
    }
  }

  const desired = new Map(
    team.members.map((member) => [
      member.userId,
      conversationRoleForTeamRole(member.role),
    ]),
  );

  await applyRosterDiff(db, conversation.id, team, conversation, desired);

  return { id: conversation.id, participantUserIds: [...desired.keys()] };
}

/** Ensure every workspace the user belongs to has a Chat-tab thread. */
export async function ensureWorkspaceChatsForUser(
  userId: string,
  db: Db = defaultPrisma,
): Promise<void> {
  const memberships = await db.teamMember.findMany({
    where: { userId },
    select: { teamId: true },
  });
  for (const row of memberships) {
    await ensureWorkspaceChat(row.teamId, db);
  }
}

/** Add (or unhide) one member on the workspace chat after they join the team. */
export async function addMemberToWorkspaceChat(
  teamId: string,
  userId: string,
  teamRole: string,
  db: Db = defaultPrisma,
): Promise<void> {
  // Capture before ensure/sync — ensureWorkspaceChat already adds them from TeamMember.
  const prior = await db.conversation.findUnique({
    where: { workspaceChatKey: teamId },
    select: {
      participants: {
        where: { userId },
        select: { hiddenAt: true },
      },
    },
  });
  const priorRow = prior?.participants[0];
  // Skip announce when the workspace chat is first created (e.g. new workspace).
  const isNewMember = !!prior && (!priorRow || !!priorRow.hiddenAt);

  const ensured = await ensureWorkspaceChat(teamId, db);
  if (!ensured) return;

  const role = conversationRoleForTeamRole(teamRole);
  await db.conversationParticipant.upsert({
    where: {
      conversationId_userId: {
        conversationId: ensured.id,
        userId,
      },
    },
    create: {
      id: randomUUID(),
      conversationId: ensured.id,
      userId,
      role,
    },
    update: { role, hiddenAt: null },
  });

  if (isNewMember) {
    const actor = await db.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    const label = actor?.name?.trim() || "Someone";
    try {
      await postWorkspaceChatSystemMessage({
        db,
        conversationId: ensured.id,
        actorUserId: userId,
        content: `${label} joined the workspace`,
      });
    } catch (err) {
      console.warn("[workspace-chat] join system message failed", err);
    }
  }

  publishUserInboxUpdated([userId], {
    kind: "dm",
    conversationId: ensured.id,
  });
}

/** Remove one member from the workspace chat after they leave the team. */
export async function removeMemberFromWorkspaceChat(
  teamId: string,
  userId: string,
  db: Db = defaultPrisma,
): Promise<void> {
  const conversation = await db.conversation.findUnique({
    where: { workspaceChatKey: teamId },
    select: { id: true },
  });
  if (!conversation) return;

  const wasMember = await db.conversationParticipant.findUnique({
    where: {
      conversationId_userId: {
        conversationId: conversation.id,
        userId,
      },
    },
    select: { id: true },
  });

  if (wasMember) {
    const actor = await db.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    const label = actor?.name?.trim() || "Someone";
    try {
      // Post while they are still a participant so the thread stays current.
      await postWorkspaceChatSystemMessage({
        db,
        conversationId: conversation.id,
        actorUserId: userId,
        content: `${label} left the workspace`,
      });
    } catch (err) {
      console.warn("[workspace-chat] leave system message failed", err);
    }
  }

  await db.conversationParticipant.deleteMany({
    where: { conversationId: conversation.id, userId },
  });

  publishUserInboxUpdated([userId], {
    kind: "dm",
    conversationId: conversation.id,
  });
}

export async function isWorkspaceChatConversation(
  conversationId: string,
  db: Db = defaultPrisma,
): Promise<boolean> {
  const row = await db.conversation.findUnique({
    where: { id: conversationId },
    select: { workspaceChatKey: true },
  });
  return !!row?.workspaceChatKey;
}

/** Keep chat title/photo in sync when workspace settings change. */
export async function syncWorkspaceChatProfile(
  teamId: string,
  patch: { name?: string; image?: string | null },
  db: Db = defaultPrisma,
): Promise<void> {
  const data: { name?: string; image?: string | null } = {};
  if (typeof patch.name === "string" && patch.name.trim()) {
    data.name = patch.name.trim();
  }
  if (patch.image !== undefined) data.image = patch.image;
  if (Object.keys(data).length === 0) return;

  await db.conversation.updateMany({
    where: { workspaceChatKey: teamId },
    data,
  });
}
