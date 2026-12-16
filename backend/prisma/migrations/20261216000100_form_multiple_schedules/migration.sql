-- Additive only: a form can now have many independent schedules. No rows are changed or removed.
-- Existing schedules keep their ids, occurrences and responses and simply become the form's first schedule.
DROP INDEX IF EXISTS "FormSchedule_teamId_formId_key";
CREATE INDEX IF NOT EXISTS "FormSchedule_teamId_formId_idx" ON "FormSchedule"("teamId", "formId");
ALTER TABLE "FormSchedule" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "FormSchedule" ADD COLUMN IF NOT EXISTS "reminderMinutes" INTEGER;
ALTER TABLE "FormSchedule" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
ALTER TABLE "FormOccurrence" ADD COLUMN IF NOT EXISTS "reminderSentAt" TIMESTAMP(3);
