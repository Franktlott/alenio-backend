import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { PrismaClient } from "@prisma/client";
import { Hono } from "hono";
import { createFormsRouter } from "../../routes/forms";
import type { FormDrafter } from "../seneca-form-drafter";
import type { FormDefinition, FormDraft, FormPublished, FormResponse } from "./contracts";
import { ensureFormsSchema } from "./migrate";
import { createFormReporting, type FormReporting } from "./reporting";
import { createFormScheduleService, type FormScheduleService } from "./schedule-service";
import { createFormsService, type FormsService } from "./service";
import { MAX_FORM_ASSET_BODY } from "./validation";

const root = "/api/teams/:teamId/forms";
const path = "/api/teams/team-a/forms";
const secondPath = "/api/teams/team-b/forms";
const errors = (body: unknown) => (body as { error: { code: string } }).error.code;
const data = <T>(body: unknown) => (body as { data: T }).data;
const simple: FormDefinition = {
  title: "Original form",
  description: "",
  sections: [{
    id: "section", title: "", fields: [
      { id: "quantity", type: "number", label: "Quantity", helpText: "", required: true },
      { id: "sum", type: "formula", label: "Total", helpText: "", required: false, calculation: { operation: "sum", fieldIds: ["quantity"] } },
      { id: "photo", type: "image", label: "Photo", helpText: "", required: false },
    ],
  }],
};

function testApp(service: FormsService, schedules: FormScheduleService = {} as FormScheduleService, reporting: FormReporting = {} as FormReporting, drafter?: FormDrafter) {
  const app = new Hono<{ Variables: { user: { id: string; name: string } | null } }>();
  app.use("*", async (c, next) => {
    const id = c.req.header("x-test-user");
    c.set("user", id ? { id, name: `${id} name` } : null);
    await next();
  });
  app.route(root, createFormsRouter(service, schedules, reporting, drafter));
  return app;
}

function guardTestApp(access: FormsService["access"]) {
  // These requests must terminate at authorization or validation.
  return testApp({ access } as FormsService);
}

async function call(app: ReturnType<typeof testApp>, path: string, userId?: string, method = "GET", body?: unknown) {
  const response = await app.request(path, {
    method,
    headers: { ...(userId && { "x-test-user": userId }), ...(body !== undefined && { "content-type": "application/json" }) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();
  return { status: response.status, body: payload, headers: response.headers };
}

describe("Forms HTTP authorization and limits", () => {
  test("settings expose membership and role, and activation blocks direct URLs", async () => {
    const app = guardTestApp(async (_teamId, userId) => userId === "stranger"
      ? null : { enabled: false, canManage: userId === "owner" });
    expect((await call(app, `${path}/settings`, "member")).body).toEqual({ data: { enabled: false, canManage: false } });
    expect((await call(app, `${path}/settings`, "owner")).body).toEqual({ data: { enabled: false, canManage: true } });
    expect((await call(app, `${path}/settings`)).status).toBe(401);
    expect((await call(app, `${path}/settings`, "stranger")).status).toBe(403);
    expect((await call(app, `${path}/settings`, "member", "PUT", { enabled: true })).status).toBe(403);
    for (const [method, suffix] of [
      ["GET", ""], ["POST", ""], ["GET", "/form/draft"], ["PUT", "/form/draft"], ["POST", "/form/publish"],
      ["DELETE", "/form"],
      ["GET", "/form/published"], ["GET", "/occurrences"], ["GET", "/form/schedules"], ["GET", "/form/analytics"], ["GET", "/form/execution"], ["GET", "/form/responses.csv"], ["GET", "/form/export"], ["POST", "/seneca-draft"], ["POST", "/form/schedules"], ["PUT", "/form/schedules/s1"], ["PUT", "/form/schedules/s1/pause"], ["POST", "/form/schedules/s1/cancel"], ["POST", "/form/responses"], ["GET", "/form/responses"],
      ["GET", "/form/responses/response"], ["DELETE", "/form/responses/response"], ["POST", "/assets"], ["GET", "/assets/asset"],
    ]) {
      const result = await call(app, `${path}${suffix}`, "member", method);
      expect(result.status).toBe(403);
      expect(errors(result.body)).toBe("FORMS_DISABLED");
      expect(result.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  test("Seneca drafts are manager-only, validated, and never saved by the route", async () => {
    const seen: string[] = [];
    const drafter: FormDrafter = async ({ prompt }) => {
      seen.push(prompt);
      return { title: "Drafted", description: "", showProgress: true, items: [], definition: { title: "Drafted", description: "", sections: [] } };
    };
    const app = testApp({
      access: async (_teamId, userId) => userId === "stranger" ? null : { enabled: true, canManage: userId === "owner" },
    } as FormsService, undefined, undefined, drafter);
    const url = `${path}/seneca-draft`;
    expect((await call(app, url, undefined, "POST", { prompt: "opening checklist" })).status).toBe(401);
    expect((await call(app, url, "stranger", "POST", { prompt: "opening checklist" })).status).toBe(403);
    expect((await call(app, url, "member", "POST", { prompt: "opening checklist" })).status).toBe(403);
    expect((await call(app, url, "owner", "POST", { prompt: "x" })).status).toBe(400);
    expect((await call(app, url, "owner", "POST", { prompt: "y".repeat(1001) })).status).toBe(400);
    expect(seen).toEqual([]);
    const ok = await call(app, url, "owner", "POST", { prompt: "  opening checklist  " });
    expect(ok.status).toBe(200);
    expect(seen).toEqual(["opening checklist"]);
    // Without a drafter configured the route fails closed.
    const none = testApp({ access: async () => ({ enabled: true, canManage: true }) } as unknown as FormsService);
    expect((await call(none, url, "owner", "POST", { prompt: "opening checklist" })).status).toBe(503);
  });

  test("only managers of an enabled workspace can delete and the route passes both IDs", async () => {
    const calls: [string, string][] = [];
    const app = testApp({
      access: async (teamId, userId) => teamId !== "team-a" || userId === "stranger"
        ? null : { enabled: true, canManage: userId === "owner" || userId === "leader" },
      deleteForm: async (teamId, formId) => {
        calls.push([teamId, formId]);
        return { deleted: true };
      },
    } as FormsService);
    const remove = (base: string, id: string, userId?: string) => call(app, `${base}/${id}`, userId, "DELETE");
    for (const [base, userId, status, code] of [
      [path, undefined, 401, "UNAUTHORIZED"],
      [path, "stranger", 403, "FORBIDDEN"],
      [path, "member", 403, "FORBIDDEN"],
      [path, "legacy-admin", 403, "FORBIDDEN"],
      [secondPath, "leader", 403, "FORBIDDEN"],
    ] as const) {
      const result = await remove(base, "form-id", userId);
      expect(result.status).toBe(status);
      expect(errors(result.body)).toBe(code);
    }
    expect((await remove(path, "invalid.id", "owner")).status).toBe(404);
    expect(calls).toEqual([]);
    for (const userId of ["owner", "leader"]) {
      const result = await remove(path, "form-id", userId);
      expect(result.status).toBe(200);
      expect(result.body).toEqual({ data: { deleted: true } });
      expect(result.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(calls).toEqual([["team-a", "form-id"], ["team-a", "form-id"]]);
  });

  test("only managers can delete a response and the route passes team, form and response IDs", async () => {
    const calls: [string, string, string][] = [];
    const app = testApp({
      access: async (teamId, userId) => teamId !== "team-a" || userId === "stranger"
        ? null : { enabled: true, canManage: userId === "owner" || userId === "leader" },
      deleteResponse: async (teamId, formId, responseId) => {
        calls.push([teamId, formId, responseId]);
        return { deleted: true };
      },
    } as FormsService);
    const remove = (base: string, userId?: string) => call(app, `${base}/form-id/responses/response-id`, userId, "DELETE");
    for (const [base, userId, status] of [
      [path, undefined, 401], [path, "stranger", 403], [path, "member", 403], [secondPath, "leader", 403],
    ] as const) expect((await remove(base, userId)).status).toBe(status);
    expect(calls).toEqual([]);
    for (const userId of ["owner", "leader"]) {
      const result = await remove(path, userId);
      expect(result.status).toBe(200);
      expect(result.body).toEqual({ data: { deleted: true } });
    }
    expect(calls).toEqual([["team-a", "form-id", "response-id"], ["team-a", "form-id", "response-id"]]);
  });

  test("rejects oversized uploads by content length and actual streamed bytes", async () => {
    const app = guardTestApp(async () => ({ enabled: true, canManage: false }));
    const assetPath = `${path}/assets`;
    const headers = { "content-type": "application/json", "x-test-user": "member" };
    const declared = await app.request(assetPath, {
      method: "POST",
      headers: { ...headers, "content-length": String(MAX_FORM_ASSET_BODY + 1) },
      body: "{}",
    });
    expect(declared.status).toBe(413);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_FORM_ASSET_BODY));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    const streamed = await app.request(assetPath, {
      method: "POST", headers, body, duplex: "half",
    } as RequestInit);
    expect(streamed.status).toBe(413);
    expect(errors(await streamed.json())).toBe("PAYLOAD_TOO_LARGE");
  });
});

// An opt-in database specifically reserved for tests. Only a random, temporary
// schema is written, and production DATABASE_URL is never used for this suite.
const database = process.env.FORMS_TEST_DATABASE_URL;
const schema = `forms_test_${crypto.randomUUID().replace(/-/g, "")}`;
let admin: PrismaClient | undefined;
let prisma: PrismaClient | undefined;
let app: ReturnType<typeof testApp>;

beforeAll(async () => {
  if (!database) return;
  const url = new URL(database);
  admin = new PrismaClient({ datasourceUrl: url.href });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);
  prisma = new PrismaClient({ datasourceUrl: url.href });
  // The migration is additive to these existing workspace tables.
  await prisma.$executeRaw`CREATE TABLE "Team" ("id" TEXT PRIMARY KEY)`;
  await prisma.$executeRaw`CREATE TABLE "TeamMember" (
    "id" TEXT PRIMARY KEY, "teamId" TEXT NOT NULL REFERENCES "Team"("id"), "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL, UNIQUE ("userId", "teamId")
  )`;
  await prisma.$executeRaw`CREATE TABLE "User" ("id" TEXT PRIMARY KEY, "name" TEXT)`;
  await prisma.$executeRaw`CREATE TABLE "Task" (
    "id" TEXT PRIMARY KEY, "title" TEXT NOT NULL, "description" TEXT, "kind" TEXT NOT NULL DEFAULT 'workspace_task',
    "momentumEligible" BOOLEAN NOT NULL DEFAULT false, "status" TEXT NOT NULL DEFAULT 'todo',
    "priority" TEXT NOT NULL DEFAULT 'medium', "dueDate" TIMESTAMP(3), "completedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3), "attachmentUrl" TEXT, "attachments" JSONB, "incognito" BOOLEAN NOT NULL DEFAULT false,
    "isJoint" BOOLEAN NOT NULL DEFAULT false, "requiredFormId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL, "teamId" TEXT NOT NULL, "creatorId" TEXT NOT NULL,
    "oneOnOneMeetingId" TEXT, "recurrenceSeriesId" TEXT
  )`;
  await prisma.$executeRaw`CREATE TABLE "TaskAssignment" (
    "id" TEXT PRIMARY KEY, "taskId" TEXT NOT NULL REFERENCES "Task"("id") ON DELETE CASCADE,
    "userId" TEXT NOT NULL, "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE ("taskId", "userId")
  )`;
  await prisma.$executeRaw`CREATE TABLE "Subtask" (
    "id" TEXT PRIMARY KEY, "title" TEXT NOT NULL, "completed" BOOLEAN NOT NULL DEFAULT false,
    "taskId" TEXT NOT NULL REFERENCES "Task"("id") ON DELETE CASCADE, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "order" INTEGER NOT NULL DEFAULT 0
  )`;
  await prisma.$executeRaw`CREATE TABLE "SubtaskCompletion" (
    "id" TEXT PRIMARY KEY, "subtaskId" TEXT NOT NULL REFERENCES "Subtask"("id") ON DELETE CASCADE,
    "userId" TEXT NOT NULL, "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE ("subtaskId", "userId")
  )`;
  await prisma.$executeRaw`CREATE TABLE "MomentumCompletionCredit" (
    "id" TEXT PRIMARY KEY, "teamId" TEXT NOT NULL, "sourceTaskId" TEXT NOT NULL,
    "creditedUserId" TEXT NOT NULL, "creditedTeamMemberId" TEXT, "completedAt" TIMESTAMP(3) NOT NULL,
    "onTime" BOOLEAN, "revokedAt" TIMESTAMP(3), UNIQUE ("teamId", "sourceTaskId", "creditedUserId")
  )`;
  await prisma.$executeRaw`INSERT INTO "User" ("id", "name") VALUES ('member', 'Member Name'), ('peer', 'Peer Name'), ('owner', 'Owner Name')`;
  await prisma.$executeRaw`INSERT INTO "Team" ("id") VALUES ('team-a'), ('team-b')`;
  await prisma.$executeRaw`INSERT INTO "TeamMember" ("id", "teamId", "userId", "role") VALUES
    ('a1', 'team-a', 'owner', 'owner'), ('a2', 'team-a', 'leader', 'team_leader'),
    ('a3', 'team-a', 'legacy-admin', 'admin'), ('a4', 'team-a', 'member', 'member'), ('a5', 'team-a', 'peer', 'member'),
    ('b1', 'team-b', 'owner', 'owner'), ('b2', 'team-b', 'member', 'member')`;
  // Simulate a pooled connection whose raw SQL search path differs from the
  // schema Prisma qualifies in its model queries.
  url.searchParams.set("connection_limit", "1");
  const migrationClient = new PrismaClient({ datasourceUrl: url.href });
  try {
    await migrationClient.$executeRaw`SET search_path TO public`;
    await ensureFormsSchema(migrationClient, schema);
    const service = createFormsService(migrationClient, schema);
    await expect(service.list("team-a", false)).resolves.toEqual({ drafts: [], published: [], stats: {} });
  } finally {
    await migrationClient.$disconnect();
  }
  await ensureFormsSchema(prisma, schema);
  const schedules = createFormScheduleService(prisma);
  app = testApp(createFormsService(prisma, schema), schedules, createFormReporting(prisma, (teamId) => schedules.refreshStatuses(teamId)));
}, 20_000);

afterAll(async () => {
  await prisma?.$disconnect();
  if (admin) {
    try {
      await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await admin.$disconnect();
    }
  }
});

test.skipIf(!database)("PostgreSQL: migration, roles, CAS, publishing and idempotency", async () => {
  expect((await call(app, `${path}/settings`, "leader")).body).toEqual({ data: { enabled: false, canManage: true } });
  expect((await call(app, `${path}/settings`, "legacy-admin")).body).toEqual({ data: { enabled: false, canManage: false } });
  const toggle = (enabled: boolean) => call(app, `${path}/settings`, "leader", "PUT", { enabled });
  expect((await toggle(true)).status).toBe(200);
  expect((await call(app, path, "member", "POST", { definition: simple })).status).toBe(403);
  const created = await call(app, path, "owner", "POST", { definition: { title: "", description: "", sections: [] } });
  expect(created.status).toBe(201);
  const initial = data<FormDraft>(created.body);
  const item = `${path}/${initial.id}`;
  expect((await call(app, `${item}/publish`, "owner", "POST", { revision: initial.revision })).status).toBe(400);
  expect(data<FormDraft>((await call(app, `${item}/draft`, "owner")).body).revision).toBe(initial.revision);
  expect((await call(app, `${item}/draft`, "member")).status).toBe(403);
  expect((await call(app, `${item}/published`, "member")).status).toBe(404);
  expect((await call(app, path, "member")).body).toEqual({ data: { drafts: [], published: [], stats: {}, scheduleCounts: {} } });

  const saves = await Promise.all([1, 2].map(() => call(app, `${item}/draft`, "owner", "PUT", {
    revision: initial.revision, definition: simple,
  })));
  expect(saves.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(errors(saves.find(({ status }) => status === 409)!.body)).toBe("REVISION_CONFLICT");
  const draft = data<FormDraft>(saves.find(({ status }) => status === 200)!.body);
  const publishes = await Promise.all([1, 2].map(() => call(app, `${item}/publish`, "leader", "POST", {
    revision: draft.revision,
  })));
  expect(publishes.map(({ status }) => status).sort()).toEqual([201, 409]);
  const v1 = data<FormPublished>(publishes.find(({ status }) => status === 201)!.body);
  expect(v1.version).toBe(1);
  expect((await call(app, path, "member")).body).toEqual({ data: { drafts: [], published: [v1], stats: {}, scheduleCounts: {} } });

  const send = (userId: string, clientId: string, versionId: string) => call(app, `${item}/responses`, userId, "POST", {
    clientId, versionId, answers: { quantity: 8, sum: "do not trust" },
  });
  const submissions = await Promise.all([1, 2].map(() => send("member", "same-client-id", v1.versionId)));
  expect(submissions.map(({ status }) => status).sort()).toEqual([200, 201]);
  const original = data<FormResponse>(submissions[0]!.body);
  expect(submissions[1]!.body).toEqual(submissions[0]!.body);
  expect(original.answers).toEqual({ quantity: 8, sum: 8 });
  expect(original.submittedByName).toBe("member name");
  expect((await send("peer", "same-client-id", v1.versionId)).status).toBe(201);

  const newer = { ...simple, title: "Updated title" };
  const update = await call(app, `${item}/draft`, "owner", "PUT", {
    revision: draft.revision + 1, definition: newer,
  });
  expect(update.status).toBe(200);
  const v2 = data<FormPublished>((await call(app, `${item}/publish`, "owner", "POST", {
    revision: data<FormDraft>(update.body).revision,
  })).body);
  expect(v2.version).toBe(2);
  expect((await call(app, `${item}/published`, "member")).body).toEqual({ data: v2 });
  expect((await call(app, path, "member")).body).toEqual({ data: { drafts: [], published: [v2], stats: {}, scheduleCounts: {} } });
  expect((await send("member", "same-client-id", v1.versionId)).body).toEqual({ data: original });
  const stale = await send("member", "unsaved-id", v1.versionId);
  expect(stale.status).toBe(409);
  expect(errors(stale.body)).toBe("STALE_VERSION");
  expect((await call(app, `${item}/responses`, "member")).status).toBe(403);
  expect((await call(app, `${item}/responses/${original.id}`, "legacy-admin")).status).toBe(403);
  expect((await call(app, `${item}/responses/${original.id}`, "leader")).body).toEqual({ data: original });
  expect(data<FormResponse[]>((await call(app, `${item}/responses`, "owner")).body)).toHaveLength(2);

  expect((await call(app, `${secondPath}/settings`, "owner", "PUT", { enabled: true })).status).toBe(200);
  expect((await call(app, `${secondPath}/${initial.id}/draft`, "owner")).status).toBe(404);
  expect((await call(app, `${secondPath}/${initial.id}/published`, "member")).status).toBe(404);
  expect((await call(app, `${secondPath}/${initial.id}/responses/${original.id}`, "owner")).status).toBe(404);
  expect((await toggle(false)).status).toBe(200);
  // Hiding the tool hides it from members; owners and leaders keep access and nothing is deleted.
  expect((await call(app, `${item}/draft`, "member")).status).toBe(403);
  expect((await call(app, `${item}/published`, "member")).status).toBe(403);
  expect(data<FormDraft>((await call(app, `${item}/draft`, "owner")).body).definition).toEqual(newer);
  expect((await call(app, `${item}/responses`, "leader")).status).toBe(200);
  expect((await toggle(true)).status).toBe(200);
  expect(data<FormDraft>((await call(app, `${item}/draft`, "owner")).body).definition).toEqual(newer);
}, 20_000);

test.skipIf(!database)("PostgreSQL: private assets, form deletion cascade, and workspace isolation", async () => {
  const enable = (base: string) => call(app, `${base}/settings`, "owner", "PUT", { enabled: true });
  await Promise.all([enable(path), enable(secondPath)]);
  const created = data<FormDraft>((await call(app, path, "owner", "POST", { definition: simple })).body);
  const item = `${path}/${created.id}`;
  const published = data<FormPublished>((await call(app, `${item}/publish`, "owner", "POST", { revision: created.revision })).body);
  const content = { name: "Photo.jpg", mimeType: "image/jpeg", base64: "/9j/2Q==" };
  const upload = (base: string, user: string, file = content) => call(app, `${base}/assets`, user, "POST", file);
  const ref = data<{ assetId: string; name: string }>((await upload(path, "member")).body);
  const stranger = data<{ assetId: string; name: string }>((await upload(path, "peer")).body);
  const foreign = data<{ assetId: string; name: string }>((await upload(secondPath, "member")).body);
  const wrongMime = data<{ assetId: string; name: string }>((await upload(path, "member", { ...content, mimeType: "application/pdf" })).body);
  const assetPath = `${path}/assets/${ref.assetId}`;
  expect((await call(app, assetPath, "member")).body).toEqual({ data: content });
  expect((await call(app, assetPath, "owner")).status).toBe(404);
  expect((await call(app, assetPath, "peer")).status).toBe(404);
  expect((await call(app, `${secondPath}/assets/${ref.assetId}`, "member")).status).toBe(404);

  const submit = (photo: { assetId: string; name: string }) => call(app, `${item}/responses`, "member", "POST", {
    versionId: published.versionId, clientId: "asset-client-id", answers: { photo, quantity: 5 },
  });
  for (const wrong of [stranger, foreign, wrongMime]) {
    const failed = await submit(wrong);
    expect(failed.status).toBe(400);
    expect(errors(failed.body)).toBe("INVALID_ATTACHMENT");
  }
  const valid = await submit({ ...ref, name: "Forged.jpg" });
  expect(valid.status).toBe(201);
  const response = data<FormResponse>(valid.body);
  expect(response.answers).toEqual({ photo: ref, quantity: 5, sum: 5 });
  expect(JSON.stringify(response)).not.toInclude(content.base64);
  expect((await call(app, assetPath, "leader")).body).toEqual({ data: content });
  expect((await call(app, assetPath, "peer")).status).toBe(404);
  expect((await call(app, `${path}/assets/${stranger.assetId}`, "leader")).status).toBe(404);

  const survivor = data<FormDraft>((await call(app, path, "owner", "POST", { definition: simple })).body);
  const survivorPath = `${path}/${survivor.id}`;
  const secondVersion = data<FormPublished>((await call(app, `${survivorPath}/publish`, "owner", "POST", {
    revision: survivor.revision,
  })).body);
  expect((await call(app, `${survivorPath}/responses`, "member", "POST", {
    versionId: secondVersion.versionId, clientId: "shared-asset-client-id", answers: { photo: ref, quantity: 5 },
  })).status).toBe(201);

  // Deleting one response removes only it (and its asset links), never the form, other responses, or asset bytes.
  const sibling = data<FormResponse>((await call(app, `${survivorPath}/responses`, "member", "POST", {
    versionId: secondVersion.versionId, clientId: "sibling-client-id", answers: { quantity: 2 },
  })).body);
  const foreignDelete = await call(app, `${secondPath}/${survivor.id}/responses/${sibling.id}`, "owner", "DELETE");
  expect(foreignDelete.status).toBe(200);
  expect((await call(app, `${survivorPath}/responses/${sibling.id}`, "leader")).status).toBe(200);
  const wrongForm = await call(app, `${item}/responses/${sibling.id}`, "owner", "DELETE");
  expect(wrongForm.status).toBe(200);
  expect((await call(app, `${survivorPath}/responses/${sibling.id}`, "leader")).status).toBe(200);
  const removedSibling = await call(app, `${survivorPath}/responses/${sibling.id}`, "owner", "DELETE");
  expect(removedSibling.body).toEqual({ data: { deleted: true } });
  expect((await call(app, `${survivorPath}/responses/${sibling.id}`, "leader")).status).toBe(404);
  expect((await call(app, `${survivorPath}/responses`, "leader", "GET")).status).toBe(200);
  expect(data<FormResponse[]>((await call(app, `${survivorPath}/responses`, "leader")).body)).toHaveLength(1);
  expect((await call(app, `${survivorPath}/draft`, "owner")).status).toBe(200);

  const wrongTeam = await call(app, `${secondPath}/${created.id}`, "owner", "DELETE");
  expect(wrongTeam.status).toBe(200);
  expect(wrongTeam.body).toEqual({ data: { deleted: true } });
  expect((await call(app, `${item}/responses/${response.id}`, "leader")).status).toBe(200);
  for (const result of await Promise.all(["owner", "leader"].map((user) => call(app, item, user, "DELETE")))) {
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ data: { deleted: true } });
  }
  const where = { teamId: "team-a", formId: created.id };
  expect(await prisma!.workspaceForm.count({ where: { teamId: where.teamId, id: where.formId } })).toBe(0);
  expect(await prisma!.formVersion.count({ where })).toBe(0);
  expect(await prisma!.formResponse.count({ where })).toBe(0);
  expect(await prisma!.formResponseAsset.count({ where: { teamId: where.teamId, responseId: response.id } })).toBe(0);
  expect((await call(app, `${item}/draft`, "owner")).status).toBe(404);
  expect((await call(app, `${item}/published`, "member")).status).toBe(404);
  expect((await call(app, `${item}/responses`, "leader")).status).toBe(404);
  expect((await call(app, `${survivorPath}/responses`, "leader")).status).toBe(200);
  expect((await call(app, assetPath, "leader")).body).toEqual({ data: content });
}, 20_000);

test.skipIf(!database)("PostgreSQL: checklists, archive, progress autosave and stats", async () => {
  await call(app, `${path}/settings`, "owner", "PUT", { enabled: true });
  const checklist: FormDefinition = {
    title: "Opening", description: "",
    sections: [{ id: "s1", title: "Front", fields: [
      { id: "c1", type: "completion", label: "Clean counters", helpText: "", required: true },
      { id: "c2", type: "completion", label: "Restock cups", helpText: "", required: false },
    ] }],
  };
  const created = data<FormDraft>((await call(app, path, "owner", "POST", { definition: checklist })).body);
  expect(created.archivedAt).toBeNull();
  const kind = async (table: "workspaceForm" | "formVersion") => (await (prisma![table] as any).findFirst({ where: { teamId: "team-a" , ...(table === "workspaceForm" ? { id: created.id } : { formId: created.id }) }, select: { kind: true } })).kind;
  // The template type no longer exists: new forms keep the default column value.
  expect(await kind("workspaceForm")).toBe("FORM");
  const item = `${path}/${created.id}`;
  const v1 = data<FormPublished>((await call(app, `${item}/publish`, "owner", "POST", { revision: created.revision })).body);
  expect(await kind("formVersion")).toBe("FORM");
  // A row written under the old type model keeps listing, opening and accepting responses.
  await prisma!.workspaceForm.update({ where: { teamId_id: { teamId: "team-a", id: created.id } }, data: { kind: "CHECKLIST" } });
  await prisma!.formVersion.updateMany({ where: { teamId: "team-a", formId: created.id }, data: { kind: "CHECKLIST" } });

  // Members resume their own unfinished answers; nobody else sees them.
  const progress = (user: string, method = "GET", body?: unknown) => call(app, `${item}/progress`, user, method, body);
  expect(data(( await progress("member")).body)).toBeNull();
  const saved = await progress("member", "PUT", { versionId: v1.versionId, answers: { c2: true } });
  expect(saved.status).toBe(200);
  expect(data<{ answers: unknown }>((await progress("member")).body).answers).toEqual({ c2: true });
  expect(data((await progress("peer")).body)).toBeNull();
  expect((await progress("member", "PUT", { versionId: "stale-version", answers: {} })).status).toBe(409);
  expect((await progress("member", "PUT", { versionId: v1.versionId, answers: { c2: "x" } })).status).toBe(400);
  expect((await progress("member", "PUT", { versionId: v1.versionId, answers: { nope: true } })).status).toBe(400);

  const send = (answers: Record<string, unknown>, clientId = "c-1") => call(app, `${item}/responses`, "member", "POST", {
    versionId: v1.versionId, clientId, answers,
  });
  expect((await send({ c2: true })).status).toBe(400);
  expect((await send({ c1: false })).status).toBe(400);
  expect((await send({ c1: true, c2: false })).status).toBe(201);
  expect(data((await progress("member")).body)).toBeNull();

  // Managers get response counts, members do not.
  const library = data<{ stats: Record<string, { responseCount: number }> }>((await call(app, path, "owner")).body);
  expect(library.stats[created.id]?.responseCount).toBe(1);
  expect(data<{ stats: object }>((await call(app, path, "member")).body).stats).toEqual({});

  // Archived templates disappear for members and stop accepting responses, but keep their history.
  expect((await call(app, `${item}/archive`, "member", "PUT", { archived: true })).status).toBe(403);
  const archived = data<FormDraft>((await call(app, `${item}/archive`, "leader", "PUT", { archived: true })).body);
  expect(archived.archivedAt).not.toBeNull();
  const listed = async (user: string) => data<{ published: { formId: string }[] }>((await call(app, path, user)).body)
    .published.some((form) => form.formId === created.id);
  expect(await listed("member")).toBe(false);
  expect(await listed("owner")).toBe(true);
  expect((await call(app, `${item}/published`, "member")).status).toBe(404);
  expect((await send({ c1: true }, "c-2")).status).toBe(409);
  expect(data<FormResponse[]>((await call(app, `${item}/responses`, "owner")).body)).toHaveLength(1);
  const restored = data<FormDraft>((await call(app, `${item}/archive`, "owner", "PUT", { archived: false })).body);
  expect(restored.archivedAt).toBeNull();
  expect((await send({ c1: true }, "c-3")).status).toBe(201);
  expect((await call(app, `${secondPath}/${created.id}/archive`, "owner", "PUT", { archived: true })).status).toBe(404);
}, 20_000);

test.skipIf(!database)("PostgreSQL: schedules create one occurrence per window and complete exactly once", async () => {
  await call(app, `${path}/settings`, "owner", "PUT", { enabled: true });
  const checklist: FormDefinition = {
    title: "Closing", description: "",
    sections: [{ id: "s1", title: "", fields: [{ id: "c1", type: "completion", label: "Lock doors", helpText: "", required: true }] }],
  };
  const created = data<FormDraft>((await call(app, path, "owner", "POST", { definition: checklist })).body);
  const item = `${path}/${created.id}`;
  const publish = async () => data<FormPublished>((await call(app, `${item}/publish`, "owner", "POST", { revision: created.revision })).body);
  const wholeDay = { startMinutes: 0, dueMinutes: 1439, graceMinutes: 0 };
  const occurrences = (user: string, query = "") => call(app, `${path}/occurrences${query}`, user);
  type Row = { id: string; formId: string; scheduleId: string; kind: string; assignedTo: string | null; status: string; assigneeUserId: string; responseId: string | null; completedByName: string | null };
  const mine = async (user: string) => data<Row[]>((await occurrences(user, `?formId=${created.id}`)).body);

  // Invalid schedules are rejected with a reason; members can't read or change schedules.
  const make = (extra: Record<string, unknown> = {}) => ({ recurrence: "DAILY", timezone: "UTC", windows: [wholeDay], ...extra });
  expect((await call(app, `${item}/schedules`, "member", "POST", make())).status).toBe(403);
  expect((await call(app, `${item}/schedules`, "owner", "POST", make({ recurrence: "WEEKLY" }))).status).toBe(400);
  expect((await call(app, `${item}/schedules`, "owner", "POST", make({ timezone: "Mars/Base" }))).status).toBe(400);
  expect((await call(app, `${item}/schedules`, "owner", "POST", make({ recurrence: "ON_DEMAND" }))).status).toBe(400);
  expect((await call(app, `${item}/schedules`, "owner", "POST", make({ reminderMinutes: 1 }))).status).toBe(400);
  expect(data<unknown[]>((await call(app, `${item}/schedules`, "owner")).body)).toEqual([]);

  // An unpublished form offers nothing; once published a daily schedule yields today's occurrence.
  const saved = await call(app, `${item}/schedules`, "owner", "POST", make({ name: "Morning close" }));
  expect(saved.status).toBe(201);
  expect(data<{ name: string; status: string }>(saved.body)).toMatchObject({ name: "Morning close", status: "ACTIVE" });
  expect(await mine("member")).toEqual([]);
  const v1 = await publish();
  await call(app, `${item}/schedules/${data<{ id: string }>(saved.body).id}`, "owner", "PUT", make({ name: "Morning close" }));
  const [today] = await mine("member");
  expect(today).toMatchObject({ formId: created.id, status: "AVAILABLE", assigneeUserId: "", responseId: null, kind: "checklist", assignedTo: null });
  // Saving again does not duplicate: one occurrence per window per day.
  expect((await mine("owner")).filter((row) => row.id === today!.id)).toHaveLength(1);
  expect((await mine("owner")).length).toBe((await mine("member")).length);

  const complete = (user: string, clientId: string, occurrenceId?: string) => call(app, `${item}/responses`, user, "POST", {
    versionId: v1.versionId, clientId, answers: { c1: true }, ...(occurrenceId ? { occurrenceId } : {}),
  });
  // Autosaved progress for an occurrence is scoped to it and cleared on completion.
  expect((await call(app, `${item}/progress`, "member", "PUT", { versionId: v1.versionId, scope: today!.id, answers: { c1: true } })).status).toBe(200);
  expect((await complete("member", "o-1", "missing-occurrence")).status).toBe(404);
  const done = await complete("member", "o-1", today!.id);
  expect(done.status).toBe(201);
  expect(data<FormResponse>(done.body).occurrenceId).toBe(today!.id);
  expect(data((await call(app, `${item}/progress?scope=${today!.id}`, "member")).body)).toBeNull();
  const [after] = await mine("peer");
  expect(after).toMatchObject({ id: today!.id, status: "COMPLETED", responseId: data<FormResponse>(done.body).id, completedByName: "Member Name" });
  // Shared: nobody can complete it a second time; on-demand responses stay separate.
  const again = await complete("peer", "o-2", today!.id);
  expect(again.status).toBe(409);
  expect(errors(again.body)).toBe("OCCURRENCE_COMPLETED");
  expect((await complete("peer", "o-3")).status).toBe(201);

  // Archiving cancels open work; the occurrence list hides archived forms.
  expect((await call(app, `${item}/archive`, "owner", "PUT", { archived: true })).status).toBe(200);
  expect(await mine("member")).toEqual([]);
  await call(app, `${item}/archive`, "owner", "PUT", { archived: false });

  // A second, independent schedule for the same form: assigned people each complete their own item.
  const individual = await call(app, `${item}/schedules`, "owner", "POST", make({
    name: "Manager sign-off", completionMode: "INDIVIDUAL", assignScope: "USER", assignUserIds: ["member", "peer"],
  }));
  expect(individual.status).toBe(201);
  const individualId = data<{ id: string }>(individual.body).id;
  const all = data<{ id: string; name: string; assignedTo: string | null }[]>((await call(app, `${item}/schedules`, "owner")).body);
  expect(all.map((schedule) => schedule.name)).toEqual(["Morning close", "Manager sign-off"]);
  expect(all[1]!.assignedTo).toMatch(/Member Name/);
  const openNow = async (user: string, scheduleId = individualId) => (await mine(user)).filter((row) => row.status === "AVAILABLE" && row.scheduleId === scheduleId);
  expect((await openNow("member")).map((row) => row.assigneeUserId)).toEqual(["member"]);
  expect((await openNow("peer")).map((row) => row.assigneeUserId)).toEqual(["peer"]);
  expect((await openNow("owner")).map((row) => row.assigneeUserId).sort()).toEqual(["member", "peer"]);
  const peerRow = (await openNow("peer"))[0]!;
  const denied = await complete("member", "o-4", peerRow.id);
  expect(denied.status).toBe(403);
  expect((await complete("peer", "o-5", peerRow.id)).status).toBe(201);
  expect((await openNow("member")).map((row) => row.assigneeUserId)).toEqual(["member"]);
  expect((await mine("peer")).find((row) => row.id === peerRow.id)?.status).toBe("COMPLETED");
  // Completing the second schedule never completes the first one's item.
  expect((await mine("owner")).find((row) => row.id === today!.id)).toMatchObject({ status: "COMPLETED", scheduleId: today!.scheduleId });

  // Pausing one schedule leaves the other alone; cancelling keeps what was already done.
  const firstId = all[0]!.id;
  expect(data<{ status: string }>((await call(app, `${item}/schedules/${individualId}/pause`, "owner", "PUT", { paused: true })).body).status).toBe("PAUSED");
  expect(await openNow("member")).toEqual([]);
  expect((await mine("owner")).find((row) => row.id === today!.id)?.status).toBe("COMPLETED");
  expect(data<{ status: string }>((await call(app, `${item}/schedules/${individualId}/pause`, "owner", "PUT", { paused: false })).body).status).toBe("ACTIVE");
  expect((await openNow("member")).length).toBe(1);
  expect((await call(app, `${item}/schedules/${individualId}/pause`, "member", "PUT", { paused: true })).status).toBe(403);
  const cancelled = await call(app, `${item}/schedules/${individualId}/cancel`, "owner", "POST");
  expect(data<{ status: string }>(cancelled.body).status).toBe("CANCELLED");
  expect(await openNow("member")).toEqual([]);
  expect((await mine("owner")).find((row) => row.id === peerRow.id)?.status).toBe("COMPLETED");
  expect((await call(app, `${item}/schedules/${individualId}`, "owner", "PUT", make())).status).toBe(409);
  expect((await call(app, `${item}/schedules/${individualId}/pause`, "owner", "PUT", { paused: false })).status).toBe(409);
  expect((await call(app, `${secondPath}/${created.id}/schedules/${firstId}/pause`, "owner", "PUT", { paused: true })).status).toBe(404);
  expect(data<{ scheduleCounts: Record<string, number> }>((await call(app, path, "owner")).body).scheduleCounts[created.id]).toBe(1);
  expect(data<{ scheduleCounts: object }>((await call(app, path, "member")).body).scheduleCounts).toEqual({});
}, 30_000);

test.skipIf(!database)("PostgreSQL: reminders go out once per occurrence, only to assignees", async () => {
  await call(app, `${path}/settings`, "owner", "PUT", { enabled: true });
  const created = data<FormDraft>((await call(app, path, "owner", "POST", { definition: {
    title: "Fridge check", description: "",
    sections: [{ id: "s1", title: "", fields: [{ id: "c1", type: "completion", label: "Temp ok", helpText: "", required: true }] }],
  } })).body);
  const item = `${path}/${created.id}`;
  await call(app, `${item}/publish`, "owner", "POST", { revision: created.revision });
  const sent: { userIds: string[]; title: string }[] = [];
  const reminders = createFormScheduleService(prisma!, { notify: async (userIds, title) => { sent.push({ userIds, title }); } });
  const wholeDay = { startMinutes: 0, dueMinutes: 1439, graceMinutes: 0 };
  // Due at the end of today with a 7 day reminder: already inside the reminder window.
  const made = await call(app, `${item}/schedules`, "owner", "POST", {
    recurrence: "DAILY", timezone: "UTC", windows: [wholeDay], assignScope: "USER", assignUserIds: ["peer"], reminderMinutes: 7 * 24 * 60,
  });
  expect(data<{ reminderMinutes: number }>(made.body).reminderMinutes).toBe(7 * 24 * 60);
  expect(await reminders.sendReminders()).toBeGreaterThan(0);
  expect(sent.every((entry) => entry.userIds.join() === "peer" && entry.title === "Fridge check")).toBe(true);
  const count = sent.length;
  expect(await reminders.sendReminders()).toBe(0);
  expect(sent).toHaveLength(count);
  // No reminder configured, nothing sent.
  const quiet = await call(app, `${item}/schedules`, "owner", "POST", { recurrence: "DAILY", timezone: "UTC", windows: [wholeDay] });
  expect(data<{ reminderMinutes: number | null }>(quiet.body).reminderMinutes).toBeNull();
  expect(await reminders.sendReminders()).toBe(0);
}, 20_000);

test.skipIf(!database)("PostgreSQL: existing on demand, assigned and recurring schedules survive the multi-schedule migration", async () => {
  if (!admin) return;
  const legacy = `forms_legacy_${crypto.randomUUID().replace(/-/g, "")}`;
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${legacy}"`);
  const url = new URL(database!);
  url.searchParams.set("schema", legacy);
  const client = new PrismaClient({ datasourceUrl: url.href });
  try {
    await client.$executeRaw`CREATE TABLE "Team" ("id" TEXT PRIMARY KEY)`;
    await client.$executeRaw`CREATE TABLE "TeamMember" ("id" TEXT PRIMARY KEY, "teamId" TEXT NOT NULL REFERENCES "Team"("id"), "userId" TEXT NOT NULL, "role" TEXT NOT NULL, UNIQUE ("userId", "teamId"))`;
    await client.$executeRaw`CREATE TABLE "User" ("id" TEXT PRIMARY KEY, "name" TEXT)`;
    await client.$executeRaw`CREATE TABLE "Task" ("id" TEXT PRIMARY KEY, "title" TEXT NOT NULL, "teamId" TEXT NOT NULL)`;
    await client.$executeRaw`INSERT INTO "Team" ("id") VALUES ('t1')`;
    // The schema as it was before forms could have several schedules: the first four migrations only.
    const files = ["20261212000100_workspace_forms", "20261213000100_forms_checklists", "20261214000100_form_schedules", "20261215000100_form_follow_ups"];
    await client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('search_path', quote_ident(${legacy}), true)`;
      for (const name of files) {
        const sql = await Bun.file(new URL(`../../../prisma/migrations/${name}/migration.sql`, import.meta.url)).text();
        for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) await tx.$executeRawUnsafe(statement);
      }
      for (const [id, recurrence] of [["f-demand", "ON_DEMAND"], ["f-assigned", "ONCE"], ["f-recurring", "DAILY"]] as const) {
        await tx.$executeRawUnsafe(`INSERT INTO "WorkspaceForm" ("id","teamId","definition","updatedAt") VALUES ('${id}','t1','{}', now())`);
        await tx.$executeRawUnsafe(`INSERT INTO "FormVersion" ("id","teamId","formId","version","definition") VALUES ('v-${id}','t1','${id}',1,'{}')`);
        await tx.$executeRawUnsafe(`INSERT INTO "FormSchedule" ("id","teamId","formId","timezone","recurrence","updatedAt") VALUES ('s-${id}','t1','${id}','UTC','${recurrence}', now())`);
      }
      await tx.$executeRawUnsafe(`INSERT INTO "FormOccurrence" ("id","teamId","formId","scheduleId","windowStart","dueAt","graceEndsAt","status","updatedAt")
        VALUES ('o1','t1','f-recurring','s-f-recurring', now(), now(), now(), 'COMPLETED', now())`);
      await tx.$executeRawUnsafe(`INSERT INTO "FormResponse" ("id","teamId","formId","versionId","submitterId","clientId","answers","occurrenceId")
        VALUES ('r1','t1','f-recurring','v-f-recurring','u1','c1','{}','o1')`);
    });
    // The new migration only adds columns and relaxes the one-schedule-per-form index.
    await ensureFormsSchema(client, legacy);
    await ensureFormsSchema(client, legacy);
    expect(await client.formSchedule.count()).toBe(3);
    expect(await client.formOccurrence.count()).toBe(1);
    expect(await client.formResponse.count()).toBe(1);
    expect((await client.formResponse.findUniqueOrThrow({ where: { id: "r1" } })).occurrenceId).toBe("o1");
    const migrated = await client.formSchedule.findMany({ orderBy: { id: "asc" } });
    expect(migrated.map((row) => [row.recurrence, row.name, row.reminderMinutes, row.cancelledAt])).toEqual([
      ["ONCE", null, null, null], ["ON_DEMAND", null, null, null], ["DAILY", null, null, null],
    ]);
    // A form can now hold several.
    await client.formSchedule.create({ data: { teamId: "t1", formId: "f-recurring", timezone: "UTC", recurrence: "WEEKLY", name: "Weekly" } });
    expect(await client.formSchedule.count({ where: { formId: "f-recurring" } })).toBe(2);
  } finally {
    await client.$disconnect();
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${legacy}" CASCADE`);
  }
}, 30_000);

test.skipIf(!database)("PostgreSQL: unchecked follow-up items create one corrective task per submitted response", async () => {
  await call(app, `${path}/settings`, "owner", "PUT", { enabled: true });
  const definition: FormDefinition = {
    title: "Closing", description: "",
    sections: [{ id: "s1", title: "Back", fields: [
      { id: "c1", type: "completion", label: "Lock the safe", helpText: "", required: false, followUpTask: true },
      { id: "c2", type: "completion", label: "Turn off lights", helpText: "", required: false },
      { id: "c3", type: "completion", label: "Set alarm", helpText: "", required: false, followUpTask: true },
    ] }],
  };
  const created = data<FormDraft>((await call(app, path, "owner", "POST", { definition })).body);
  const item = `${path}/${created.id}`;
  const v1 = data<FormPublished>((await call(app, `${item}/publish`, "owner", "POST", { revision: created.revision })).body);
  const send = (answers: Record<string, unknown>, clientId: string) => call(app, `${item}/responses`, "member", "POST", {
    versionId: v1.versionId, clientId, answers,
  });
  const tasks = () => prisma!.task.findMany({ where: { teamId: "team-a", title: { startsWith: "Follow up:" } }, orderBy: { title: "asc" } });

  const first = await Promise.all([send({ c1: true, c2: false }, "f-1"), send({ c1: true, c2: false }, "f-1")]);
  expect(first.map(({ status }) => status).sort()).toEqual([200, 201]);
  // Only the opted-in item left unchecked produces work, and a retry never duplicates it.
  const afterFirst = await tasks();
  expect(afterFirst.map((task) => task.title)).toEqual(["Follow up: Set alarm"]);
  expect(afterFirst[0]).toMatchObject({ kind: "location_task", momentumEligible: false, creatorId: "member", status: "todo" });
  expect((await send({ c1: true, c2: false }, "f-1")).status).toBe(200);
  expect(await tasks()).toHaveLength(1);
  expect(await prisma!.formFollowUp.count({ where: { teamId: "team-a", formId: created.id } })).toBe(1);

  // Fully done: no work. Another response with two misses: two tasks.
  expect((await send({ c1: true, c3: true }, "f-2")).status).toBe(201);
  expect(await tasks()).toHaveLength(1);
  expect((await send({}, "f-3")).status).toBe(201);
  expect((await tasks()).map((task) => task.title)).toEqual(["Follow up: Lock the safe", "Follow up: Set alarm", "Follow up: Set alarm"]);

  // Only completion items may ask for follow-up tasks.
  const bad = await call(app, path, "owner", "POST", { definition: { ...definition, kind: undefined, sections: [{ id: "s", title: "S", fields: [
    { id: "t", type: "short_text", label: "Name", helpText: "", required: false, followUpTask: true },
  ] }] } });
  expect(bad.status).toBe(201);
  expect((await call(app, `${path}/${data<FormDraft>(bad.body).id}/publish`, "owner", "POST", { revision: data<FormDraft>(bad.body).revision })).status).toBe(400);
}, 20_000);

test.skipIf(!database)("PostgreSQL: mixed forms, adaptive reporting and CSV export", async () => {
  await call(app, `${path}/settings`, "owner", "PUT", { enabled: true });
  const publishNew = async (definition: FormDefinition) => {
    const created = data<FormDraft>((await call(app, path, "owner", "POST", { definition })).body);
    const published = data<FormPublished>((await call(app, `${path}/${created.id}/publish`, "owner", "POST", { revision: created.revision })).body);
    return { item: `${path}/${created.id}`, id: created.id, versionId: published.versionId };
  };
  // Completion checkboxes mix freely with every other field type; scheduling is independent of both.
  const mixed = await publishNew({
    title: "Opening Procedures", description: "",
    sections: [{ id: "s1", title: "", fields: [
      { id: "c1", type: "completion", label: "Turn on equipment", helpText: "", required: true },
      { id: "ok", type: "yes_no", label: "Is all equipment operational?", helpText: "", required: false },
      { id: "notes", type: "short_text", label: "Observations", helpText: "", required: false },
    ] }],
  });
  const send = (form: { item: string; versionId: string }, user: string, clientId: string, answers: Record<string, unknown>, occurrenceId?: string) =>
    call(app, `${form.item}/responses`, user, "POST", { versionId: form.versionId, clientId, answers, ...(occurrenceId ? { occurrenceId } : {}) });
  expect((await send(mixed, "member", "m-0", { ok: true })).status).toBe(400);
  expect((await send(mixed, "member", "m-1", { c1: true, ok: false, notes: "=HYPERLINK(1)" })).status).toBe(201);
  expect((await send(mixed, "peer", "m-2", { c1: true, ok: true })).status).toBe(201);

  // Reporting is manager only and never invents a rate for an on-demand form.
  const analytics = data<{ totalResponses: number; recent: unknown[]; fields: { fieldId: string; yes?: number; no?: number }[] }>(
    (await call(app, `${mixed.item}/analytics`, "leader")).body,
  );
  expect(analytics.totalResponses).toBe(2);
  expect(analytics.recent).toHaveLength(2);
  expect(analytics.fields.find((field) => field.fieldId === "c1")).toMatchObject({ yes: 2, no: 0 });
  expect(analytics.fields.find((field) => field.fieldId === "ok")).toMatchObject({ yes: 1, no: 1 });
  for (const suffix of ["analytics", "execution", "responses.csv", "export"]) {
    expect((await call(app, `${mixed.item}/${suffix}`, "member")).status).toBe(403);
    expect((await call(app, `${secondPath}/${mixed.id}/${suffix}`, "owner")).status).toBe(404);
  }
  const onDemand = data<{ applicable: boolean; scheduled: number; onTimePct: number | null; completionPct: number | null }>(
    (await call(app, `${mixed.item}/execution`, "owner")).body,
  );
  expect(onDemand).toMatchObject({ applicable: false, scheduled: 0, onTimePct: null, completionPct: null });

  // CSV: one row per response, answers neutralised against spreadsheet formulas, nothing for members.
  const csv = await app.request(`${mixed.item}/responses.csv`, { headers: { "x-test-user": "owner" } });
  expect(csv.status).toBe(200);
  expect(csv.headers.get("content-type")).toContain("text/csv");
  const lines = (await csv.text()).trim().split("\r\n");
  expect(lines[0]).toBe("Submitted at,Submitted by,Scheduled,Turn on equipment,Is all equipment operational?,Is all equipment operational? (note),Observations");
  expect(lines).toHaveLength(3);
  expect(lines.join("\n")).toContain("'=HYPERLINK(1)");
  expect(lines.join("\n")).toContain("Completed,No");

  // A standard form with no completion fields can still run on a schedule.
  const plain = await publishNew({
    title: "Daily report", description: "",
    sections: [{ id: "s1", title: "", fields: [{ id: "n", type: "short_text", label: "Summary", helpText: "", required: true }] }],
  });
  const wholeDay = { startMinutes: 0, dueMinutes: 1439, graceMinutes: 0 };
  expect((await call(app, `${plain.item}/schedules`, "owner", "POST", { recurrence: "DAILY", timezone: "UTC", windows: [wholeDay] })).status).toBe(201);
  const library = data<{ scheduleCounts: Record<string, number> }>((await call(app, path, "owner")).body);
  expect(library.scheduleCounts[plain.id]).toBe(1);
  expect(library.scheduleCounts[mixed.id]).toBeUndefined();

  const rows = data<{ id: string; status: string }[]>((await call(app, `${path}/occurrences?formId=${plain.id}`, "member")).body);
  const open = rows.find((row) => row.status === "AVAILABLE")!;
  const before = data<{ scheduled: number; completed: number; onTimePct: number | null }>((await call(app, `${plain.item}/execution`, "owner")).body);
  expect(before.scheduled).toBeGreaterThan(0);
  expect(before.completed).toBe(0);
  // An on-demand response is not credit for the scheduled occurrence.
  expect((await send(plain, "member", "p-1", { n: "On demand" })).status).toBe(201);
  expect(data<{ completed: number }>((await call(app, `${plain.item}/execution`, "owner")).body).completed).toBe(0);
  expect((await send(plain, "member", "p-2", { n: "Scheduled" }, open.id)).status).toBe(201);
  expect((await send(plain, "peer", "p-3", { n: "Again" }, open.id)).status).toBe(409);
  const after = data<{ applicable: boolean; completed: number; completedLate: number; history: { status: string; responseId: string | null }[] }>(
    (await call(app, `${plain.item}/execution`, "owner")).body,
  );
  expect(after).toMatchObject({ applicable: true, completed: 1, completedLate: 0 });
  expect(after.history.find((row) => row.status === "COMPLETED")?.responseId).not.toBeNull();
}, 30_000);

test.skipIf(!database)("PostgreSQL: form-required tasks complete only via taskId-scoped submit", async () => {
  await call(app, `${path}/settings`, "owner", "PUT", { enabled: true });
  const definition: FormDefinition = {
    title: "Safety check",
    description: "",
    sections: [{
      id: "s1",
      title: "",
      fields: [{ id: "ok", type: "yes_no", label: "Safe?", helpText: "", required: true }],
    }],
  };
  const created = data<FormDraft>((await call(app, path, "owner", "POST", { definition })).body);
  const item = `${path}/${created.id}`;
  const published = data<FormPublished>((await call(app, `${item}/publish`, "owner", "POST", { revision: created.revision })).body);

  const seedTask = async (id: string, formId: string | null = created.id) => {
    await prisma!.$executeRawUnsafe(
      `INSERT INTO "Task" ("id","title","kind","momentumEligible","status","priority","isJoint","incognito","requiredFormId","updatedAt","teamId","creatorId")
       VALUES ($1,'Form task','workspace_task',false,'todo','medium',false,false,$2,now(),'team-a','owner')`,
      id,
      formId,
    );
    await prisma!.$executeRawUnsafe(
      `INSERT INTO "TaskAssignment" ("id","taskId","userId") VALUES ($1,$2,'member')`,
      `asg-${id}`,
      id,
    );
  };

  await seedTask("task-form-a");
  await seedTask("task-form-b");
  await seedTask("task-form-wrong", "other-form");

  const submit = (user: string, clientId: string, extra: Record<string, unknown> = {}) =>
    call(app, `${item}/responses`, user, "POST", {
      versionId: published.versionId,
      clientId,
      answers: { ok: true },
      ...extra,
    });

  // Library submit does not complete the task.
  expect((await submit("member", "lib-1")).status).toBe(201);
  const openA = await prisma!.task.findUnique({ where: { id: "task-form-a" }, select: { status: true, completedAt: true } });
  expect(openA).toMatchObject({ status: "todo", completedAt: null });

  // Wrong form / unknown task / mismatch rejected.
  expect(errors((await submit("member", "bad-1", { taskId: "missing-task" })).body)).toBe("NOT_FOUND");
  expect(errors((await submit("member", "bad-2", { taskId: "task-form-wrong" })).body)).toBe("FORM_TASK_MISMATCH");
  expect(errors((await submit("member", "bad-3", { taskId: "task-form-a", occurrenceId: "fake" })).body)).toBe("VALIDATION_ERROR");

  // Peer is not assigned — forbidden.
  expect((await submit("peer", "peer-1", { taskId: "task-form-a" })).status).toBe(403);

  // Completing with taskId marks that task done and binds the response.
  const done = await submit("member", "task-a-1", { taskId: "task-form-a" });
  expect(done.status).toBe(201);
  expect(data<FormResponse>(done.body).taskId).toBe("task-form-a");
  const completedA = await prisma!.task.findUnique({ where: { id: "task-form-a" }, select: { status: true, completedAt: true } });
  expect(completedA?.status).toBe("done");
  expect(completedA?.completedAt).not.toBeNull();

  // Idempotent retry does not reopen or double-write.
  const replay = await submit("member", "task-a-1", { taskId: "task-form-a" });
  expect(replay.status).toBe(200);
  expect(replay.body).toEqual(done.body);

  // Second client cannot complete the same task again.
  const second = await submit("member", "task-a-2", { taskId: "task-form-a" });
  expect(second.status).toBe(200);
  expect(data<FormResponse>(second.body).id).toBe(data<FormResponse>(done.body).id);

  // Sibling task still open until its own submission.
  const openB = await prisma!.task.findUnique({ where: { id: "task-form-b" }, select: { status: true } });
  expect(openB?.status).toBe("todo");
  expect((await submit("member", "task-b-1", { taskId: "task-form-b" })).status).toBe(201);
  expect((await prisma!.task.findUnique({ where: { id: "task-form-b" }, select: { status: true } }))?.status).toBe("done");
}, 20_000);
