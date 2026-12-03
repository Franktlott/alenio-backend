import { describe, expect, test, beforeEach, mock } from "bun:test";
import {
  CHAT_CALL_GRACE_MS,
  buildCalendarCallPushCopy,
  buildChatCallPushCopy,
  clearChatCallFinalizeTimersForTests,
  finalizePendingEnds,
  forceEndChatCallSession,
  getLiveChatCallForConversation,
  joinOrCreateChatCallSession,
  leaveChatCallSession,
} from "./chat-call-sessions";

mock.module("./push", () => ({
  sendPushToUsers: async () => 0,
}));

type Row = Record<string, unknown>;

function createMemoryDb() {
  const sessions = new Map<string, Row>();
  const participants = new Map<string, Row>();
  const claims = new Map<string, Row>();
  const messages = new Map<string, Row>();
  const conversations = new Map<string, Row>();

  conversations.set("conv-1", {
    id: "conv-1",
    name: null,
    isGroup: false,
    workspaceChatKey: null,
    participants: [{ userId: "alice" }, { userId: "bob" }],
  });
  conversations.set("conv-group", {
    id: "conv-group",
    name: "Trio",
    isGroup: true,
    workspaceChatKey: null,
    participants: [
      { userId: "alice" },
      { userId: "bob" },
      { userId: "carol" },
    ],
  });
  conversations.set("conv-workspace", {
    id: "conv-workspace",
    name: "Lott Technologies Group, LLC",
    isGroup: true,
    workspaceChatKey: "team-1",
    participants: [{ userId: "alice" }, { userId: "bob" }],
  });

  const users: Record<string, Row> = {
    alice: { id: "alice", name: "Alice", image: null },
    bob: { id: "bob", name: "Bob", image: null },
    carol: { id: "carol", name: "Carol", image: null },
  };

  const db = {
    conversation: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        conversations.get(where.id) ?? null,
      update: async () => ({}),
    },
    chatCallSession: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const s = sessions.get(where.id);
        if (!s) return null;
        return {
          ...s,
          initiator: users[s.initiatorId as string],
          participants: [...participants.values()].filter(
            (p) => p.sessionId === s.id,
          ),
        };
      },
      findFirst: async ({
        where,
      }: {
        where: {
          conversationId?: string | { in: string[] };
          roomId?: string;
          status?: { in: string[] } | string;
          id?: string;
          pendingEndAt?: { lte: Date };
        };
      }) => {
        const list = [...sessions.values()].filter((s) => {
          if (where.id && s.id !== where.id) return false;
          if (
            typeof where.conversationId === "string" &&
            s.conversationId !== where.conversationId
          )
            return false;
          if (where.roomId && s.roomId !== where.roomId) return false;
          if (where.status) {
            if (typeof where.status === "string") {
              if (s.status !== where.status) return false;
            } else if (where.status.in && !where.status.in.includes(s.status as string)) {
              return false;
            }
          }
          if (where.pendingEndAt?.lte) {
            const pe = s.pendingEndAt as Date | null;
            if (!pe || pe > where.pendingEndAt.lte) return false;
          }
          return true;
        });
        return list[0]
          ? {
              ...list[0],
              initiator: users[list[0].initiatorId as string],
              participants: [...participants.values()].filter(
                (p) => p.sessionId === list[0].id,
              ),
            }
          : null;
      },
      findMany: async ({
        where,
      }: {
        where: {
          status?: string;
          pendingEndAt?: { lte: Date };
          id?: string;
        };
      }) =>
        [...sessions.values()].filter((s) => {
          if (where.id && s.id !== where.id) return false;
          if (where.status && s.status !== where.status) return false;
          if (where.pendingEndAt?.lte) {
            const pe = s.pendingEndAt as Date | null;
            if (!pe || pe > where.pendingEndAt.lte) return false;
          }
          return true;
        }),
      create: async ({ data }: { data: Row }) => {
        // Enforce partial unique: one live per conversation.
        const live = [...sessions.values()].find(
          (s) =>
            s.conversationId === data.conversationId &&
            ["ringing", "active", "pending_end"].includes(s.status as string),
        );
        if (live) {
          const err = new Error("Unique") as Error & { code: string };
          err.code = "P2002";
          throw err;
        }
        const id = data.id as string;
        const participantCreates =
          (data.participants as { create?: Row | Row[] } | undefined)?.create;
        const row = {
          ...data,
          participants: undefined,
          endedAt: null,
          pendingEndAt: null,
          durationSec: null,
          historyMessageId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        sessions.set(id, row);
        const creates = Array.isArray(participantCreates)
          ? participantCreates
          : participantCreates
            ? [participantCreates]
            : [];
        for (const p of creates) {
          participants.set(`${id}:${p.userId}`, {
            ...p,
            sessionId: id,
            leftAt: null,
          });
        }
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Row;
      }) => {
        const cur = sessions.get(where.id);
        if (!cur) throw new Error("missing");
        const next = { ...cur, ...data, updatedAt: new Date() };
        sessions.set(where.id, next);
        return next;
      },
    },
    chatCallParticipant: {
      count: async ({
        where,
      }: {
        where: { sessionId: string; leftAt: null };
      }) =>
        [...participants.values()].filter(
          (p) => p.sessionId === where.sessionId && p.leftAt == null,
        ).length,
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { sessionId_userId: { sessionId: string; userId: string } };
        create: Row;
        update: Row;
      }) => {
        const key = `${where.sessionId_userId.sessionId}:${where.sessionId_userId.userId}`;
        const existing = participants.get(key);
        if (existing) {
          const next = { ...existing, ...update };
          participants.set(key, next);
          return next;
        }
        const row = { ...create, sessionId: where.sessionId_userId.sessionId };
        participants.set(key, row);
        return row;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { sessionId: string; userId?: string; leftAt: null };
        data: Row;
      }) => {
        let count = 0;
        for (const [key, p] of participants) {
          if (p.sessionId !== where.sessionId) continue;
          if (where.userId && p.userId !== where.userId) continue;
          if (p.leftAt != null) continue;
          participants.set(key, { ...p, ...data });
          count += 1;
        }
        return { count };
      },
    },
    chatCallNotifyClaim: {
      create: async ({ data }: { data: Row }) => {
        const key = `${data.sessionId}:${data.recipientId}`;
        if (claims.has(key)) {
          const err = new Error("Unique") as Error & { code: string };
          err.code = "P2002";
          throw err;
        }
        claims.set(key, data);
        return data;
      },
      count: async ({ where }: { where: { sessionId: string } }) =>
        [...claims.values()].filter((c) => c.sessionId === where.sessionId)
          .length,
    },
    directMessage: {
      create: async ({ data }: { data: Row }) => {
        const id = (data.id as string) || `msg_${messages.size + 1}`;
        const row = {
          ...data,
          id,
          sender: users[data.senderId as string],
          reactions: [],
        };
        messages.set(id, row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Row;
      }) => {
        const cur = messages.get(where.id);
        if (!cur) throw new Error("missing msg");
        const next = { ...cur, ...data };
        messages.set(where.id, next);
        return next;
      },
    },
    conversationParticipant: {
      findMany: async () => [{ conversationId: "conv-1" }],
      findUnique: async () => ({ userId: "alice" }),
    },
    _sessions: sessions,
    _participants: participants,
    _claims: claims,
    _messages: messages,
  };

  return db as unknown as import("@prisma/client").PrismaClient & {
    _sessions: Map<string, Row>;
    _claims: Map<string, Row>;
    _messages: Map<string, Row>;
  };
}

describe("chat-call-sessions", () => {
  beforeEach(() => {
    clearChatCallFinalizeTimersForTests();
  });

  test("creates one session and claims notify once", async () => {
    const db = createMemoryDb();
    const first = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    expect(first.created).toBe(true);
    expect(first.notifiedUserIds).toEqual(["bob"]);
    expect(first.session.status).toBe("active");
    expect(db._messages.size).toBe(1);
    expect(db._claims.size).toBe(1);

    const second = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "bob",
      displayName: "Bob",
      db,
    });
    expect(second.created).toBe(false);
    expect(second.notifiedUserIds).toEqual([]);
    expect(second.session.id).toBe(first.session.id);
    expect(db._claims.size).toBe(1);
  });

  test("simultaneous create unique collision joins winner", async () => {
    const db = createMemoryDb();
    const a = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    // Second create hits unique and joins.
    const b = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "bob",
      displayName: "Bob",
      db,
    });
    expect(b.session.id).toBe(a.session.id);
    expect(db._sessions.size).toBe(1);
  });

  test("initiator leave keeps call when peer still present", async () => {
    const db = createMemoryDb();
    await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "bob",
      displayName: "Bob",
      db,
    });
    const left = await leaveChatCallSession({
      roomId: "conv-1",
      userId: "alice",
      db,
    });
    expect(left.pendingEnd).toBe(false);
    expect(left.session?.status).toBe("active");
    expect(left.session?.participantCount).toBe(1);
    const live = await getLiveChatCallForConversation("conv-1", db);
    expect(live?.id).toBeTruthy();
  });

  test("empty room starts grace; rejoin cancels; finalize ends", async () => {
    const db = createMemoryDb();
    const created = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    const left = await leaveChatCallSession({
      roomId: "conv-1",
      userId: "alice",
      db,
    });
    expect(left.pendingEnd).toBe(true);
    expect(left.session?.status).toBe("pending_end");
    expect(CHAT_CALL_GRACE_MS).toBe(30_000);

    // Starter reconnect during grace — same session, no second push/invite.
    const aliceBack = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    expect(aliceBack.created).toBe(false);
    expect(aliceBack.notifiedUserIds).toEqual([]);
    expect(aliceBack.session.id).toBe(created.session.id);
    expect(db._claims.size).toBe(1);

    await leaveChatCallSession({ roomId: "conv-1", userId: "alice", db });

    const rejoined = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "bob",
      displayName: "Bob",
      db,
    });
    expect(rejoined.created).toBe(false);
    expect(rejoined.notifiedUserIds).toEqual([]);
    expect(rejoined.session.status).toBe("active");
    expect(rejoined.session.id).toBe(created.session.id);

    await leaveChatCallSession({ roomId: "conv-1", userId: "bob", db });
    // Force finalize now.
    const session = [...db._sessions.values()][0];
    session.pendingEndAt = new Date(Date.now() - 1000);
    session.status = "pending_end";
    const ended = await finalizePendingEnds(db);
    expect(ended).toBe(1);
    expect([...db._sessions.values()][0].status).toBe("ended");

    const after = await getLiveChatCallForConversation("conv-1", db);
    expect(after).toBeNull();

    const next = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    expect(next.created).toBe(true);
    expect(next.session.id).not.toBe(created.session.id);
  });

  test("force end marks session ended", async () => {
    const db = createMemoryDb();
    const created = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    const ended = await forceEndChatCallSession({
      roomId: "conv-1",
      userId: "alice",
      db,
    });
    expect(ended?.status).toBe("ended");
    expect(ended?.id).toBe(created.session.id);
    expect(await getLiveChatCallForConversation("conv-1", db)).toBeNull();
  });

  test("concurrent joinOrCreate yields one live session", async () => {
    const db = createMemoryDb();
    const [a, b] = await Promise.all([
      joinOrCreateChatCallSession({
        conversationId: "conv-1",
        userId: "alice",
        displayName: "Alice",
        db,
      }),
      joinOrCreateChatCallSession({
        conversationId: "conv-1",
        userId: "bob",
        displayName: "Bob",
        db,
      }),
    ]);
    expect(a.session.id).toBe(b.session.id);
    expect(db._sessions.size).toBe(1);
    const createdCount = [a, b].filter((r) => r.created).length;
    expect(createdCount).toBe(1);
    // Notify only from the create path (one set of claims).
    expect(db._claims.size).toBeGreaterThanOrEqual(1);
    expect(a.notifiedUserIds.length + b.notifiedUserIds.length).toBeLessThanOrEqual(
      2,
    );
  });

  test("push copy is dynamic by call origin", () => {
    expect(
      buildChatCallPushCopy({
        callerName: "Alice",
        isGroup: false,
      }),
    ).toEqual({ title: "Alice", body: "is calling you" });

    expect(
      buildChatCallPushCopy({
        callerName: "Alice",
        isGroup: true,
        conversationName: "Trio",
      }),
    ).toEqual({ title: "Trio", body: "Alice started a video call" });

    expect(
      buildChatCallPushCopy({
        callerName: "Alice",
        isGroup: true,
        isWorkspaceChat: true,
        conversationName: "Lott Technologies Group, LLC",
      }),
    ).toEqual({
      title: "Lott Technologies Group, LLC",
      body: "Alice started a workspace call",
    });

    expect(
      buildCalendarCallPushCopy({
        callerName: "Alice",
        meetingTitle: "Weekly sync",
      }),
    ).toEqual({
      title: "Weekly sync",
      body: "Alice started the meeting",
    });
  });

  test("group call notifies each peer once", async () => {
    const db = createMemoryDb();
    const created = await joinOrCreateChatCallSession({
      conversationId: "conv-group",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    expect(created.created).toBe(true);
    expect(created.notifiedUserIds.sort()).toEqual(["bob", "carol"]);
    expect(db._claims.size).toBe(2);

    const bob = await joinOrCreateChatCallSession({
      conversationId: "conv-group",
      userId: "bob",
      displayName: "Bob",
      db,
    });
    expect(bob.created).toBe(false);
    expect(bob.notifiedUserIds).toEqual([]);
    expect(bob.session.id).toBe(created.session.id);
    expect(db._claims.size).toBe(2);
  });

  test("force end then new session may notify again", async () => {
    const db = createMemoryDb();
    const first = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    await forceEndChatCallSession({
      roomId: "conv-1",
      userId: "alice",
      db,
    });
    const second = await joinOrCreateChatCallSession({
      conversationId: "conv-1",
      userId: "alice",
      displayName: "Alice",
      db,
    });
    expect(second.created).toBe(true);
    expect(second.session.id).not.toBe(first.session.id);
    expect(second.notifiedUserIds).toEqual(["bob"]);
  });
});
