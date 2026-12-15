CREATE TABLE IF NOT EXISTS "FormSettings" (
    "teamId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "FormSettings_pkey" PRIMARY KEY ("teamId"),
    CONSTRAINT "FormSettings_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "WorkspaceForm" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "definition" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkspaceForm_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WorkspaceForm_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "WorkspaceForm_teamId_id_key" ON "WorkspaceForm"("teamId", "id");
CREATE INDEX IF NOT EXISTS "WorkspaceForm_teamId_updatedAt_idx" ON "WorkspaceForm"("teamId", "updatedAt");

CREATE TABLE IF NOT EXISTS "FormVersion" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FormVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormVersion_teamId_formId_fkey" FOREIGN KEY ("teamId", "formId") REFERENCES "WorkspaceForm"("teamId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "FormVersion_teamId_formId_id_key" ON "FormVersion"("teamId", "formId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "FormVersion_teamId_formId_version_key" ON "FormVersion"("teamId", "formId", "version");

CREATE TABLE IF NOT EXISTS "FormResponse" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "submitterId" TEXT NOT NULL,
    "submittedByName" TEXT,
    "clientId" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FormResponse_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormResponse_teamId_formId_versionId_fkey" FOREIGN KEY ("teamId", "formId", "versionId") REFERENCES "FormVersion"("teamId", "formId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "FormResponse_teamId_id_key" ON "FormResponse"("teamId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "FormResponse_teamId_formId_submitterId_clientId_key" ON "FormResponse"("teamId", "formId", "submitterId", "clientId");
CREATE INDEX IF NOT EXISTS "FormResponse_teamId_formId_submittedAt_idx" ON "FormResponse"("teamId", "formId", "submittedAt");
CREATE INDEX IF NOT EXISTS "FormResponse_teamId_formId_versionId_idx" ON "FormResponse"("teamId", "formId", "versionId");

CREATE TABLE IF NOT EXISTS "FormAsset" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    CONSTRAINT "FormAsset_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormAsset_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "FormAsset_teamId_id_key" ON "FormAsset"("teamId", "id");

CREATE TABLE IF NOT EXISTS "FormResponseAsset" (
    "teamId" TEXT NOT NULL,
    "responseId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    CONSTRAINT "FormResponseAsset_pkey" PRIMARY KEY ("responseId", "fieldId"),
    CONSTRAINT "FormResponseAsset_teamId_responseId_fkey" FOREIGN KEY ("teamId", "responseId") REFERENCES "FormResponse"("teamId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FormResponseAsset_teamId_assetId_fkey" FOREIGN KEY ("teamId", "assetId") REFERENCES "FormAsset"("teamId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "FormResponseAsset_teamId_assetId_idx" ON "FormResponseAsset"("teamId", "assetId");
