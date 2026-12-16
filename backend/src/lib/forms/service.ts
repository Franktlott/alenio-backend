import { Prisma, type PrismaClient } from "@prisma/client";
import { canManageWorkspaceSettings } from "../workspace-role-policy";
import { applyMomentumCompletion, type MomentumLifecycleResult } from "../momentum-service";
import { isSubtaskSharedComplete } from "../subtask-completion";
import { isLocationTask } from "../task-policy";
import type {
  FormAnswers, FormAssetRef, FormAssetUpload, FormDefinition, FormDeletion, FormDraft, FormLibrary,
  FormProgress, FormPublished, FormResponse, FormSettings, FormStats, FormSubmission,
} from "./contracts";
import { claimOccurrence } from "./schedule-service";
import { createOperationalTask } from "../task-creation";
import {
  attachmentMimeMatches, FormsError, validateAnswers, validatePublishable,
} from "./validation";

export const FORM_SUBMISSION_REQUIRED = "FORM_SUBMISSION_REQUIRED";
export const taskProgressScope = (taskId: string) => `task:${taskId}`;

const notFound = () => new FormsError(404, "NOT_FOUND", "Form not found");
const conflict = () => new FormsError(409, "REVISION_CONFLICT", "The draft changed. Reload it before continuing.");
export const formsDisabled = () => new FormsError(403, "FORMS_DISABLED", "Forms are disabled for this workspace");

const draftSelect = { id: true, revision: true, definition: true, updatedAt: true, archivedAt: true } as const;
const versionSelect = { id: true, formId: true, version: true, definition: true, publishedAt: true } as const;
const responseSelect = {
  id: true, versionId: true, answers: true, submittedAt: true, submittedByName: true, occurrenceId: true, taskId: true,
  version: { select: { definition: true } },
} as const;

function draftDto(row: Prisma.WorkspaceFormGetPayload<{ select: typeof draftSelect }>): FormDraft {
  return {
    ...row, definition: row.definition as FormDefinition, updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null,
  };
}

function publishedDto(row: Prisma.FormVersionGetPayload<{ select: typeof versionSelect }>): FormPublished {
  const { id, publishedAt, definition, ...rest } = row;
  return { ...rest, versionId: id, definition: definition as FormDefinition, publishedAt: publishedAt.toISOString() };
}

function responseDto(row: Prisma.FormResponseGetPayload<{ select: typeof responseSelect }>): FormResponse {
  const { version, answers, submittedAt, ...rest } = row;
  return {
    ...rest, definition: version.definition as FormDefinition,
    answers: answers as FormAnswers, submittedAt: submittedAt.toISOString(),
  };
}

type Actor = { id: string; name: string | null };
type AssetUpload = { name: string; mimeType: string; bytes: Uint8Array<ArrayBuffer> };

/**
 * One corrective Task per checklist item that opted in and was submitted unchecked. The
 * (response, item) link is unique and written in the same transaction as the response,
 * so a replayed submit (same clientId) returns early and can never create a second task.
 */
async function createFollowUps(
  tx: Prisma.TransactionClient,
  input: { teamId: string; formId: string; responseId: string; actor: Actor; definition: FormDefinition; answers: FormAnswers },
) {
  const taskIds: string[] = [];
  const dueDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
  for (const section of input.definition.sections) {
    for (const field of section.fields) {
      if (field.type !== "completion" || !field.followUpTask || input.answers[field.id] === true) continue;
      const task = await createOperationalTask(tx, {
        teamId: input.teamId,
        creatorId: input.actor.id,
        title: `Follow up: ${field.label}`,
        description: `Not completed in "${input.definition.title}"${input.actor.name ? ` (submitted by ${input.actor.name})` : ""}.`,
        dueDate,
      });
      await tx.formFollowUp.create({
        data: { teamId: input.teamId, formId: input.formId, responseId: input.responseId, fieldId: field.id, taskId: task.id },
      });
      taskIds.push(task.id);
    }
  }
  return taskIds;
}

export function createFormsService(prisma: PrismaClient, schema: string) {
  // Raw queries target the same schema as Prisma's model queries, even on
  // pooled connections. The schema comes from deployment configuration.
  const namespace = Prisma.raw(`"${schema.replaceAll('"', '""')}"`);
  const scopedForm = (teamId: string, id: string) => ({ teamId_id: { teamId, id } });
  const latestVersion = (teamId: string, formId: string) => ({
    where: { teamId, formId }, orderBy: { version: "desc" as const },
  });
  /**
   * Hiding the tool (disabled) hides it from members only. Owners and leaders keep working in it, and
   * nothing is deleted, so `manager` skips the enabled check.
   */
  function withEnabledForms<T>(teamId: string, run: (tx: Prisma.TransactionClient) => Promise<T>, manager = false) {
    return prisma.$transaction(async (tx) => {
      // Let concurrent writers share the settings lock, but serialize with disable.
      const [settings] = await tx.$queryRaw<{ enabled: boolean }[]>`
        SELECT "enabled" FROM ${namespace}."FormSettings" WHERE "teamId" = ${teamId} FOR SHARE
      `;
      if (!settings?.enabled && !manager) throw formsDisabled();
      return run(tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async function guardRevision(tx: Prisma.TransactionClient, teamId: string, id: string, revision: number, definition?: FormDefinition) {
    const result = await tx.workspaceForm.updateMany({
      where: { teamId, id, revision },
      data: { revision: { increment: 1 }, ...(definition !== undefined && { definition }) },
    });
    if (!result.count) {
      const form = await tx.workspaceForm.findUnique({ where: scopedForm(teamId, id), select: { id: true } });
      throw form ? conflict() : notFound();
    }
  }

  return {
    async access(teamId: string, userId: string): Promise<FormSettings | null> {
      const member = await prisma.teamMember.findUnique({
        where: { userId_teamId: { userId, teamId } }, select: { role: true },
      });
      if (!member) return null;
      const settings = await prisma.formSettings.findUnique({ where: { teamId }, select: { enabled: true } });
      return { enabled: settings?.enabled ?? false, canManage: canManageWorkspaceSettings(member.role) };
    },

    async setEnabled(teamId: string, enabled: boolean): Promise<void> {
      await prisma.formSettings.upsert({
        where: { teamId }, create: { teamId, enabled }, update: { enabled },
      });
    },

    async list(teamId: string, canManage: boolean): Promise<Omit<FormLibrary, "scheduleCounts">> {
      const [drafts, published, counts] = await Promise.all([
        canManage ? prisma.workspaceForm.findMany({
          where: { teamId }, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], select: draftSelect,
        }) : [],
        prisma.$queryRaw<Prisma.FormVersionGetPayload<{ select: typeof versionSelect }>[]>`
          SELECT * FROM (
            SELECT DISTINCT ON ("formId") "id", "formId", "version", "definition", "publishedAt"
            FROM ${namespace}."FormVersion"
            WHERE "teamId" = ${teamId}
            ${canManage ? Prisma.empty : Prisma.sql`AND NOT EXISTS (
              SELECT 1 FROM ${namespace}."WorkspaceForm" wf
              WHERE wf."teamId" = ${teamId} AND wf."id" = ${namespace}."FormVersion"."formId" AND wf."archivedAt" IS NOT NULL
            )`}
            ORDER BY "formId", "version" DESC
          ) latest
          ORDER BY "publishedAt" DESC, "formId"
        `,
        // Response totals are for managers only; members never see other people's activity.
        canManage ? prisma.formResponse.groupBy({
          by: ["formId"], where: { teamId }, _count: { _all: true }, _max: { submittedAt: true },
        }) : [],
      ]);
      const stats: Record<string, FormStats> = {};
      for (const row of counts) {
        stats[row.formId] = { responseCount: row._count._all, lastResponseAt: row._max.submittedAt?.toISOString() ?? null };
      }
      return { drafts: drafts.map(draftDto), published: published.map(publishedDto), stats };
    },

    createDraft(teamId: string, definition: FormDefinition, manager = false) {
      return withEnabledForms(teamId, async (tx) => draftDto(await tx.workspaceForm.create({
        data: { teamId, definition }, select: draftSelect,
      })), manager);
    },

    deleteForm(teamId: string, id: string, manager = false): Promise<FormDeletion> {
      return withEnabledForms(teamId, async (tx) => {
        // DELETE uses the same form row lock as draft writes, publishing and
        // submissions. Foreign keys cascade to their records, not asset bytes.
        await tx.workspaceForm.deleteMany({ where: { teamId, id } });
        return { deleted: true };
      }, manager);
    },

    archive(teamId: string, id: string, archived: boolean, manager = false) {
      return withEnabledForms(teamId, async (tx) => {
        const result = await tx.workspaceForm.updateMany({
          where: { teamId, id }, data: { archivedAt: archived ? new Date() : null },
        });
        if (!result.count) throw notFound();
        // Archived forms stop offering scheduled work; restoring re-creates it on the next materialization.
        if (archived) {
          await tx.formOccurrence.updateMany({
            where: { teamId, formId: id, status: { in: ["UPCOMING", "AVAILABLE"] } }, data: { status: "CANCELLED" },
          });
        }
        return draftDto(await tx.workspaceForm.findUniqueOrThrow({ where: scopedForm(teamId, id), select: draftSelect }));
      }, manager);
    },

    async getProgress(teamId: string, formId: string, userId: string, scope: string): Promise<FormProgress | null> {
      const row = await prisma.formProgress.findUnique({
        where: { teamId_formId_userId_scope: { teamId, formId, userId, scope } },
        select: { versionId: true, answers: true, updatedAt: true },
      });
      return row ? { versionId: row.versionId, answers: row.answers as FormAnswers, updatedAt: row.updatedAt.toISOString() } : null;
    },

    saveProgress(teamId: string, formId: string, userId: string, scope: string, versionId: string, input: Record<string, unknown>, manager = false) {
      return withEnabledForms(teamId, async (tx): Promise<FormProgress> => {
        const version = await tx.formVersion.findFirst({ ...latestVersion(teamId, formId), select: { id: true, definition: true } });
        if (!version) throw notFound();
        if (version.id !== versionId) {
          throw new FormsError(409, "STALE_VERSION", "This form was updated. Reload it before continuing.");
        }
        const { answers } = validateAnswers(version.definition as FormDefinition, input, { partial: true });
        const row = await tx.formProgress.upsert({
          where: { teamId_formId_userId_scope: { teamId, formId, userId, scope } },
          create: { teamId, formId, versionId, userId, scope, answers },
          update: { versionId, answers },
          select: { versionId: true, answers: true, updatedAt: true },
        });
        return { versionId: row.versionId, answers: row.answers as FormAnswers, updatedAt: row.updatedAt.toISOString() };
      }, manager);
    },

    async clearProgress(teamId: string, formId: string, userId: string, scope: string): Promise<FormDeletion> {
      await prisma.formProgress.deleteMany({ where: { teamId, formId, userId, scope } });
      return { deleted: true };
    },

    async getDraft(teamId: string, id: string) {
      const row = await prisma.workspaceForm.findUnique({ where: scopedForm(teamId, id), select: draftSelect });
      if (!row) throw notFound();
      return draftDto(row);
    },

    saveDraft(teamId: string, id: string, revision: number, definition: FormDefinition, manager = false) {
      return withEnabledForms(teamId, async (tx) => {
        await guardRevision(tx, teamId, id, revision, definition);
        return draftDto(await tx.workspaceForm.findUniqueOrThrow({ where: scopedForm(teamId, id), select: draftSelect }));
      }, manager);
    },

    publish(teamId: string, formId: string, revision: number, manager = false) {
      return withEnabledForms(teamId, async (tx) => {
        // CAS acquires the same database row lock as a submission. If readiness
        // validation fails, the transaction also rolls back the revision increment.
        await guardRevision(tx, teamId, formId, revision);
        const draft = await tx.workspaceForm.findUniqueOrThrow({
          where: scopedForm(teamId, formId), select: { definition: true },
        });
        const definition = draft.definition as FormDefinition;
        validatePublishable(definition);
        const previous = await tx.formVersion.findFirst({
          ...latestVersion(teamId, formId), select: { version: true },
        });
        return publishedDto(await tx.formVersion.create({
          data: { teamId, formId, version: (previous?.version ?? 0) + 1, definition }, select: versionSelect,
        }));
      }, manager);
    },

    async getPublished(teamId: string, formId: string, canManage = true) {
      const row = await prisma.formVersion.findFirst({ ...latestVersion(teamId, formId), select: versionSelect });
      if (!row) throw notFound();
      if (!canManage) {
        const form = await prisma.workspaceForm.findUnique({ where: scopedForm(teamId, formId), select: { archivedAt: true } });
        if (form?.archivedAt) throw notFound();
      }
      return publishedDto(row);
    },

    submit(teamId: string, formId: string, actor: Actor, submission: FormSubmission, manager = false) {
      return withEnabledForms(teamId, async (tx) => {
        const [form] = await tx.$queryRaw<{ id: string; archivedAt: Date | null }[]>`
          SELECT "id", "archivedAt" FROM ${namespace}."WorkspaceForm" WHERE "teamId" = ${teamId} AND "id" = ${formId} FOR UPDATE
        `;
        if (!form) throw notFound();
        const { clientId, versionId } = submission;
        const previous = await tx.formResponse.findUnique({
          where: { teamId_formId_submitterId_clientId: { teamId, formId, submitterId: actor.id, clientId } },
          select: responseSelect,
        });
        // A retry gets the committed response even after another version is published.
        if (previous) {
          return {
            data: responseDto(previous),
            created: false,
            followUpTaskIds: [] as string[],
            completedTask: null as null | { taskId: string; completedAt: Date; momentum: MomentumLifecycleResult },
          };
        }
        if (form.archivedAt) throw new FormsError(409, "FORM_ARCHIVED", "This form was archived and no longer accepts responses.");
        const version = await tx.formVersion.findFirst({
          ...latestVersion(teamId, formId), select: { id: true, definition: true },
        });
        if (!version) throw notFound();
        if (versionId !== version.id) {
          throw new FormsError(409, "STALE_VERSION", "This form was updated. Reload it before submitting.");
        }

        let taskForComplete: {
          id: string;
          status: string;
          requiredFormId: string | null;
          kind: string;
          creatorId: string;
          isJoint: boolean;
          assignments: { userId: string }[];
        } | null = null;
        if (submission.taskId) {
          const existingForTask = await tx.formResponse.findUnique({
            where: { taskId: submission.taskId },
            select: responseSelect,
          });
          if (existingForTask) {
            return {
              data: responseDto(existingForTask),
              created: false,
              followUpTaskIds: [] as string[],
              completedTask: null,
            };
          }
          const task = await tx.task.findFirst({
            where: { id: submission.taskId, teamId },
            select: {
              id: true,
              status: true,
              requiredFormId: true,
              kind: true,
              creatorId: true,
              isJoint: true,
              assignments: { select: { userId: true } },
            },
          });
          if (!task) throw new FormsError(404, "NOT_FOUND", "Task not found");
          if (task.requiredFormId !== formId) {
            throw new FormsError(400, "FORM_TASK_MISMATCH", "This form is not required for that task");
          }
          if (task.status === "done") {
            throw new FormsError(409, "TASK_COMPLETED", "This task is already completed");
          }
          const assigned = task.assignments.some((row) => row.userId === actor.id);
          const canComplete =
            assigned
            || task.creatorId === actor.id
            || isLocationTask(task);
          if (!canComplete) {
            throw new FormsError(403, "FORBIDDEN", "You cannot complete this task");
          }
          const subtasks = await tx.subtask.findMany({
            where: { taskId: task.id },
            select: { completed: true, _count: { select: { completions: true } } },
          });
          const incomplete = subtasks.some(
            (subtask) => !isSubtaskSharedComplete({
              completed: subtask.completed,
              completionCount: subtask._count.completions,
            }),
          );
          if (incomplete) {
            throw new FormsError(400, "SUBTASKS_INCOMPLETE", "Complete all subtasks first");
          }
          taskForComplete = task;
        }

        const claim = submission.occurrenceId
          ? await claimOccurrence(tx, { teamId, formId, occurrenceId: submission.occurrenceId, userId: actor.id, now: new Date() })
          : undefined;
        const { answers, attachments } = validateAnswers(version.definition as FormDefinition, submission.answers);
        if (attachments.length) {
          const assets = await tx.formAsset.findMany({
            where: { teamId, uploaderId: actor.id, id: { in: attachments.map(({ ref }) => ref.assetId) } },
            select: { id: true, name: true, mimeType: true },
          });
          const byId = new Map(assets.map((asset) => [asset.id, asset]));
          for (const { fieldId, type, ref } of attachments) {
            const asset = byId.get(ref.assetId);
            if (!asset || !attachmentMimeMatches(type, asset.mimeType)) {
              throw new FormsError(400, "INVALID_ATTACHMENT", `Invalid attachment for field "${fieldId}"`);
            }
            answers[fieldId] = { assetId: asset.id, name: asset.name };
          }
        }
        const response = await tx.formResponse.create({
          data: {
            teamId, formId, versionId, clientId, submitterId: actor.id, submittedByName: actor.name, answers,
            occurrenceId: submission.occurrenceId ?? null,
            taskId: submission.taskId ?? null,
          },
          select: responseSelect,
        });
        await claim?.complete();
        if (attachments.length) {
          await tx.formResponseAsset.createMany({
            data: attachments.map(({ fieldId, ref }) => ({ teamId, responseId: response.id, fieldId, assetId: ref.assetId })),
          });
        }
        const progressScope = submission.taskId
          ? taskProgressScope(submission.taskId)
          : (submission.occurrenceId ?? "");
        await tx.formProgress.deleteMany({ where: { teamId, formId, userId: actor.id, scope: progressScope } });

        let completedTask: null | { taskId: string; completedAt: Date; momentum: MomentumLifecycleResult } = null;
        if (taskForComplete) {
          const completedAt = new Date();
          await tx.task.update({
            where: { id: taskForComplete.id },
            data: { status: "done", completedAt, archivedAt: null },
          });
          const momentum = await applyMomentumCompletion(tx, {
            taskId: taskForComplete.id,
            actorUserId: actor.id,
            completedAt,
          });
          completedTask = { taskId: taskForComplete.id, completedAt, momentum };
        }

        const followUpTaskIds = await createFollowUps(tx, {
          teamId, formId, responseId: response.id, actor, definition: version.definition as FormDefinition, answers,
        });
        return { data: responseDto(response), created: true, followUpTaskIds, completedTask };
      }, manager);
    },

    async getResponseForTask(teamId: string, taskId: string) {
      const row = await prisma.formResponse.findFirst({
        where: { teamId, taskId },
        select: responseSelect,
      });
      if (!row) throw new FormsError(404, "NOT_FOUND", "Response not found");
      return responseDto(row);
    },

    async listResponses(teamId: string, formId: string) {
      const form = await prisma.workspaceForm.findUnique({ where: scopedForm(teamId, formId), select: { id: true } });
      if (!form) throw notFound();
      const responses = await prisma.formResponse.findMany({
        where: { teamId, formId }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], select: responseSelect,
      });
      return responses.map(responseDto);
    },

    async getResponse(teamId: string, formId: string, id: string) {
      const row = await prisma.formResponse.findFirst({ where: { teamId, formId, id }, select: responseSelect });
      if (!row) throw new FormsError(404, "NOT_FOUND", "Response not found");
      return responseDto(row);
    },

    deleteResponse(teamId: string, formId: string, id: string, manager = false): Promise<FormDeletion> {
      return withEnabledForms(teamId, async (tx) => {
        await tx.formResponse.deleteMany({ where: { teamId, formId, id } });
        return { deleted: true };
      }, manager);
    },

    saveAsset(teamId: string, uploaderId: string, upload: AssetUpload, manager = false): Promise<FormAssetRef> {
      return withEnabledForms(teamId, async (tx) => {
        const { id, name } = await tx.formAsset.create({
          data: { teamId, uploaderId, ...upload }, select: { id: true, name: true },
        });
        return { assetId: id, name };
      }, manager);
    },

    async getAsset(teamId: string, id: string, userId: string, canManage: boolean): Promise<FormAssetUpload> {
      const row = await prisma.formAsset.findFirst({
        where: {
          teamId, id,
          OR: [
            { uploaderId: userId },
            ...(canManage ? [{ responses: { some: { teamId } } }] : []),
          ],
        },
        select: { name: true, mimeType: true, bytes: true },
      });
      if (!row) throw new FormsError(404, "NOT_FOUND", "Attachment not found");
      return { name: row.name, mimeType: row.mimeType, base64: Buffer.from(row.bytes).toString("base64") };
    },
  };
}

export type FormsService = ReturnType<typeof createFormsService>;
