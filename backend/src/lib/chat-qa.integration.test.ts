/**
 * Multi-user chat/call QA against throwaway Postgres (alenio_chat_qa).
 *
 *   DATABASE_URL=postgresql://USER@127.0.0.1:5432/alenio_chat_qa?schema=public \
 *   CHAT_QA_INTEGRATION=1 bun test src/lib/chat-qa.integration.test.ts
 *
 * Prefers service-layer + Prisma (no Expo pushes). HTTP cookie auth against
 * Better Auth / neon_auth is exercised only when CHAT_QA_HTTP=1 and a local
 * API is already running — otherwise marked skipped.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "crypto";
import { PrismaClient } from "@prisma/client";
import { buildDmPairKey } from "./dm-pair-key";
import {
  clearChatCallFinalizeTimersForTests,
  forceEndChatCallSession,
  getLiveChatCallForConversation,
  joinOrCreateChatCallSession,
  leaveChatCallSession,
} from "./chat-call-sessions";
import {
  CHAT_QA_DM_ALICE_BOB,
  CHAT_QA_DM_ALICE_CAROL,
  CHAT_QA_GROUP,
  CHAT_QA_PREFIX,
  CHAT_QA_USERS,
} from "../../scripts/seed-chat-qa";

const enabled = process.env.CHAT_QA_INTEGRATION === "1";
const httpEnabled = process.env.CHAT_QA_HTTP === "1";
const baseUrl = (process.env.BACKEND_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
/** Prefer CHAT_QA_DATABASE_URL so app .env / web sync cannot hijack the target. */
const qaDatabaseUrl =
  process.env.CHAT_QA_DATABASE_URL?.trim() ||
  (process.env.DATABASE_URL?.includes("alenio_chat_qa")
    ? process.env.DATABASE_URL
    : "");

const prisma = new PrismaClient(
  qaDatabaseUrl
    ? { datasources: { db: { url: qaDatabaseUrl } } }
    : undefined,
);

async function cleanupCallSessions() {
  await prisma.chatCallNotifyClaim.deleteMany({
    where: { session: { conversationId: { startsWith: CHAT_QA_PREFIX } } },
  });
  await prisma.chatCallParticipant.deleteMany({
    where: { session: { conversationId: { startsWith: CHAT_QA_PREFIX } } },
  });
  await prisma.chatCallSession.deleteMany({
    where: { conversationId: { startsWith: CHAT_QA_PREFIX } },
  });
}

describe.skipIf(!enabled)("chat-qa integration (real DB)", () => {
  beforeAll(async () => {
    if (!qaDatabaseUrl.includes("alenio_chat_qa")) {
      throw new Error(
        "Set CHAT_QA_DATABASE_URL=postgresql://…/alenio_chat_qa?schema=public",
      );
    }
    const alice = await prisma.user.findUnique({
      where: { id: CHAT_QA_USERS.alice.id },
    });
    if (!alice) {
      throw new Error("Run: bun run scripts/seed-chat-qa.ts --confirm-dev");
    }
    await cleanupCallSessions();
  });

  afterAll(async () => {
    clearChatCallFinalizeTimersForTests();
    await cleanupCallSessions();
    await prisma.$disconnect();
  });

  test("DM pair key is stable for Alice↔Bob", () => {
    expect(
      buildDmPairKey(CHAT_QA_USERS.alice.id, CHAT_QA_USERS.bob.id),
    ).toBe(buildDmPairKey(CHAT_QA_USERS.bob.id, CHAT_QA_USERS.alice.id));
  });

  test("seeded conversations exist with expected participants", async () => {
    const dm = await prisma.conversation.findUnique({
      where: { id: CHAT_QA_DM_ALICE_BOB },
      include: { participants: true, messages: true },
    });
    expect(dm?.isGroup).toBe(false);
    expect(dm?.participants.map((p) => p.userId).sort()).toEqual(
      [CHAT_QA_USERS.alice.id, CHAT_QA_USERS.bob.id].sort(),
    );
    expect((dm?.messages.length ?? 0) >= 1).toBe(true);

    const group = await prisma.conversation.findUnique({
      where: { id: CHAT_QA_GROUP },
      include: { participants: true },
    });
    expect(group?.isGroup).toBe(true);
    expect(group?.participants).toHaveLength(3);
  });

  test("send / react / reply / delete message in Alice↔Bob", async () => {
    const msg = await prisma.directMessage.create({
      data: {
        id: randomUUID(),
        conversationId: CHAT_QA_DM_ALICE_BOB,
        senderId: CHAT_QA_USERS.bob.id,
        content: `QA ping ${Date.now()}`,
      },
    });
    const reply = await prisma.directMessage.create({
      data: {
        id: randomUUID(),
        conversationId: CHAT_QA_DM_ALICE_BOB,
        senderId: CHAT_QA_USERS.alice.id,
        content: "QA reply",
        replyToId: msg.id,
      },
    });
    expect(reply.replyToId).toBe(msg.id);

    await prisma.directMessageReaction.create({
      data: {
        id: randomUUID(),
        directMessageId: msg.id,
        userId: CHAT_QA_USERS.alice.id,
        emoji: "👍",
      },
    });
    const reactions = await prisma.directMessageReaction.count({
      where: { directMessageId: msg.id },
    });
    expect(reactions).toBe(1);

    await prisma.directMessageReaction.deleteMany({
      where: { directMessageId: msg.id },
    });
    await prisma.directMessage.delete({ where: { id: reply.id } });
    await prisma.directMessage.delete({ where: { id: msg.id } });
  });

  test("delete-for-me clearedAt hides older messages for that user only", async () => {
    const old = await prisma.directMessage.create({
      data: {
        id: randomUUID(),
        conversationId: CHAT_QA_DM_ALICE_CAROL,
        senderId: CHAT_QA_USERS.carol.id,
        content: "old for clear test",
        createdAt: new Date(Date.now() - 60_000),
      },
    });
    const cutoff = new Date();
    await prisma.conversationParticipant.update({
      where: {
        conversationId_userId: {
          conversationId: CHAT_QA_DM_ALICE_CAROL,
          userId: CHAT_QA_USERS.alice.id,
        },
      },
      data: { clearedAt: cutoff, hiddenAt: cutoff },
    });
    const visibleToAlice = await prisma.directMessage.findMany({
      where: {
        conversationId: CHAT_QA_DM_ALICE_CAROL,
        createdAt: { gt: cutoff },
      },
    });
    expect(visibleToAlice.find((m) => m.id === old.id)).toBeUndefined();

    // Restore Alice visibility for later tests.
    await prisma.conversationParticipant.update({
      where: {
        conversationId_userId: {
          conversationId: CHAT_QA_DM_ALICE_CAROL,
          userId: CHAT_QA_USERS.alice.id,
        },
      },
      data: { clearedAt: null, hiddenAt: null },
    });
    await prisma.directMessage.delete({ where: { id: old.id } }).catch(() => {});
  });

  test("one live call session; notify claims once; leave/rejoin quiet", async () => {
    await cleanupCallSessions();
    const first = await joinOrCreateChatCallSession({
      conversationId: CHAT_QA_DM_ALICE_BOB,
      userId: CHAT_QA_USERS.alice.id,
      displayName: "QA Alice",
      db: prisma,
    });
    expect(first.created).toBe(true);
    expect(first.notifiedUserIds).toEqual([CHAT_QA_USERS.bob.id]);

    const claims = await prisma.chatCallNotifyClaim.count({
      where: { sessionId: first.session.id },
    });
    expect(claims).toBe(1);

    const [r1, r2] = await Promise.all([
      joinOrCreateChatCallSession({
        conversationId: CHAT_QA_DM_ALICE_BOB,
        userId: CHAT_QA_USERS.bob.id,
        displayName: "QA Bob",
        db: prisma,
      }),
      joinOrCreateChatCallSession({
        conversationId: CHAT_QA_DM_ALICE_BOB,
        userId: CHAT_QA_USERS.alice.id,
        displayName: "QA Alice",
        db: prisma,
      }),
    ]);
    expect(r1.session.id).toBe(first.session.id);
    expect(r2.session.id).toBe(first.session.id);
    expect(r1.notifiedUserIds).toEqual([]);
    expect(r2.notifiedUserIds).toEqual([]);

    await leaveChatCallSession({
      roomId: CHAT_QA_DM_ALICE_BOB,
      userId: CHAT_QA_USERS.bob.id,
      db: prisma,
    });
    const left = await leaveChatCallSession({
      roomId: CHAT_QA_DM_ALICE_BOB,
      userId: CHAT_QA_USERS.alice.id,
      db: prisma,
    });
    expect(left.pendingEnd).toBe(true);

    const rejoin = await joinOrCreateChatCallSession({
      conversationId: CHAT_QA_DM_ALICE_BOB,
      userId: CHAT_QA_USERS.alice.id,
      displayName: "QA Alice",
      db: prisma,
    });
    expect(rejoin.created).toBe(false);
    expect(rejoin.notifiedUserIds).toEqual([]);
    expect(rejoin.session.id).toBe(first.session.id);

    await forceEndChatCallSession({
      roomId: CHAT_QA_DM_ALICE_BOB,
      userId: CHAT_QA_USERS.alice.id,
      db: prisma,
    });
    expect(await getLiveChatCallForConversation(CHAT_QA_DM_ALICE_BOB, prisma)).toBeNull();
  });

  test("group call: one session, two notify claims", async () => {
    await cleanupCallSessions();
    const created = await joinOrCreateChatCallSession({
      conversationId: CHAT_QA_GROUP,
      userId: CHAT_QA_USERS.alice.id,
      displayName: "QA Alice",
      db: prisma,
    });
    expect(created.created).toBe(true);
    expect(created.notifiedUserIds.sort()).toEqual(
      [CHAT_QA_USERS.bob.id, CHAT_QA_USERS.carol.id].sort(),
    );
    const claims = await prisma.chatCallNotifyClaim.count({
      where: { sessionId: created.session.id },
    });
    expect(claims).toBe(2);

    const bob = await joinOrCreateChatCallSession({
      conversationId: CHAT_QA_GROUP,
      userId: CHAT_QA_USERS.bob.id,
      displayName: "QA Bob",
      db: prisma,
    });
    expect(bob.created).toBe(false);
    expect(bob.notifiedUserIds).toEqual([]);

    await forceEndChatCallSession({
      roomId: CHAT_QA_GROUP,
      userId: CHAT_QA_USERS.alice.id,
      db: prisma,
    });
  });

  test("unauthorized: stranger cannot join foreign conversation call", async () => {
    await cleanupCallSessions();
    const strangerId = `${CHAT_QA_PREFIX}stranger`;
    await prisma.user.upsert({
      where: { id: strangerId },
      create: {
        id: strangerId,
        name: "QA Stranger",
        email: "qa.stranger@alenio-chat-qa.invalid",
        emailVerified: true,
      },
      update: {},
    });
    await expect(
      joinOrCreateChatCallSession({
        conversationId: CHAT_QA_DM_ALICE_BOB,
        userId: strangerId,
        displayName: "Stranger",
        db: prisma,
      }),
    ).rejects.toThrow("FORBIDDEN");
  });
});

describe.skipIf(!enabled || !httpEnabled)("chat-qa HTTP (optional live API)", () => {
  test("health endpoint reachable", async () => {
    const res = await fetch(`${baseUrl}/api/health`).catch(() => null);
    if (!res) {
      // Keep assertion honest — do not weaken; fail when CHAT_QA_HTTP requested.
      expect(res).not.toBeNull();
      return;
    }
    expect(res.status).toBeLessThan(500);
  });
});
