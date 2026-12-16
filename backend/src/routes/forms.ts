import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { env } from "../env";
import {
  formDefinitionSchema, formScheduleSchema, formStableIdSchema, formSubmissionSchema, isStorableFormText,
  revisionSchema, type FormSettings,
} from "../lib/forms/contracts";
import { logActivity } from "../lib/activity";
import { publishTeamTaskUpdated } from "../lib/realtime-hub";
import { formsDatabaseSchema } from "../lib/forms/migrate";
import { createFormReporting, type FormReporting } from "../lib/forms/reporting";
import { createFormScheduleService, type FormScheduleService } from "../lib/forms/schedule-service";
import { createFormsService, formsDisabled, type FormsService } from "../lib/forms/service";
import { FormsError, MAX_FORM_ASSET_BODY, parseAssetUpload } from "../lib/forms/validation";
import { draftFormWithSeneca, MAX_FORM_DRAFT_PROMPT, type FormDrafter } from "../lib/seneca-form-drafter";
import { sendPushToUsers } from "../lib/push";
import { isSharedTeamTask } from "../lib/task-policy";
import { prisma } from "../prisma";

type Actor = { id: string; name: string | null };
type Variables = {
  user: { id: string; name?: string | null } | null;
  formsActor: Actor;
  formsAccess: FormSettings;
};

const settingsSchema = z.object({ enabled: z.boolean() });
const createSchema = z.object({ definition: formDefinitionSchema });
const draftSchema = createSchema.extend({ revision: revisionSchema });
const publishSchema = z.object({ revision: revisionSchema });
const archiveSchema = z.object({ archived: z.boolean() });
const pauseSchema = z.object({ paused: z.boolean() });
const senecaDraftSchema = z.object({ prompt: z.string().trim().min(3).max(MAX_FORM_DRAFT_PROMPT) });
const progressSchema = z.object({
  versionId: formStableIdSchema,
  scope: z.string().max(128).optional(),
  answers: z.record(z.string(), z.unknown()),
});
const scopeOf = (value: string | undefined) => (value && isStorableFormText(value) && value.length <= 128 ? value : "");
const MAX_FORM_JSON_BODY = 2 * 1024 * 1024;

async function readJson(request: Request, maxBytes = MAX_FORM_JSON_BODY): Promise<unknown> {
  const isAsset = maxBytes === MAX_FORM_ASSET_BODY;
  const tooLarge = () => new FormsError(
    413, "PAYLOAD_TOO_LARGE", isAsset ? "Attachments are limited to 10 MB" : "Form request is too large",
  );
  if (Number(request.headers.get("content-length")) > maxBytes) throw tooLarge();
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "") || !request.body) {
    throw new FormsError(400, "VALIDATION_ERROR", "A JSON request body is required");
  }
  // Cap actual bytes too, including streamed requests without Content-Length.
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof FormsError) throw error;
    throw new FormsError(400, "VALIDATION_ERROR", "Invalid JSON request body");
  } finally {
    reader.releaseLock();
  }
}

async function json<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new FormsError(
      400, "VALIDATION_ERROR",
      `${issue?.path.length ? `${issue.path.join(".")}: ` : ""}${issue?.message ?? "Invalid form request"}`,
    );
  }
  return parsed.data;
}

function requireManager(access: FormSettings) {
  if (!access.canManage) throw new FormsError(403, "FORBIDDEN", "Only workspace owners and team leaders can manage forms");
}

function occurrenceRange(query: (name: string) => string | undefined, backDays?: number) {
  const parse = (name: string, fallback: Date) => {
    const raw = query(name);
    if (!raw) return fallback;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) throw new FormsError(400, "VALIDATION_ERROR", `${name} must be an ISO date`);
    return date;
  };
  const now = Date.now();
  const from = parse("from", new Date(now - (backDays ? backDays * 86_400_000 : 36 * 3_600_000)));
  const to = parse("to", new Date(now + (backDays ? 3_600_000 : 48 * 3_600_000)));
  if (to < from || to.getTime() - from.getTime() > 62 * 86_400_000) {
    throw new FormsError(400, "VALIDATION_ERROR", "Choose a date range of up to 62 days");
  }
  return { from, to };
}

export function createFormsRouter(
  service: FormsService, schedules: FormScheduleService, reporting: FormReporting, drafter?: FormDrafter,
) {
  const router = new Hono<{ Variables: Variables }>({ strict: false });

  router.onError((error, c) => {
    if (error instanceof FormsError) {
      return c.json({ error: { message: error.message, code: error.code } }, error.status);
    }
    console.error("[forms] request failed", {
      method: c.req.method,
      name: error.name,
      code: "code" in error ? error.code : undefined,
      table: error instanceof Prisma.PrismaClientKnownRequestError ? error.meta?.table : undefined,
    });
    return c.json({ error: { message: "Unable to complete the Forms request", code: "INTERNAL_ERROR" } }, 500);
  });

  const requireAccess = (settingsOnly: boolean, managerOnly = false) => createMiddleware<{ Variables: Variables }>(async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    const user = c.get("user");
    if (!user?.id) throw new FormsError(401, "UNAUTHORIZED", "Unauthorized");
    const teamId = c.req.param("teamId");
    if (!teamId || !isStorableFormText(teamId)) throw new FormsError(404, "NOT_FOUND", "Workspace not found");
    const access = await service.access(teamId, user.id);
    if (!access) throw new FormsError(403, "FORBIDDEN", "Not a workspace member");
    // Disabling hides the tool from members; owners and leaders keep access to manage it.
    if (!settingsOnly && !access.enabled && !access.canManage) throw formsDisabled();
    if (managerOnly) requireManager(access);
    for (const key of ["formId", "responseId", "assetId", "scheduleId"]) {
      const id = c.req.param(key);
      if (id !== undefined && !formStableIdSchema.safeParse(id).success) {
        throw new FormsError(404, "NOT_FOUND", "Not found");
      }
    }
    c.set("formsActor", { id: user.id, name: user.name ?? null });
    c.set("formsAccess", access);
    await next();
  });
  const settingsReader = requireAccess(true);
  const settingsWriter = requireAccess(true, true);
  const reader = requireAccess(false);
  const manager = requireAccess(false, true);

  router.get("/settings", settingsReader, (c) => c.json({ data: c.get("formsAccess") }));
  router.put("/settings", settingsWriter, async (c) => {
    const { enabled } = await json(c.req.raw, settingsSchema);
    await service.setEnabled(c.req.param("teamId")!, enabled);
    return c.json({ data: { enabled, canManage: true } });
  });

  router.get("/", reader, async (c) => {
    const teamId = c.req.param("teamId")!;
    const [library, scheduleCounts] = await Promise.all([service.list(teamId, c.get("formsAccess").canManage), schedules.counts(teamId)]);
    // Members can't see schedules, so only managers get the counts.
    return c.json({ data: { ...library, scheduleCounts: c.get("formsAccess").canManage ? scheduleCounts : {} } });
  });
  router.post("/", manager, async (c) => {
    const { definition } = await json(c.req.raw, createSchema);
    return c.json({ data: await service.createDraft(c.req.param("teamId")!, definition, c.get("formsAccess").canManage) }, 201);
  });

  // Seneca drafts a checklist from a description. Nothing is saved; the app creates a draft after review.
  router.post("/seneca-draft", manager, async (c) => {
    if (!drafter) throw new FormsError(503, "SENECA_UNAVAILABLE", "Seneca drafting isn't available");
    const { prompt } = await json(c.req.raw, senecaDraftSchema);
    return c.json({ data: await drafter({ prompt, teamId: c.req.param("teamId")!, userId: c.get("formsActor").id }) });
  });

  // Scheduled executions (one occurrence = one item of work) the caller can see.
  router.get("/occurrences", reader, async (c) => {
    const { from, to } = occurrenceRange((name) => c.req.query(name));
    const formId = c.req.query("formId");
    if (formId !== undefined && !formStableIdSchema.safeParse(formId).success) throw new FormsError(404, "NOT_FOUND", "Not found");
    const status = c.req.query("status");
    return c.json({ data: await schedules.list(c.req.param("teamId")!, c.get("formsActor").id, {
      from, to, ...(formId ? { formId } : {}), ...(status ? { status } : {}),
    }) });
  });

  router.post("/assets", reader, async (c) => {
    const upload = parseAssetUpload(await readJson(c.req.raw, MAX_FORM_ASSET_BODY));
    return c.json({ data: await service.saveAsset(c.req.param("teamId")!, c.get("formsActor").id, upload, c.get("formsAccess").canManage) }, 201);
  });
  router.get("/assets/:assetId", reader, async (c) => c.json({
    data: await service.getAsset(
      c.req.param("teamId")!, c.req.param("assetId"), c.get("formsActor").id, c.get("formsAccess").canManage,
    ),
  }));

  router.delete("/:formId", manager, async (c) => c.json({
    data: await service.deleteForm(c.req.param("teamId")!, c.req.param("formId"), c.get("formsAccess").canManage),
  }));
  router.get("/:formId/draft", manager, async (c) => c.json({
    data: await service.getDraft(c.req.param("teamId")!, c.req.param("formId")),
  }));
  router.put("/:formId/draft", manager, async (c) => {
    const { definition, revision } = await json(c.req.raw, draftSchema);
    return c.json({ data: await service.saveDraft(c.req.param("teamId")!, c.req.param("formId"), revision, definition, c.get("formsAccess").canManage) });
  });
  router.post("/:formId/publish", manager, async (c) => {
    const { revision } = await json(c.req.raw, publishSchema);
    return c.json({ data: await service.publish(c.req.param("teamId")!, c.req.param("formId"), revision, c.get("formsAccess").canManage) }, 201);
  });
  router.put("/:formId/archive", manager, async (c) => {
    const { archived } = await json(c.req.raw, archiveSchema);
    return c.json({ data: await service.archive(c.req.param("teamId")!, c.req.param("formId"), archived, c.get("formsAccess").canManage) });
  });
  // A form can have many independent schedules. Each one is created, edited, paused and cancelled on its own.
  router.get("/:formId/schedules", manager, async (c) => c.json({
    data: await schedules.forForm(c.req.param("teamId")!, c.req.param("formId")),
  }));
  router.post("/:formId/schedules", manager, async (c) => {
    const input = await json(c.req.raw, formScheduleSchema);
    return c.json({ data: await schedules.create(c.req.param("teamId")!, c.req.param("formId"), input) }, 201);
  });
  router.put("/:formId/schedules/:scheduleId", manager, async (c) => {
    const input = await json(c.req.raw, formScheduleSchema);
    return c.json({ data: await schedules.update(c.req.param("teamId")!, c.req.param("formId"), c.req.param("scheduleId"), input) });
  });
  router.put("/:formId/schedules/:scheduleId/pause", manager, async (c) => {
    const { paused } = await json(c.req.raw, pauseSchema);
    return c.json({ data: await schedules.setPaused(c.req.param("teamId")!, c.req.param("formId"), c.req.param("scheduleId"), paused) });
  });
  router.post("/:formId/schedules/:scheduleId/cancel", manager, async (c) => c.json({
    data: await schedules.cancel(c.req.param("teamId")!, c.req.param("formId"), c.req.param("scheduleId")),
  }));
  // Reporting is for managers only. Execution numbers come from scheduled occurrences, never on-demand submissions.
  router.get("/:formId/analytics", manager, async (c) => c.json({
    data: await reporting.analytics(c.req.param("teamId")!, c.req.param("formId")),
  }));
  router.get("/:formId/execution", manager, async (c) => {
    const { from, to } = occurrenceRange((name) => c.req.query(name), 30);
    const scheduleId = c.req.query("scheduleId");
    if (scheduleId !== undefined && !formStableIdSchema.safeParse(scheduleId).success) throw new FormsError(404, "NOT_FOUND", "Not found");
    return c.json({ data: await reporting.execution(c.req.param("teamId")!, c.req.param("formId"), { from, to }, new Date(), scheduleId) });
  });
  router.get("/:formId/responses.csv", manager, async (c) => {
    const csv = await reporting.csv(c.req.param("teamId")!, c.req.param("formId"));
    return new Response(csv, { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="responses-${c.req.param("formId").slice(0, 40)}.csv"`,
    } });
  });
  // The same CSV as JSON, for the app: it writes the file locally and opens the share sheet.
  router.get("/:formId/export", manager, async (c) => c.json({ data: {
    filename: `responses-${c.req.param("formId").slice(0, 40)}.csv`,
    csv: await reporting.csv(c.req.param("teamId")!, c.req.param("formId")),
  } }));
  router.get("/:formId/published", reader, async (c) => c.json({
    data: await service.getPublished(c.req.param("teamId")!, c.req.param("formId"), c.get("formsAccess").canManage),
  }));

  // Each member's own unfinished answers; never another member's.
  router.get("/:formId/progress", reader, async (c) => c.json({
    data: await service.getProgress(c.req.param("teamId")!, c.req.param("formId"), c.get("formsActor").id, scopeOf(c.req.query("scope"))),
  }));
  router.put("/:formId/progress", reader, async (c) => {
    const { versionId, scope, answers } = await json(c.req.raw, progressSchema);
    return c.json({ data: await service.saveProgress(
      c.req.param("teamId")!, c.req.param("formId"), c.get("formsActor").id, scopeOf(scope), versionId, answers, c.get("formsAccess").canManage,
    ) });
  });
  router.delete("/:formId/progress", reader, async (c) => c.json({
    data: await service.clearProgress(c.req.param("teamId")!, c.req.param("formId"), c.get("formsActor").id, scopeOf(c.req.query("scope"))),
  }));

  router.post("/:formId/responses", reader, async (c) => {
    const submission = await json(c.req.raw, formSubmissionSchema);
    const teamId = c.req.param("teamId")!;
    const actor = c.get("formsActor");
    const { data, created, followUpTaskIds, completedTask } = await service.submit(
      teamId, c.req.param("formId"), actor, submission, c.get("formsAccess").canManage,
    );
    // Tell open clients about the corrective tasks only after the response transaction committed.
    for (const taskId of followUpTaskIds) publishTeamTaskUpdated({ teamId, taskId, reason: "created", actorUserId: actor.id });
    if (completedTask) {
      publishTeamTaskUpdated({ teamId, taskId: completedTask.taskId, reason: "updated", actorUserId: actor.id });
      const task = await prisma.task.findFirst({
        where: { id: completedTask.taskId, teamId },
        include: {
          assignments: { include: { user: { select: { id: true, name: true, image: true } } } },
        },
      });
      if (task && isSharedTeamTask(task)) {
        await logActivity({
          teamId,
          userId: actor.id,
          type: "task_completed",
          metadata: {
            taskId: task.id,
            idempotencyKey: `task_completed:${teamId}:${task.id}:${completedTask.completedAt.toISOString()}`,
            momentumCreditIds: completedTask.momentum.creditIds,
            taskTitle: task.incognito ? null : task.title,
            dueDate: task.dueDate?.toISOString() ?? null,
            completedAt: completedTask.completedAt.toISOString(),
            completedOnTime: task.dueDate ? completedTask.completedAt <= task.dueDate : null,
            assignees: task.assignments.map((assignment) => ({
              id: assignment.userId,
              name: assignment.user.name,
              image: assignment.user.image ?? null,
            })),
          },
        });
      }
    }
    return c.json({ data }, created ? 201 : 200);
  });
  router.get("/:formId/responses", manager, async (c) => c.json({
    data: await service.listResponses(c.req.param("teamId")!, c.req.param("formId")),
  }));
  router.get("/:formId/responses/:responseId", manager, async (c) => c.json({
    data: await service.getResponse(c.req.param("teamId")!, c.req.param("formId"), c.req.param("responseId")),
  }));
  router.delete("/:formId/responses/:responseId", manager, async (c) => c.json({
    data: await service.deleteResponse(c.req.param("teamId")!, c.req.param("formId"), c.req.param("responseId"), c.get("formsAccess").canManage),
  }));
  return router;
}

export const formScheduleService = createFormScheduleService(prisma, {
  notify: (userIds, title, body, data, teamId) => sendPushToUsers(userIds, title, body, data, undefined, teamId),
});
const formReporting = createFormReporting(prisma, (teamId) => formScheduleService.refreshStatuses(teamId));
export const formsRouter = createFormsRouter(createFormsService(prisma, formsDatabaseSchema(env.DATABASE_URL)), formScheduleService, formReporting, draftFormWithSeneca);
