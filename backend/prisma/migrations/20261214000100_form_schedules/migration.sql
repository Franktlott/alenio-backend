-- Additive only: recurring schedules and execution occurrences for forms and checklists.
CREATE TABLE IF NOT EXISTS "FormSchedule" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "recurrence" TEXT NOT NULL DEFAULT 'ON_DEMAND',
    "daysOfWeek" JSONB,
    "dayOfMonth" INTEGER,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "assignScope" TEXT NOT NULL DEFAULT 'WORKSPACE',
    "assignRole" TEXT,
    "assignUserIds" JSONB,
    "completionMode" TEXT NOT NULL DEFAULT 'SHARED',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FormSchedule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormSchedule_teamId_formId_fkey" FOREIGN KEY ("teamId", "formId") REFERENCES "WorkspaceForm"("teamId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "FormSchedule_teamId_formId_key" ON "FormSchedule"("teamId", "formId");
CREATE INDEX IF NOT EXISTS "FormSchedule_isActive_recurrence_idx" ON "FormSchedule"("isActive", "recurrence");

CREATE TABLE IF NOT EXISTS "FormScheduleWindow" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "startMinutes" INTEGER NOT NULL,
    "dueMinutes" INTEGER NOT NULL,
    "graceMinutes" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "FormScheduleWindow_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormScheduleWindow_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "FormSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "FormScheduleWindow_scheduleId_idx" ON "FormScheduleWindow"("scheduleId");

CREATE TABLE IF NOT EXISTS "FormOccurrence" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "scheduleWindowId" TEXT,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "graceEndsAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPCOMING',
    "assigneeUserId" TEXT NOT NULL DEFAULT '',
    "completedByUserId" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FormOccurrence_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormOccurrence_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "FormSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FormOccurrence_teamId_formId_fkey" FOREIGN KEY ("teamId", "formId") REFERENCES "WorkspaceForm"("teamId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "FormOccurrence_scheduleId_windowStart_assigneeUserId_key" ON "FormOccurrence"("scheduleId", "windowStart", "assigneeUserId");
CREATE INDEX IF NOT EXISTS "FormOccurrence_teamId_windowStart_idx" ON "FormOccurrence"("teamId", "windowStart");
CREATE INDEX IF NOT EXISTS "FormOccurrence_teamId_status_dueAt_idx" ON "FormOccurrence"("teamId", "status", "dueAt");
CREATE INDEX IF NOT EXISTS "FormOccurrence_teamId_formId_windowStart_idx" ON "FormOccurrence"("teamId", "formId", "windowStart");

ALTER TABLE "FormResponse" ADD COLUMN IF NOT EXISTS "occurrenceId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "FormResponse_occurrenceId_key" ON "FormResponse"("occurrenceId");
