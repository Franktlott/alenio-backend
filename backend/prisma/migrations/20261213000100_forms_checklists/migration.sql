-- Additive only: checklist template type, archiving and autosaved progress.
ALTER TABLE "WorkspaceForm" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'FORM';
ALTER TABLE "WorkspaceForm" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3);
ALTER TABLE "FormVersion" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'FORM';
CREATE INDEX IF NOT EXISTS "WorkspaceForm_teamId_kind_idx" ON "WorkspaceForm"("teamId", "kind");

CREATE TABLE IF NOT EXISTS "FormProgress" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT '',
    "answers" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FormProgress_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormProgress_teamId_formId_versionId_fkey" FOREIGN KEY ("teamId", "formId", "versionId") REFERENCES "FormVersion"("teamId", "formId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "FormProgress_teamId_formId_userId_scope_key" ON "FormProgress"("teamId", "formId", "userId", "scope");
CREATE INDEX IF NOT EXISTS "FormProgress_teamId_userId_idx" ON "FormProgress"("teamId", "userId");
