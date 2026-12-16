/**
 * Full wipe of the Alenio **Dev** database + Firebase media for a fresh start.
 *
 * Safety:
 *   - Requires `--confirm-dev` and `--confirm-wipe-all`
 *   - Refuses unless DATABASE_URL host is the known Dev Neon host
 *   - Refuses if DATABASE_URL matches PROD_DATABASE_URL or the known Prod host
 *
 * Usage:
 *   DATABASE_URL=… PROD_DATABASE_URL=… bun run scripts/wipe-dev-data.ts --confirm-dev --confirm-wipe-all
 */
import { PrismaClient } from "@prisma/client";
import {
  deleteAllUserStorageObjects,
  isFirebaseStorageConfigured,
} from "../src/lib/firebase-storage";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";

const DEV_DB_HOST = "ep-hidden-hall-anujbvc0-pooler.c-6.us-east-1.aws.neon.tech";
const PROD_DB_HOST = "ep-morning-thunder-and5hyqm-pooler.c-6.us-east-1.aws.neon.tech";

const STORAGE_PREFIXES = [
  "users/",
  "teams/",
  "check-in-audio/",
  "content/",
] as const;

function parseHost(databaseUrl: string): string {
  const normalized = databaseUrl.replace(/^postgres(ql)?:/i, "http:");
  return new URL(normalized).host;
}

function assertSafeWipeTarget(env: NodeJS.ProcessEnv): { host: string; database: string } {
  const confirmDev = process.argv.includes("--confirm-dev");
  const confirmWipe = process.argv.includes("--confirm-wipe-all");
  if (!confirmDev || !confirmWipe) {
    throw new Error(
      "Refusing wipe: pass both --confirm-dev and --confirm-wipe-all",
    );
  }

  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is missing");

  const host = parseHost(databaseUrl);
  const database = new URL(databaseUrl.replace(/^postgres(ql)?:/i, "http:")).pathname.replace(
    /^\//,
    "",
  );

  if (host !== DEV_DB_HOST) {
    throw new Error(
      `Refusing wipe: DATABASE_URL host "${host}" is not the Dev Neon host`,
    );
  }
  if (host === PROD_DB_HOST) {
    throw new Error("Refusing wipe: DATABASE_URL host is Prod");
  }

  const prodUrl = env.PROD_DATABASE_URL?.trim();
  if (prodUrl) {
    try {
      if (parseHost(prodUrl) === host) {
        throw new Error("Refusing wipe: DATABASE_URL host matches PROD_DATABASE_URL");
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Refusing")) throw err;
    }
  }

  return { host, database: database.split("?")[0] || database };
}

async function countRows(prisma: PrismaClient): Promise<Record<string, number>> {
  const [users, teams, conversations, connections, tasks] = await Promise.all([
    prisma.user.count(),
    prisma.team.count(),
    prisma.conversation.count(),
    prisma.connection.count(),
    prisma.task.count(),
  ]);
  return { users, teams, conversations, connections, tasks };
}

function bucketAliases(storageBucket: string): string[] {
  const primary = storageBucket.trim();
  const aliases = [primary];
  if (primary.endsWith(".firebasestorage.app")) {
    aliases.push(primary.replace(/\.firebasestorage\.app$/i, ".appspot.com"));
  } else if (primary.endsWith(".appspot.com")) {
    aliases.push(primary.replace(/\.appspot\.com$/i, ".firebasestorage.app"));
  }
  return [...new Set(aliases)];
}

/** Best-effort media wipe — never blocks the database truncate. */
async function deleteStoragePrefixes(): Promise<number> {
  if (!isFirebaseStorageConfigured()) {
    console.log("[wipe] Firebase Storage not configured — skipping media delete");
    return 0;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY;
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET?.trim();
  if (!projectId || !clientEmail || !privateKeyRaw || !storageBucket) return 0;

  let privateKey = privateKeyRaw.trim();
  if (
    (privateKey.startsWith('"') && privateKey.endsWith('"')) ||
    (privateKey.startsWith("'") && privateKey.endsWith("'"))
  ) {
    privateKey = privateKey.slice(1, -1);
  }
  privateKey = privateKey.replace(/\\n/g, "\n");

  try {
    if (getApps().length === 0) {
      initializeApp({
        credential: cert({ projectId, clientEmail, privateKey }),
        storageBucket,
      });
    }
  } catch (err) {
    console.warn(
      "[wipe] Firebase init failed — continuing with DB wipe:",
      err instanceof Error ? err.message : err,
    );
    return 0;
  }

  let deleted = 0;
  for (const bucketName of bucketAliases(storageBucket)) {
    try {
      const bucket = getStorage().bucket(bucketName);
      for (const prefix of STORAGE_PREFIXES) {
        const [files] = await bucket.getFiles({ prefix });
        console.log(
          `[wipe] storage ${bucketName} ${prefix}: ${files.length} object(s)`,
        );
        for (const file of files) {
          try {
            await file.delete({ ignoreNotFound: true });
            deleted += 1;
          } catch {
            /* continue */
          }
        }
      }
      return deleted;
    } catch (err) {
      console.warn(
        `[wipe] storage bucket ${bucketName} failed:`,
        err instanceof Error ? err.message : err,
      );
    }
  }
  return deleted;
}

async function truncateAllAppTables(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.$queryRawUnsafe<Array<{ schemaname: string; tablename: string }>>(
    `
    SELECT schemaname, tablename
    FROM pg_tables
    WHERE schemaname IN ('public', 'neon_auth')
      AND tablename NOT IN ('_prisma_migrations')
    ORDER BY schemaname, tablename
    `,
  );

  if (rows.length === 0) {
    throw new Error("No tables found to truncate — aborting");
  }

  const qualified = rows.map(
    (row) => `"${row.schemaname}"."${row.tablename}"`,
  );
  // One CASCADE truncate keeps FK order simple on a full wipe.
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${qualified.join(", ")} RESTART IDENTITY CASCADE`,
  );
  return qualified;
}

async function main(): Promise<void> {
  const target = assertSafeWipeTarget(process.env);
  console.log(`[wipe] target host=${target.host} database=${target.database}`);

  const prisma = new PrismaClient();
  try {
    const before = await countRows(prisma);
    console.log("[wipe] before:", before);

    try {
      const userIds = (
        await prisma.user.findMany({ select: { id: true } })
      ).map((row) => row.id);
      console.log(
        `[wipe] deleting per-user storage for ${userIds.length} user(s)…`,
      );
      for (const userId of userIds) {
        await deleteAllUserStorageObjects(userId);
      }
      const storageDeleted = await deleteStoragePrefixes();
      console.log(`[wipe] storage objects deleted: ${storageDeleted}`);
    } catch (err) {
      console.warn(
        "[wipe] storage cleanup failed — continuing with DB wipe:",
        err instanceof Error ? err.message : err,
      );
    }

    const truncated = await truncateAllAppTables(prisma);
    console.log(`[wipe] truncated ${truncated.length} table(s)`);

    const after = await countRows(prisma);
    console.log("[wipe] after:", after);
    console.log("[wipe] done — Dev is empty. Sign up again to start fresh.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[wipe] failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
