-- Additive only: links a checklist item left incomplete to the corrective Task created for it.
-- One follow-up per (response, item), so a retried submit can never create a second task.
-- "taskId" is a soft reference: deleting the Task never touches form history.
CREATE TABLE IF NOT EXISTS "FormFollowUp" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "responseId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FormFollowUp_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormFollowUp_teamId_responseId_fkey" FOREIGN KEY ("teamId", "responseId") REFERENCES "FormResponse"("teamId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "FormFollowUp_responseId_fieldId_key" ON "FormFollowUp"("responseId", "fieldId");
CREATE UNIQUE INDEX IF NOT EXISTS "FormFollowUp_taskId_key" ON "FormFollowUp"("taskId");
CREATE INDEX IF NOT EXISTS "FormFollowUp_teamId_formId_createdAt_idx" ON "FormFollowUp"("teamId", "formId", "createdAt")
