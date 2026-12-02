import type { PrismaClient } from "@prisma/client";

/** Idempotent runtime schema for the designated workspace Chat thread. */
export async function ensureWorkspaceChatSchema(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(`
    DO $$ BEGIN
      ALTER TABLE "Conversation" ADD COLUMN "workspaceChatKey" TEXT;
    EXCEPTION WHEN duplicate_column THEN NULL;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "Conversation_workspaceChatKey_key"
      ON "Conversation"("workspaceChatKey");
  `);
}
