/**
 * Isolated Chat QA fixtures (Alice / Bob / Carol).
 *
 *   DATABASE_URL=postgresql://USER@127.0.0.1:5432/alenio_chat_qa \
 *   bun run scripts/seed-chat-qa.ts --confirm-dev
 *
 * Refuses prod-looking env. Safe to re-run (upserts by fixed ids).
 */
import { randomUUID } from "crypto";
import { PrismaClient } from "@prisma/client";
import { buildDmPairKey } from "../src/lib/dm-pair-key";

export const CHAT_QA_PREFIX = "chat-qa-";

export const CHAT_QA_USERS = {
  alice: {
    id: `${CHAT_QA_PREFIX}alice`,
    name: "QA Alice",
    email: "qa.alice@alenio-chat-qa.invalid",
    username: "qa_alice",
  },
  bob: {
    id: `${CHAT_QA_PREFIX}bob`,
    name: "QA Bob",
    email: "qa.bob@alenio-chat-qa.invalid",
    username: "qa_bob",
  },
  carol: {
    id: `${CHAT_QA_PREFIX}carol`,
    name: "QA Carol",
    email: "qa.carol@alenio-chat-qa.invalid",
    username: "qa_carol",
  },
} as const;

export const CHAT_QA_DM_ALICE_BOB = `${CHAT_QA_PREFIX}dm-alice-bob`;
export const CHAT_QA_DM_ALICE_CAROL = `${CHAT_QA_PREFIX}dm-alice-carol`;
export const CHAT_QA_GROUP = `${CHAT_QA_PREFIX}group-trio`;

function assertSafe(env: NodeJS.ProcessEnv, confirm: boolean) {
  if (!confirm) {
    throw new Error("Pass --confirm-dev to write Chat QA fixtures.");
  }
  if ((env.NODE_ENV ?? "").toLowerCase() === "production") {
    throw new Error("Refusing Chat QA seed in production NODE_ENV.");
  }
  const url = env.DATABASE_URL ?? "";
  if (!url.includes("alenio_chat_qa") && !url.includes("127.0.0.1") && !url.includes("localhost")) {
    throw new Error(
      "DATABASE_URL must target local throwaway DB (alenio_chat_qa / localhost).",
    );
  }
  if (env.PROD_DATABASE_URL && url === env.PROD_DATABASE_URL) {
    throw new Error("Refusing to seed when DATABASE_URL equals PROD_DATABASE_URL.");
  }
}

async function upsertUser(
  prisma: PrismaClient,
  u: { id: string; name: string; email: string; username: string },
) {
  await prisma.user.upsert({
    where: { id: u.id },
    create: {
      id: u.id,
      name: u.name,
      email: u.email,
      username: u.username,
      emailVerified: true,
      messagePrivacy: "everyone",
    },
    update: {
      name: u.name,
      email: u.email,
      username: u.username,
      emailVerified: true,
      messagePrivacy: "everyone",
    },
  });
}

async function ensureDm(
  prisma: PrismaClient,
  id: string,
  a: string,
  b: string,
) {
  const dmPairKey = buildDmPairKey(a, b);
  const existing = await prisma.conversation.findUnique({ where: { id } });
  if (existing) return existing;
  return prisma.conversation.create({
    data: {
      id,
      isGroup: false,
      dmPairKey,
      participants: {
        create: [
          { id: randomUUID(), userId: a, role: "member" },
          { id: randomUUID(), userId: b, role: "member" },
        ],
      },
    },
  });
}

async function ensureGroup(prisma: PrismaClient) {
  const existing = await prisma.conversation.findUnique({
    where: { id: CHAT_QA_GROUP },
  });
  if (existing) return existing;
  return prisma.conversation.create({
    data: {
      id: CHAT_QA_GROUP,
      name: "QA Trio",
      isGroup: true,
      participants: {
        create: [
          { id: randomUUID(), userId: CHAT_QA_USERS.alice.id, role: "owner" },
          { id: randomUUID(), userId: CHAT_QA_USERS.bob.id, role: "member" },
          { id: randomUUID(), userId: CHAT_QA_USERS.carol.id, role: "member" },
        ],
      },
    },
  });
}

async function main() {
  const confirm = process.argv.includes("--confirm-dev");
  assertSafe(process.env, confirm);

  const url = process.env.DATABASE_URL!;
  console.log(`[chat-qa] seeding DATABASE_URL host…`);
  const prisma = new PrismaClient();
  try {
    await upsertUser(prisma, CHAT_QA_USERS.alice);
    await upsertUser(prisma, CHAT_QA_USERS.bob);
    await upsertUser(prisma, CHAT_QA_USERS.carol);

    await ensureDm(
      prisma,
      CHAT_QA_DM_ALICE_BOB,
      CHAT_QA_USERS.alice.id,
      CHAT_QA_USERS.bob.id,
    );
    await ensureDm(
      prisma,
      CHAT_QA_DM_ALICE_CAROL,
      CHAT_QA_USERS.alice.id,
      CHAT_QA_USERS.carol.id,
    );
    await ensureGroup(prisma);

    // Seed one message in Alice↔Bob so list/unread paths have data.
    const prior = await prisma.directMessage.count({
      where: { conversationId: CHAT_QA_DM_ALICE_BOB },
    });
    if (prior === 0) {
      await prisma.directMessage.create({
        data: {
          id: `${CHAT_QA_PREFIX}msg-hello`,
          conversationId: CHAT_QA_DM_ALICE_BOB,
          senderId: CHAT_QA_USERS.alice.id,
          content: "Hello from Chat QA seed",
        },
      });
      await prisma.conversation.update({
        where: { id: CHAT_QA_DM_ALICE_BOB },
        data: { updatedAt: new Date() },
      });
    }

    console.log("[chat-qa] users:", Object.values(CHAT_QA_USERS).map((u) => u.email).join(", "));
    console.log("[chat-qa] dm alice-bob:", CHAT_QA_DM_ALICE_BOB);
    console.log("[chat-qa] dm alice-carol:", CHAT_QA_DM_ALICE_CAROL);
    console.log("[chat-qa] group:", CHAT_QA_GROUP);
    console.log("[chat-qa] seed complete");
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
