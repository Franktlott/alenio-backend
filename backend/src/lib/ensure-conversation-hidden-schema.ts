import type { PrismaClient } from "@prisma/client";

/** Idempotent: per-user hide + history cutoff for delete-for-me on DMs. */
export async function ensureConversationHiddenSchema(
  prisma: PrismaClient,
): Promise<void> {
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ConversationParticipant" ADD COLUMN "hiddenAt" TIMESTAMP(3);
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "ConversationParticipant" ADD COLUMN "clearedAt" TIMESTAMP(3);
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$;
  `);
}
