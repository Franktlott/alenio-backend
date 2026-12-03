import { randomUUID } from "crypto";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../prisma";
import { sendPushToUsers } from "./push";
import {
  dmRealtimeKey,
  publishDmMessageCreated,
  publishRealtime,
  publishUserInboxUpdated,
  userRealtimeKey,
  type CallEndedEvent,
  type CallInviteEvent,
  type CallUpdatedEvent,
} from "./realtime-hub";

export const CHAT_CALL_GRACE_MS = 30_000;
export const LIVE_CHAT_CALL_STATUSES = ["ringing", "active", "pending_end"] as const;
export type LiveChatCallStatus = (typeof LIVE_CHAT_CALL_STATUSES)[number];
export type ChatCallStatus = LiveChatCallStatus | "ended";

export type ChatCallSessionView = {
  id: string;
  conversationId: string;
  roomId: string;
  roomName: string;
  initiatorId: string;
  initiatorName: string;
  initiatorImage: string | null;
  status: ChatCallStatus;
  startedAt: Date;
  endedAt: Date | null;
  pendingEndAt: Date | null;
  durationSec: number | null;
  historyMessageId: string | null;
  participantCount: number;
  recipientIds: string[];
};

type Db = PrismaClient;

const pendingFinalizeTimers = new Map<string, ReturnType<typeof setTimeout>>();

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "P2002"
  );
}

function formatCallHistoryContent(input: {
  status: ChatCallStatus;
  initiatorName: string;
  durationSec?: number | null;
}): string {
  if (input.status === "ended") {
    const secs = Math.max(0, input.durationSec ?? 0);
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    const dur =
      mins > 0 ? `${mins}m ${rem.toString().padStart(2, "0")}s` : `${rem}s`;
    return `Video call · ${dur}`;
  }
  if (input.status === "pending_end") {
    return "Video call ending…";
  }
  // Neutral copy — "started a video call" reads like a live invite in the inbox.
  return "Video call";
}

async function loadSessionView(
  db: Db,
  sessionId: string,
): Promise<ChatCallSessionView | null> {
  const session = await db.chatCallSession.findUnique({
    where: { id: sessionId },
    include: {
      initiator: { select: { id: true, name: true, image: true } },
      participants: {
        select: { userId: true, leftAt: true },
      },
    },
  });
  if (!session) return null;
  const present = session.participants.filter((p) => !p.leftAt);
  const conversation = await db.conversation.findUnique({
    where: { id: session.conversationId },
    select: { participants: { select: { userId: true } } },
  });
  const recipientIds = (conversation?.participants ?? [])
    .map((p) => p.userId)
    .filter((id) => id !== session.initiatorId);
  return {
    id: session.id,
    conversationId: session.conversationId,
    roomId: session.roomId,
    roomName: session.roomName,
    initiatorId: session.initiatorId,
    initiatorName: session.initiator.name || "Someone",
    initiatorImage: session.initiator.image,
    status: session.status as ChatCallStatus,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    pendingEndAt: session.pendingEndAt,
    durationSec: session.durationSec,
    historyMessageId: session.historyMessageId,
    participantCount: present.length,
    recipientIds,
  };
}

function publishInvite(view: ChatCallSessionView) {
  const event: CallInviteEvent = {
    type: "call.invite",
    channel: "call",
    invite: {
      id: view.id,
      roomId: view.roomId,
      roomName: view.roomName,
      conversationId: view.conversationId,
      callerId: view.initiatorId,
      callerName: view.initiatorName,
      callerImage: view.initiatorImage,
      status: view.status === "ringing" ? "ringing" : "active",
      createdAt: view.startedAt.getTime(),
      expiresAt: Date.now() + 10 * 60 * 1000,
    },
  };
  for (const userId of view.recipientIds) {
    publishRealtime(event, userRealtimeKey(userId));
  }
}

function publishEnded(
  view: ChatCallSessionView,
  reason: CallEndedEvent["reason"],
) {
  const event: CallEndedEvent = {
    type: "call.ended",
    channel: "call",
    roomId: view.roomId,
    inviteId: view.id,
    reason,
  };
  const audience = new Set([...view.recipientIds, view.initiatorId]);
  for (const userId of audience) {
    publishRealtime(event, userRealtimeKey(userId));
  }
}

function publishUpdated(view: ChatCallSessionView) {
  const event: CallUpdatedEvent = {
    type: "call.updated",
    channel: "call",
    conversationId: view.conversationId,
    sessionId: view.id,
    roomId: view.roomId,
    roomName: view.roomName,
    callerName: view.initiatorName,
    callerImage: view.initiatorImage,
    status: view.status,
    participantCount: view.participantCount,
    startedAt: view.startedAt.getTime(),
    endedAt: view.endedAt?.getTime() ?? null,
    durationSec: view.durationSec,
    historyMessageId: view.historyMessageId,
  };
  publishRealtime(event, dmRealtimeKey(view.conversationId));
  const audience = new Set([...view.recipientIds, view.initiatorId]);
  for (const userId of audience) {
    publishRealtime(event, userRealtimeKey(userId));
  }
}

async function countPresent(db: Db, sessionId: string): Promise<number> {
  return db.chatCallParticipant.count({
    where: { sessionId, leftAt: null },
  });
}

async function upsertPresentParticipant(
  db: Db,
  sessionId: string,
  userId: string,
): Promise<void> {
  const now = new Date();
  await db.chatCallParticipant.upsert({
    where: { sessionId_userId: { sessionId, userId } },
    create: {
      id: randomUUID(),
      sessionId,
      userId,
      joinedAt: now,
      lastSeenAt: now,
      leftAt: null,
    },
    update: {
      leftAt: null,
      lastSeenAt: now,
    },
  });
}

async function conversationParticipantIds(
  db: Db,
  conversationId: string,
): Promise<string[]> {
  const rows = await db.conversationParticipant.findMany({
    where: { conversationId },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

async function ensureHistoryMessage(
  db: Db,
  view: ChatCallSessionView,
): Promise<string | null> {
  const content = formatCallHistoryContent({
    status: view.status,
    initiatorName: view.initiatorName,
    durationSec: view.durationSec,
  });

  if (view.historyMessageId) {
    const message = await db.directMessage.update({
      where: { id: view.historyMessageId },
      data: {
        content,
        mediaType: "call",
        mediaUrl: view.id,
      },
      include: {
        sender: { select: { id: true, name: true, email: true, image: true } },
        reactions: true,
      },
    });

    await db.conversation.update({
      where: { id: view.conversationId },
      data: { updatedAt: new Date() },
    });

    // Refresh open threads + inbox preview (no push).
    publishDmMessageCreated({
      conversationId: view.conversationId,
      message,
    });
    const audience = await conversationParticipantIds(db, view.conversationId);
    publishUserInboxUpdated(audience, {
      kind: "dm",
      conversationId: view.conversationId,
    });

    return view.historyMessageId;
  }

  const message = await db.directMessage.create({
    data: {
      id: randomUUID(),
      conversationId: view.conversationId,
      senderId: view.initiatorId,
      content,
      mediaType: "call",
      mediaUrl: view.id,
    },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      reactions: true,
    },
  });

  await db.chatCallSession.update({
    where: { id: view.id },
    data: { historyMessageId: message.id },
  });

  await db.conversation.update({
    where: { id: view.conversationId },
    data: { updatedAt: new Date() },
  });

  // Realtime message only — never a message push (call push is separate).
  publishDmMessageCreated({
    conversationId: view.conversationId,
    message,
  });
  const audience = await conversationParticipantIds(db, view.conversationId);
  publishUserInboxUpdated(audience, {
    kind: "dm",
    conversationId: view.conversationId,
  });

  return message.id;
}

function scheduleFinalize(sessionId: string, db: Db, delayMs: number) {
  const existing = pendingFinalizeTimers.get(sessionId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    pendingFinalizeTimers.delete(sessionId);
    void finalizePendingEnds(db, { sessionId }).catch((err) => {
      console.error(`[chat-call] finalize failed session=${sessionId}`, err);
    });
  }, Math.max(0, delayMs));
  pendingFinalizeTimers.set(sessionId, timer);
}

function cancelScheduledFinalize(sessionId: string) {
  const existing = pendingFinalizeTimers.get(sessionId);
  if (existing) {
    clearTimeout(existing);
    pendingFinalizeTimers.delete(sessionId);
  }
}

export async function finalizePendingEnds(
  db: Db = defaultPrisma,
  opts?: { sessionId?: string; now?: Date },
): Promise<number> {
  const now = opts?.now ?? new Date();
  const where = opts?.sessionId
    ? {
        id: opts.sessionId,
        status: "pending_end" as const,
        pendingEndAt: { lte: now },
      }
    : {
        status: "pending_end" as const,
        pendingEndAt: { lte: now },
      };

  const candidates = await db.chatCallSession.findMany({ where });
  let ended = 0;
  for (const session of candidates) {
    const present = await countPresent(db, session.id);
    if (present > 0) {
      await db.chatCallSession.update({
        where: { id: session.id },
        data: { status: "active", pendingEndAt: null },
      });
      cancelScheduledFinalize(session.id);
      const view = await loadSessionView(db, session.id);
      if (view) publishUpdated(view);
      continue;
    }

    const durationSec = Math.max(
      0,
      Math.floor((now.getTime() - session.startedAt.getTime()) / 1000),
    );
    await db.chatCallSession.update({
      where: { id: session.id },
      data: {
        status: "ended",
        endedAt: now,
        pendingEndAt: null,
        durationSec,
      },
    });
    cancelScheduledFinalize(session.id);
    const view = await loadSessionView(db, session.id);
    if (!view) continue;
    await ensureHistoryMessage(db, view);
    const refreshed = await loadSessionView(db, session.id);
    if (refreshed) {
      publishEnded(refreshed, "ended");
      publishUpdated(refreshed);
    }
    ended += 1;
  }
  return ended;
}

export async function getLiveChatCallForConversation(
  conversationId: string,
  db: Db = defaultPrisma,
): Promise<ChatCallSessionView | null> {
  await finalizePendingEnds(db);
  const session = await db.chatCallSession.findFirst({
    where: {
      conversationId,
      status: { in: [...LIVE_CHAT_CALL_STATUSES] },
    },
    orderBy: { startedAt: "desc" },
  });
  if (!session) return null;
  return loadSessionView(db, session.id);
}

export async function getLiveChatCallForRoom(
  roomId: string,
  db: Db = defaultPrisma,
): Promise<ChatCallSessionView | null> {
  await finalizePendingEnds(db);
  const session = await db.chatCallSession.findFirst({
    where: {
      roomId,
      status: { in: [...LIVE_CHAT_CALL_STATUSES] },
    },
    orderBy: { startedAt: "desc" },
  });
  if (!session) return null;
  return loadSessionView(db, session.id);
}

export async function getChatCallSessionById(
  sessionId: string,
  db: Db = defaultPrisma,
): Promise<ChatCallSessionView | null> {
  await finalizePendingEnds(db);
  return loadSessionView(db, sessionId);
}

export async function getIncomingChatCallForUser(
  userId: string,
  db: Db = defaultPrisma,
): Promise<ChatCallSessionView | null> {
  await finalizePendingEnds(db);
  const membership = await db.conversationParticipant.findMany({
    where: { userId },
    select: { conversationId: true },
  });
  if (membership.length === 0) return null;
  const conversationIds = membership.map((m) => m.conversationId);
  const session = await db.chatCallSession.findFirst({
    where: {
      conversationId: { in: conversationIds },
      // Empty-room grace is not an incoming ring.
      status: { in: ["ringing", "active"] },
    },
    orderBy: [{ status: "asc" }, { startedAt: "desc" }],
  });
  if (!session) return null;
  const view = await loadSessionView(db, session.id);
  if (!view || view.participantCount === 0) return null;
  // Starter shouldn't get a ringing banner for their own outbound call —
  // active still returns so the nav Join chip can stay available.
  if (view.initiatorId === userId && view.status === "ringing") return null;
  return view;
}

/**
 * Inserts per-recipient notify claims. Unique hits mean already notified (skip).
 * Soft-fails other DB errors so a bad FK cannot abort the whole ring/push.
 */
async function claimNotifyRecipients(
  db: Db,
  sessionId: string,
  recipientIds: string[],
): Promise<string[]> {
  const claimed: string[] = [];
  for (const recipientId of recipientIds) {
    try {
      await db.chatCallNotifyClaim.create({
        data: {
          id: randomUUID(),
          sessionId,
          recipientId,
        },
      });
      claimed.push(recipientId);
    } catch (err) {
      if (isUniqueViolation(err)) continue;
      // Still notify this recipient once for this create/recovery attempt.
      console.error(
        `[chat-call] notify claim failed session=${sessionId} recipient=${recipientId}`,
        err,
      );
      claimed.push(recipientId);
    }
  }
  return claimed;
}

/**
 * Lock-screen / push copy by call origin.
 * - DM: lead with the person
 * - Group / workspace: lead with the room, body names the starter
 */
export function buildChatCallPushCopy(input: {
  callerName: string;
  isGroup: boolean;
  isWorkspaceChat?: boolean;
  conversationName?: string | null;
}): { title: string; body: string } {
  const caller = input.callerName.trim() || "Someone";
  if (!input.isGroup) {
    return { title: caller, body: "is calling you" };
  }
  if (input.isWorkspaceChat) {
    const workspace =
      input.conversationName?.trim() || "Workspace";
    return {
      title: workspace,
      body: `${caller} started a workspace call`,
    };
  }
  const group = input.conversationName?.trim() || "Group chat";
  return {
    title: group,
    body: `${caller} started a video call`,
  };
}

export function buildCalendarCallPushCopy(input: {
  callerName: string;
  meetingTitle?: string | null;
}): { title: string; body: string } {
  const caller = input.callerName.trim() || "Someone";
  const meeting = input.meetingTitle?.trim() || "Meeting";
  return {
    title: meeting,
    body: `${caller} started the meeting`,
  };
}

async function notifyChatCallPeers(input: {
  db: Db;
  session: ChatCallSessionView;
  recipientIds: string[];
  displayName: string;
  callerImage?: string | null;
  isGroup: boolean;
  isWorkspaceChat: boolean;
  conversationName?: string | null;
}): Promise<string[]> {
  const {
    db,
    session,
    recipientIds,
    displayName,
    callerImage,
    isGroup,
    isWorkspaceChat,
    conversationName,
  } = input;
  if (recipientIds.length === 0) return [];

  const claimed = await claimNotifyRecipients(db, session.id, recipientIds);
  if (claimed.length === 0) return [];

  const { title, body } = buildChatCallPushCopy({
    callerName: displayName,
    isGroup,
    isWorkspaceChat,
    conversationName,
  });

  try {
    await sendPushToUsers(
      claimed,
      title,
      body,
      {
        conversationId: session.conversationId,
        type: "video_call",
        roomId: session.roomId,
        roomName: session.roomName,
        inviteId: session.id,
        sessionId: session.id,
      },
      "notifMeetings",
      undefined,
      callerImage ?? undefined,
    );
  } catch (err) {
    console.error(`[chat-call] push failed session=${session.id}`, err);
  }
  return claimed;
}

export async function joinOrCreateChatCallSession(input: {
  conversationId: string;
  userId: string;
  displayName: string;
  callerImage?: string | null;
  db?: Db;
}): Promise<{
  session: ChatCallSessionView;
  created: boolean;
  notifiedUserIds: string[];
}> {
  const db = input.db ?? defaultPrisma;
  await finalizePendingEnds(db);

  const conversation = await db.conversation.findUnique({
    where: { id: input.conversationId },
    select: {
      id: true,
      name: true,
      isGroup: true,
      workspaceChatKey: true,
      participants: { select: { userId: true } },
    },
  });
  if (!conversation) {
    throw new Error("CONVERSATION_NOT_FOUND");
  }
  const isParticipant = conversation.participants.some(
    (p) => p.userId === input.userId,
  );
  if (!isParticipant) {
    throw new Error("FORBIDDEN");
  }

  const recipientIds = conversation.participants
    .map((p) => p.userId)
    .filter((id) => id !== input.userId);

  const isWorkspaceChat = !!conversation.workspaceChatKey;
  const roomName = conversation.isGroup
    ? conversation.name?.trim() ||
      (isWorkspaceChat ? "Workspace call" : "Group call")
    : input.displayName;

  const existing = await db.chatCallSession.findFirst({
    where: {
      conversationId: conversation.id,
      status: { in: [...LIVE_CHAT_CALL_STATUSES] },
    },
  });

  if (existing) {
    if (existing.status === "ended") {
      throw new Error("SESSION_ENDED");
    }
    await upsertPresentParticipant(db, existing.id, input.userId);
    if (existing.status === "pending_end" || existing.status === "ringing") {
      await db.chatCallSession.update({
        where: { id: existing.id },
        data: {
          status: "active",
          pendingEndAt: null,
        },
      });
      cancelScheduledFinalize(existing.id);
    } else if (existing.status === "active") {
      await db.chatCallSession.update({
        where: { id: existing.id },
        data: { pendingEndAt: null },
      });
    }
    const view = await loadSessionView(db, existing.id);
    if (!view) throw new Error("SESSION_MISSING");
    publishUpdated(view);
    // Peer first answer: clear ringing banners via call.ended reason joined.
    if (existing.status === "ringing" && input.userId !== existing.initiatorId) {
      publishEnded(view, "joined");
    }

    // Existing live session — never push/invite again (leave→rejoin stays quiet).
    return {
      session: view,
      created: false,
      notifiedUserIds: [],
    };
  }

  let createdId: string | null = null;
  try {
    const session = await db.chatCallSession.create({
      data: {
        id: randomUUID(),
        conversationId: conversation.id,
        roomId: conversation.id,
        roomName,
        initiatorId: input.userId,
        // Ringing so the first invite/push shows the incoming banner; we flip
        // to active right after publish so solo presence is still authoritative.
        status: "ringing",
        startedAt: new Date(),
        participants: {
          create: {
            id: randomUUID(),
            userId: input.userId,
            joinedAt: new Date(),
            lastSeenAt: new Date(),
          },
        },
      },
    });
    createdId = session.id;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    // Concurrent create — join the winner.
    const winner = await db.chatCallSession.findFirst({
      where: {
        conversationId: conversation.id,
        status: { in: [...LIVE_CHAT_CALL_STATUSES] },
      },
    });
    if (!winner) throw err;
    await upsertPresentParticipant(db, winner.id, input.userId);
    if (winner.status === "pending_end" || winner.status === "ringing") {
      await db.chatCallSession.update({
        where: { id: winner.id },
        data: { status: "active", pendingEndAt: null },
      });
      cancelScheduledFinalize(winner.id);
    }
    const view = await loadSessionView(db, winner.id);
    if (!view) throw new Error("SESSION_MISSING");
    publishUpdated(view);
    return { session: view, created: false, notifiedUserIds: [] };
  }

  const ringingView = await loadSessionView(db, createdId!);
  if (!ringingView) throw new Error("SESSION_MISSING");

  const historyId = await ensureHistoryMessage(db, ringingView);
  const withHistory = historyId
    ? { ...ringingView, historyMessageId: historyId }
    : ringingView;

  const claimed = await notifyChatCallPeers({
    db,
    session: withHistory,
    recipientIds,
    displayName: input.displayName,
    callerImage: input.callerImage,
    isGroup: conversation.isGroup,
    isWorkspaceChat,
    conversationName: conversation.name,
  });

  // First (and only) ring to peers — must be status ringing for the banner.
  publishInvite(withHistory);

  await db.chatCallSession.update({
    where: { id: withHistory.id },
    data: { status: "active" },
  });
  const activeView = await loadSessionView(db, withHistory.id);
  if (activeView) publishUpdated(activeView);

  return {
    session: activeView ?? { ...withHistory, status: "active" },
    created: true,
    notifiedUserIds: claimed,
  };
}

export async function leaveChatCallSession(input: {
  roomId: string;
  userId: string;
  db?: Db;
}): Promise<{
  session: ChatCallSessionView | null;
  left: boolean;
  pendingEnd: boolean;
  ended: boolean;
}> {
  const db = input.db ?? defaultPrisma;
  await finalizePendingEnds(db);

  const session = await db.chatCallSession.findFirst({
    where: {
      roomId: input.roomId,
      status: { in: [...LIVE_CHAT_CALL_STATUSES] },
    },
  });
  if (!session) {
    return { session: null, left: false, pendingEnd: false, ended: false };
  }

  const now = new Date();
  const updated = await db.chatCallParticipant.updateMany({
    where: {
      sessionId: session.id,
      userId: input.userId,
      leftAt: null,
    },
    data: { leftAt: now, lastSeenAt: now },
  });
  if (updated.count === 0) {
    // Ensure row exists as left for webhook reconciliation.
    await db.chatCallParticipant.upsert({
      where: {
        sessionId_userId: { sessionId: session.id, userId: input.userId },
      },
      create: {
        id: randomUUID(),
        sessionId: session.id,
        userId: input.userId,
        joinedAt: now,
        leftAt: now,
        lastSeenAt: now,
      },
      update: { leftAt: now, lastSeenAt: now },
    });
  }

  const present = await countPresent(db, session.id);
  if (present > 0) {
    await db.chatCallSession.update({
      where: { id: session.id },
      data: { status: "active", pendingEndAt: null },
    });
    cancelScheduledFinalize(session.id);
    const view = await loadSessionView(db, session.id);
    if (view) publishUpdated(view);
    return { session: view, left: true, pendingEnd: false, ended: false };
  }

  const pendingEndAt = new Date(now.getTime() + CHAT_CALL_GRACE_MS);
  await db.chatCallSession.update({
    where: { id: session.id },
    data: {
      status: "pending_end",
      pendingEndAt,
    },
  });
  scheduleFinalize(session.id, db, CHAT_CALL_GRACE_MS + 50);
  const view = await loadSessionView(db, session.id);
  if (view) {
    // Empty-room grace is silent: drop ringing banners/chips. Do not push again.
    // Session stays live server-side so a quick reconnect can rejoin without a new ring.
    publishEnded(view, "left");
    publishUpdated(view);
  }
  return { session: view, left: true, pendingEnd: true, ended: false };
}

/** Force-end a live session (rare). Prefer leaveChatCallSession. */
export async function forceEndChatCallSession(input: {
  roomId: string;
  userId: string;
  reason?: CallEndedEvent["reason"];
  db?: Db;
}): Promise<ChatCallSessionView | null> {
  const db = input.db ?? defaultPrisma;
  const session = await db.chatCallSession.findFirst({
    where: {
      roomId: input.roomId,
      status: { in: [...LIVE_CHAT_CALL_STATUSES] },
    },
  });
  if (!session) return null;

  const now = new Date();
  await db.chatCallParticipant.updateMany({
    where: { sessionId: session.id, leftAt: null },
    data: { leftAt: now, lastSeenAt: now },
  });
  const durationSec = Math.max(
    0,
    Math.floor((now.getTime() - session.startedAt.getTime()) / 1000),
  );
  await db.chatCallSession.update({
    where: { id: session.id },
    data: {
      status: "ended",
      endedAt: now,
      pendingEndAt: null,
      durationSec,
    },
  });
  cancelScheduledFinalize(session.id);
  const view = await loadSessionView(db, session.id);
  if (!view) return null;
  await ensureHistoryMessage(db, view);
  const refreshed = await loadSessionView(db, session.id);
  if (refreshed) {
    publishEnded(refreshed, input.reason ?? "ended");
    publishUpdated(refreshed);
  }
  return refreshed;
}

export async function touchChatCallParticipant(input: {
  roomId: string;
  userId: string;
  present: boolean;
  db?: Db;
}): Promise<ChatCallSessionView | null> {
  const db = input.db ?? defaultPrisma;
  if (input.present) {
    const live = await getLiveChatCallForRoom(input.roomId, db);
    if (!live) return null;
    await upsertPresentParticipant(db, live.id, input.userId);
    if (live.status === "pending_end") {
      await db.chatCallSession.update({
        where: { id: live.id },
        data: { status: "active", pendingEndAt: null },
      });
      cancelScheduledFinalize(live.id);
    }
    const view = await loadSessionView(db, live.id);
    if (view) publishUpdated(view);
    return view;
  }
  const result = await leaveChatCallSession({
    roomId: input.roomId,
    userId: input.userId,
    db,
  });
  return result.session;
}

export function clearChatCallFinalizeTimersForTests() {
  for (const timer of pendingFinalizeTimers.values()) clearTimeout(timer);
  pendingFinalizeTimers.clear();
}
