import type { PrismaClient } from "@prisma/client";

/** Additive JSON list for task photos / PDF (keeps legacy attachmentUrl). */
export async function ensureTaskAttachmentsSchema(
  prisma: PrismaClient,
): Promise<void> {
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "Task"
      ADD COLUMN IF NOT EXISTS "attachments" JSONB;
  `);
}
