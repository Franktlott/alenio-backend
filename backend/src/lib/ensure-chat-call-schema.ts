import type { PrismaClient } from "@prisma/client";

/** Idempotent tables for conversation-owned video call sessions. */
export async function ensureChatCallSchema(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ChatCallSession" (
      "id" TEXT NOT NULL,
      "conversationId" TEXT NOT NULL,
      "roomId" TEXT NOT NULL,
      "roomName" TEXT NOT NULL,
      "initiatorId" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'ringing',
      "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "endedAt" TIMESTAMP(3),
      "pendingEndAt" TIMESTAMP(3),
      "durationSec" INTEGER,
      "historyMessageId" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ChatCallSession_pkey" PRIMARY KEY ("id")
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "ChatCallSession_historyMessageId_key"
      ON "ChatCallSession"("historyMessageId");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "ChatCallSession_conversationId_status_idx"
      ON "ChatCallSession"("conversationId", "status");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "ChatCallSession_roomId_status_idx"
      ON "ChatCallSession"("roomId", "status");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "ChatCallSession_pendingEndAt_idx"
      ON "ChatCallSession"("pendingEndAt");
  `);
  // One live (non-ended) call per conversation.
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "ChatCallSession_conversationId_live_key"
      ON "ChatCallSession"("conversationId")
      WHERE "status" IN ('ringing', 'active', 'pending_end');
  `);

  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ChatCallSession"
        ADD CONSTRAINT "ChatCallSession_conversationId_fkey"
        FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ChatCallSession"
        ADD CONSTRAINT "ChatCallSession_initiatorId_fkey"
        FOREIGN KEY ("initiatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ChatCallSession"
        ADD CONSTRAINT "ChatCallSession_historyMessageId_fkey"
        FOREIGN KEY ("historyMessageId") REFERENCES "DirectMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ChatCallParticipant" (
      "id" TEXT NOT NULL,
      "sessionId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "leftAt" TIMESTAMP(3),
      "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ChatCallParticipant_pkey" PRIMARY KEY ("id")
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "ChatCallParticipant_sessionId_userId_key"
      ON "ChatCallParticipant"("sessionId", "userId");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "ChatCallParticipant_userId_idx"
      ON "ChatCallParticipant"("userId");
  `);
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ChatCallParticipant"
        ADD CONSTRAINT "ChatCallParticipant_sessionId_fkey"
        FOREIGN KEY ("sessionId") REFERENCES "ChatCallSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ChatCallParticipant"
        ADD CONSTRAINT "ChatCallParticipant_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ChatCallNotifyClaim" (
      "id" TEXT NOT NULL,
      "sessionId" TEXT NOT NULL,
      "recipientId" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ChatCallNotifyClaim_pkey" PRIMARY KEY ("id")
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "ChatCallNotifyClaim_sessionId_recipientId_key"
      ON "ChatCallNotifyClaim"("sessionId", "recipientId");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "ChatCallNotifyClaim_recipientId_idx"
      ON "ChatCallNotifyClaim"("recipientId");
  `);
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ChatCallNotifyClaim"
        ADD CONSTRAINT "ChatCallNotifyClaim_sessionId_fkey"
        FOREIGN KEY ("sessionId") REFERENCES "ChatCallSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ChatCallNotifyClaim"
        ADD CONSTRAINT "ChatCallNotifyClaim_recipientId_fkey"
        FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
}
