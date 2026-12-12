import { Hono } from "hono";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { auth } from "../auth";
import { isHttpsUrl } from "../lib/discover-document";
import {
  DEFAULT_NETWORK_WELCOME_CONTENT,
  NETWORK_WELCOME_DESTINATIONS,
  NETWORK_WELCOME_DISPLAY,
  NETWORK_WELCOME_DURATIONS,
  contentFromConfig,
  ensureNetworkWelcomeConfig,
  normalizeWelcomeActions,
  parseDraftPayload,
} from "../lib/network-welcome";
import { adminGuard, auditStaffChanges, requireAbilityByMethod } from "../middleware/admin-guard";
import { prisma } from "../prisma";

type Variables = {
  user: typeof auth.$Infer.Session.user | null;
  session: typeof auth.$Infer.Session.session | null;
};

const optionalMedia = z
  .string()
  .trim()
  .max(2000)
  .nullable()
  .optional()
  .refine(
    (value) =>
      value == null ||
      value === "" ||
      isHttpsUrl(value) ||
      value.startsWith("http://localhost") ||
      value.startsWith("http://127.0.0.1"),
    "Media must be an https URL",
  );

const actionSchema = z.object({
  id: z.string().trim().min(1).max(40).optional(),
  label: z.string().trim().min(1).max(60),
  destinationType: z.enum(NETWORK_WELCOME_DESTINATIONS),
  destinationValue: z.string().trim().max(200).nullable().optional(),
  position: z.enum(["above", "below"]).optional(),
  linkMedia: z.boolean().optional(),
});

const contentBody = z.object({
  enabled: z.boolean().optional(),
  headline: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(500),
  mediaUrl: optionalMedia,
  mediaKind: z.enum(["image", "video"]).nullable().optional(),
  mediaAlt: z.string().trim().max(200).nullable().optional(),
  actions: z.array(actionSchema).max(3).optional(),
  displayBehavior: z.enum(NETWORK_WELCOME_DISPLAY).optional(),
  visibilityDuration: z.enum(NETWORK_WELCOME_DURATIONS).optional(),
  dismissible: z.boolean().optional(),
});

function bad(
  c: { json: (body: unknown, status?: number) => Response },
  message: string,
  status = 400,
) {
  return c.json({ error: { message } }, status);
}

function zodMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Check the welcome post fields and try again.";
  const path = issue.path.length ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}

function serializeConfig(row: Awaited<ReturnType<typeof ensureNetworkWelcomeConfig>>) {
  const published = contentFromConfig(row);
  const draft = parseDraftPayload(row.draftPayload) ?? published;
  const ctr =
    row.uniqueImpressionCount > 0
      ? Math.round((row.actionClickCount / row.uniqueImpressionCount) * 1000) /
        10
      : 0;
  return {
    kind: "network_welcome" as const,
    enabled: row.enabled,
    status: row.status,
    published,
    draft,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    publishedRevision: row.publishedRevision,
    updatedAt: row.updatedAt.toISOString(),
    analytics: {
      impressions: row.impressionCount,
      uniqueImpressions: row.uniqueImpressionCount,
      actionClicks: row.actionClickCount,
      dismissals: row.dismissCount,
      clickThroughRatePct: ctr,
    },
  };
}

function describeChange(method: string, path: string) {
  if (path.endsWith("/publish")) {
    return {
      action: "featured.network_welcome.publish",
      summary: "Published Network Welcome Post",
    };
  }
  if (path.endsWith("/preview")) {
    return {
      action: "featured.network_welcome.preview",
      summary: "Previewed Network Welcome Post",
    };
  }
  if (method === "PUT" || method === "PATCH") {
    return {
      action: "featured.network_welcome.save",
      summary: "Saved Network Welcome Post draft",
    };
  }
  return {
    action: "featured.network_welcome.view",
    summary: "Viewed Featured Content",
  };
}

const adminFeaturedContentRouter = new Hono<{ Variables: Variables }>();
adminFeaturedContentRouter.use("*", adminGuard);
adminFeaturedContentRouter.use("*", requireAbilityByMethod("content.view", "content.edit"));
adminFeaturedContentRouter.use("*", auditStaffChanges("featured", describeChange));

/** Catalog of featured content types (extensible). */
adminFeaturedContentRouter.get("/", async (c) => {
  const config = await ensureNetworkWelcomeConfig(prisma);
  return c.json({
    data: {
      items: [
        {
          kind: "network_welcome",
          title: "Network Welcome Post",
          description:
            "Automatically show a branded welcome post to new Network users.",
          enabled: config.enabled,
          status: config.status,
          updatedAt: config.updatedAt.toISOString(),
        },
      ],
    },
  });
});

adminFeaturedContentRouter.get("/network-welcome", async (c) => {
  const config = await ensureNetworkWelcomeConfig(prisma);
  return c.json({ data: serializeConfig(config) });
});

adminFeaturedContentRouter.put("/network-welcome", async (c) => {
  const user = c.get("user")!;
  const raw = await c.req.json().catch(() => null);
  const parsed = contentBody.safeParse(raw);
  if (!parsed.success) return bad(c, zodMessage(parsed.error));

  const body = parsed.data;
  const actions = normalizeWelcomeActions(body.actions ?? []);
  const mediaUrl = body.mediaUrl?.trim() || null;
  const mediaKind = mediaUrl
    ? body.mediaKind === "video"
      ? "video"
      : "image"
    : null;

  const draft = {
    headline: body.headline,
    body: body.body,
    mediaUrl,
    mediaKind,
    mediaAlt: body.mediaAlt?.trim() || null,
    actions,
    displayBehavior: body.displayBehavior ?? "natural",
    visibilityDuration: body.visibilityDuration ?? "7d",
    dismissible: body.dismissible !== false,
  };

  await ensureNetworkWelcomeConfig(prisma);
  const updated = await prisma.networkWelcomeConfig.update({
    where: { id: "default" },
    data: {
      enabled: body.enabled,
      draftPayload: draft as unknown as Prisma.InputJsonValue,
      // Keep live fields in sync when still draft so preview matches.
      headline: draft.headline,
      body: draft.body,
      mediaUrl: draft.mediaUrl,
      mediaKind: draft.mediaKind,
      mediaAlt: draft.mediaAlt,
      actions: draft.actions as unknown as Prisma.InputJsonValue,
      displayBehavior: draft.displayBehavior,
      visibilityDuration: draft.visibilityDuration,
      dismissible: draft.dismissible,
      updatedById: user.id,
    },
  });

  return c.json({ data: serializeConfig(updated) });
});

adminFeaturedContentRouter.post("/network-welcome/publish", async (c) => {
  const user = c.get("user")!;
  const config = await ensureNetworkWelcomeConfig(prisma);
  const draft =
    parseDraftPayload(config.draftPayload) ?? contentFromConfig(config);

  if (!draft.headline.trim() || !draft.body.trim()) {
    return bad(c, "Add a headline and body before publishing.");
  }

  const updated = await prisma.networkWelcomeConfig.update({
    where: { id: "default" },
    data: {
      enabled: true,
      status: "published",
      headline: draft.headline,
      body: draft.body,
      mediaUrl: draft.mediaUrl,
      mediaKind: draft.mediaKind,
      mediaAlt: draft.mediaAlt,
      actions: draft.actions as unknown as Prisma.InputJsonValue,
      displayBehavior: draft.displayBehavior,
      visibilityDuration: draft.visibilityDuration,
      dismissible: draft.dismissible,
      draftPayload: draft as unknown as Prisma.InputJsonValue,
      publishedAt: new Date(),
      publishedRevision: { increment: 1 },
      updatedById: user.id,
    },
  });

  return c.json({ data: serializeConfig(updated) });
});

adminFeaturedContentRouter.post("/network-welcome/disable", async (c) => {
  const user = c.get("user")!;
  await ensureNetworkWelcomeConfig(prisma);
  const updated = await prisma.networkWelcomeConfig.update({
    where: { id: "default" },
    data: { enabled: false, updatedById: user.id },
  });
  return c.json({ data: serializeConfig(updated) });
});

adminFeaturedContentRouter.get("/network-welcome/defaults", async (c) => {
  return c.json({ data: DEFAULT_NETWORK_WELCOME_CONTENT });
});

export { adminFeaturedContentRouter };
