import type { PrismaClient } from "@prisma/client";
import { purgeOrphanCheckInFollowUpTasks } from "./check-in-follow-up-tasks";

/**
 * Creates 1:1 tables if missing (idempotent). Works without prisma CLI at runtime.
 * Fixes 500s when Railway preDeploy db push did not run or failed.
 */
export async function ensureOneOnOneSchema(prisma: PrismaClient): Promise<void> {
  try {
    // App models live in public. The database search path may put neon_auth first,
    // so runtime repairs must be schema-qualified to avoid altering auth mirrors.
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "public"."OneOnOneTemplate" (
        "id" TEXT NOT NULL,
        "teamId" TEXT NOT NULL,
        "title" TEXT NOT NULL,
        "description" TEXT,
        "fields" TEXT NOT NULL,
        "createdById" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "OneOnOneTemplate_pkey" PRIMARY KEY ("id")
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "OneOnOneTemplate_teamId_idx" ON "public"."OneOnOneTemplate"("teamId");
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneTemplate"
          ADD CONSTRAINT "OneOnOneTemplate_teamId_fkey"
          FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneTemplate"
          ADD CONSTRAINT "OneOnOneTemplate_createdById_fkey"
          FOREIGN KEY ("createdById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "public"."OneOnOneMeeting" (
        "id" TEXT NOT NULL,
        "teamId" TEXT NOT NULL,
        "memberUserId" TEXT NOT NULL,
        "sourceVideoRoomId" TEXT,
        "calendarEventId" TEXT,
        "templateId" TEXT,
        "templateTitle" TEXT NOT NULL,
        "templateFields" TEXT NOT NULL,
        "responses" TEXT NOT NULL,
        "createdById" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "OneOnOneMeeting_pkey" PRIMARY KEY ("id")
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "OneOnOneMeeting_teamId_memberUserId_idx"
        ON "public"."OneOnOneMeeting"("teamId", "memberUserId");
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneMeeting"
          ADD CONSTRAINT "OneOnOneMeeting_teamId_fkey"
          FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneMeeting"
          ADD CONSTRAINT "OneOnOneMeeting_templateId_fkey"
          FOREIGN KEY ("templateId") REFERENCES "public"."OneOnOneTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneMeeting"
          ADD CONSTRAINT "OneOnOneMeeting_createdById_fkey"
          FOREIGN KEY ("createdById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneTemplate" ADD COLUMN "libraryKey" TEXT;
      EXCEPTION WHEN duplicate_column THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneTemplate" ADD COLUMN "leaderPrep" TEXT;
      EXCEPTION WHEN duplicate_column THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneMeeting" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'published';
      EXCEPTION WHEN duplicate_column THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneMeeting" ADD COLUMN "publishedAt" TIMESTAMP(3);
      EXCEPTION WHEN duplicate_column THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneMeeting" ADD COLUMN "sourceVideoRoomId" TEXT;
      EXCEPTION WHEN duplicate_column THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneMeeting" ADD COLUMN "calendarEventId" TEXT;
      EXCEPTION WHEN duplicate_column THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "OneOnOneMeeting_sourceVideoRoomId_idx"
        ON "public"."OneOnOneMeeting"("sourceVideoRoomId");
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "OneOnOneMeeting_calendarEventId_idx"
        ON "public"."OneOnOneMeeting"("calendarEventId");
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "public"."OneOnOneMeeting"
          ADD CONSTRAINT "OneOnOneMeeting_calendarEventId_fkey"
          FOREIGN KEY ("calendarEventId") REFERENCES "public"."CalendarEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await prisma.$executeRawUnsafe(`
      UPDATE "public"."OneOnOneMeeting"
      SET "publishedAt" = "createdAt"
      WHERE "status" = 'published' AND "publishedAt" IS NULL;
    `);

    await prisma.$executeRawUnsafe(`
      ALTER TABLE "public"."Task" ADD COLUMN IF NOT EXISTS "oneOnOneMeetingId" TEXT;
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "Task_oneOnOneMeetingId_idx" ON "public"."Task"("oneOnOneMeetingId");
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_catalog.pg_constraint
          WHERE conname = 'Task_oneOnOneMeetingId_fkey'
            AND conrelid = 'public."Task"'::regclass
            AND confrelid = 'public."OneOnOneMeeting"'::regclass
            AND confdeltype = 'c' AND confupdtype = 'c' AND convalidated
        ) THEN
          ALTER TABLE "public"."Task" DROP CONSTRAINT IF EXISTS "Task_oneOnOneMeetingId_fkey";
          ALTER TABLE "public"."Task"
            ADD CONSTRAINT "Task_oneOnOneMeetingId_fkey"
            FOREIGN KEY ("oneOnOneMeetingId") REFERENCES "public"."OneOnOneMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
        END IF;
      END $$;
    `);

    try {
      await purgeOrphanCheckInFollowUpTasks(prisma);
    } catch (err) {
      console.error("[startup] purge orphan check-in follow-ups failed:", err);
    }

    console.log("[startup] 1:1 database tables ensured");
  } catch (err) {
    console.error("[startup] ensureOneOnOneSchema failed:", err);
  }
}
