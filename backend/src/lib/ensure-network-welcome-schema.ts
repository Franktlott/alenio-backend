import type { PrismaClient } from "@prisma/client";
import { ensureNetworkWelcomeConfig } from "./network-welcome";

export async function ensureNetworkWelcomeSchema(
  prisma: PrismaClient,
): Promise<void> {
  console.log("[startup] ensuring NetworkWelcome schema");
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public."NetworkWelcomeConfig" (
      "id" TEXT NOT NULL,
      "enabled" BOOLEAN NOT NULL DEFAULT false,
      "status" TEXT NOT NULL DEFAULT 'draft',
      "headline" TEXT NOT NULL DEFAULT 'Welcome to Alenio!',
      "body" TEXT NOT NULL DEFAULT '',
      "mediaUrl" TEXT,
      "mediaKind" TEXT,
      "mediaAlt" TEXT,
      "actions" JSONB NOT NULL DEFAULT '[]',
      "displayBehavior" TEXT NOT NULL DEFAULT 'natural',
      "visibilityDuration" TEXT NOT NULL DEFAULT '7d',
      "dismissible" BOOLEAN NOT NULL DEFAULT true,
      "draftPayload" JSONB,
      "publishedAt" TIMESTAMP(3),
      "publishedRevision" INTEGER NOT NULL DEFAULT 0,
      "impressionCount" INTEGER NOT NULL DEFAULT 0,
      "uniqueImpressionCount" INTEGER NOT NULL DEFAULT 0,
      "actionClickCount" INTEGER NOT NULL DEFAULT 0,
      "dismissCount" INTEGER NOT NULL DEFAULT 0,
      "updatedById" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "NetworkWelcomeConfig_pkey" PRIMARY KEY ("id")
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public."NetworkWelcomeUserState" (
      "userId" TEXT NOT NULL,
      "placementAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "dismissedAt" TIMESTAMP(3),
      "impressedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "NetworkWelcomeUserState_pkey" PRIMARY KEY ("userId")
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public."NetworkWelcomeEvent" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "type" TEXT NOT NULL,
      "actionId" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "NetworkWelcomeEvent_pkey" PRIMARY KEY ("id")
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "NetworkWelcomeEvent_type_createdAt_idx"
    ON public."NetworkWelcomeEvent"("type", "createdAt");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "NetworkWelcomeEvent_userId_type_idx"
    ON public."NetworkWelcomeEvent"("userId", "type");
  `);

  try {
    await ensureNetworkWelcomeConfig(prisma);
  } catch (error) {
    console.warn(
      "[startup] NetworkWelcomeConfig seed deferred until Prisma client refresh:",
      error instanceof Error ? error.message : error,
    );
  }

  console.log("[startup] NetworkWelcome schema ready");
}
