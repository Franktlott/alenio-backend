import type { PrismaClient } from "@prisma/client";

export const formsDatabaseSchema = (databaseUrl: string) => new URL(databaseUrl).searchParams.get("schema") || "public";

/** Railway uses additive predeploy patches rather than `prisma migrate deploy`. */
export async function ensureFormsSchema(prisma: PrismaClient, schema: string) {
  const files = [
    "20261212000100_workspace_forms",
    "20261213000100_forms_checklists",
    "20261214000100_form_schedules",
    "20261215000100_form_follow_ups",
    "20261216000100_form_multiple_schedules",
    "20261217000100_task_required_form",
  ];
  const sql = (await Promise.all(files.map((name) => Bun.file(new URL(
    `../../../prisma/migrations/${name}/migration.sql`,
    import.meta.url,
  )).text()))).join(";\n");

  await prisma.$transaction(async (tx) => {
    // A pooled connection may have a different search path from Prisma's model
    // queries. Pin DDL to the same schema as the application for this transaction.
    await tx.$executeRaw`SELECT set_config('search_path', quote_ident(${schema}), true)`;
    // Serialize deploy/startup patch runs across instances. The static migration
    // contains only CREATE statements, with no semicolons inside the statements.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(619432778036236832::bigint)`;
    for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) {
      await tx.$executeRawUnsafe(statement);
    }
    // Exercise the qualified Prisma queries the API uses before reporting ready.
    await tx.formSettings.findFirst({ select: { teamId: true } });
    await tx.workspaceForm.findFirst({ select: { id: true } });
    await tx.formVersion.findFirst({ select: { id: true } });
    await tx.formResponse.findFirst({ select: { id: true } });
    await tx.formAsset.findFirst({ select: { id: true } });
    await tx.formResponseAsset.findFirst({ select: { responseId: true } });
    await tx.formProgress.findFirst({ select: { id: true } });
    await tx.formSchedule.findFirst({ select: { id: true } });
    await tx.formOccurrence.findFirst({ select: { id: true } });
    await tx.formFollowUp.findFirst({ select: { id: true } });
    // Task/FormResponse columns from task-required-form migration — fail closed if missing.
    await tx.$queryRaw`SELECT "requiredFormId" FROM "Task" LIMIT 0`;
    await tx.$queryRaw`SELECT "taskId" FROM "FormResponse" LIMIT 0`;
  }, { maxWait: 15_000, timeout: 45_000 });
}
