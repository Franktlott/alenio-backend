import { Hono } from "hono";
import { prisma } from "../prisma";
import { auth } from "../auth";
import { authGuard } from "../middleware/auth-guard";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { workspaceAudienceFields } from "../lib/activity-audience";
import {
  deletePostMediaFromActivityMetadata,
  parseOwnedStorageObjectFromUrl,
} from "../lib/firebase-storage";
import { isOwnedPostMediaUploadPath } from "../lib/network-updates-policy";
import { canModerateWorkspaceContent } from "../lib/workspace-role-policy";
import {
  activityVisibleToTeam,
  parseActivityMetadata,
  personalCelebrationBelongsToTeam,
} from "../lib/workspace-activity-feed";
import {
  activityVisibleOnOverview,
  collectOverviewEventIds,
  isOverviewRecentUpdateType,
  OVERVIEW_RECENT_UPDATE_TYPES,
  parseActivityTypesQuery,
} from "../lib/workspace-recent-updates";
function parseEventAssigneeIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const ids = (parsed as { assigneeIds?: unknown }).assigneeIds;
      return Array.isArray(ids)
        ? ids.filter((id): id is string => typeof id === "string")
        : [];
    }
  } catch {
    // Ignore malformed legacy data
  }
  return [];
}

type Variables = {
  user: typeof auth.$Infer.Session.user | null;
  session: typeof auth.$Infer.Session.session | null;
};

const activityRouter = new Hono<{ Variables: Variables }>();

const ACTIVITY_FEED_DAYS = 14;
const ACTIVITY_PAGE_SIZE = 12;
const ACTIVITY_PAGE_MAX = 25;

const activityFeedQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(ACTIVITY_PAGE_MAX).optional(),
  cursor: z.string().optional(),
  /** `overview` = high-signal Recent Updates allowlist + visibility filters. */
  surface: z.enum(["overview"]).optional(),
  /** Comma-separated TeamActivity.type values. */
  types: z.string().optional(),
});

type ActivityFeedCursor = { createdAt: string; id: string };

function encodeActivityCursor(value: ActivityFeedCursor): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function decodeActivityCursor(
  value: string | undefined,
): ActivityFeedCursor | null | undefined {
  if (!value) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as ActivityFeedCursor;
    const date = new Date(parsed.createdAt);
    if (!parsed.id || !Number.isFinite(date.getTime())) return undefined;
    return { createdAt: date.toISOString(), id: parsed.id };
  } catch {
    return undefined;
  }
}

activityRouter.use("*", authGuard);

const activityInclude = {
  user: { select: { id: true, name: true, image: true } },
  reactions: {
    include: { user: { select: { id: true, name: true } } },
  },
  _count: { select: { comments: true } },
} as const;

type ReactionRow = { emoji: string; userId: string; user: { id: string; name: string } };

function mapReactions(reactions: ReactionRow[]) {
  return reactions.reduce(
    (
      acc: Record<
        string,
        { count: number; userIds: string[]; users: { id: string; name: string }[] }
      >,
      r,
    ) => {
      if (!acc[r.emoji]) acc[r.emoji] = { count: 0, userIds: [], users: [] };
      acc[r.emoji]!.count++;
      acc[r.emoji]!.userIds.push(r.userId);
      acc[r.emoji]!.users.push({ id: r.user.id, name: r.user.name });
      return acc;
    },
    {},
  );
}

function serializeActivity(
  activity: {
    id: string;
    type: string;
    metadata: string | null;
    createdAt: Date;
    user: { id: string; name: string; image: string | null } | null;
    reactions: ReactionRow[];
    _count: { comments: number };
  },
  teamId: string,
) {
  return {
    id: activity.id,
    teamId,
    type: activity.type,
    createdAt: activity.createdAt,
    metadata: activity.metadata ? JSON.parse(activity.metadata) : null,
    user: activity.user,
    reactions: mapReactions(activity.reactions),
    commentCount: activity._count.comments,
  };
}

type ActivityAccess =
  | {
      ok: true;
      membership: { role: string };
      activity: {
        id: string;
        teamId: string | null;
        type: string;
        userId: string | null;
        metadata: string | null;
      };
    }
  | { ok: false; status: 403 | 404; code: "FORBIDDEN" | "NOT_FOUND"; message: string };

/**
 * One gate for every per-activity route. Membership alone is not enough: the
 * feed also surfaces personal celebrations that carry no teamId, and without
 * this check any member could react to or comment on an unrelated activity id.
 */
async function loadActivityForTeam(
  userId: string,
  teamId: string,
  activityId: string,
): Promise<ActivityAccess> {
  const [membership, activity] = await Promise.all([
    prisma.teamMember.findUnique({
      where: { userId_teamId: { userId, teamId } },
    }),
    prisma.teamActivity.findUnique({ where: { id: activityId } }),
  ]);

  if (!membership) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Not a team member",
    };
  }
  if (!activity) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Activity not found",
    };
  }

  let visible = activity.teamId === teamId;
  if (!visible) {
    const members = await prisma.teamMember.findMany({
      where: { teamId },
      select: { userId: true },
    });
    visible = activityVisibleToTeam({
      activity,
      teamId,
      memberIds: new Set(members.map((member) => member.userId)),
    });
  }
  if (!visible) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Activity not found",
    };
  }

  return { ok: true, membership, activity };
}

activityRouter.get(
  "/:teamId/activity",
  zValidator("query", activityFeedQuerySchema),
  async (c) => {
    const user = c.get("user")!;
    const { teamId } = c.req.param();
    const paginated =
      c.req.query("limit") != null || c.req.query("cursor") != null;
    const {
      limit = ACTIVITY_PAGE_SIZE,
      cursor: rawCursor,
      surface,
      types: typesRaw,
    } = c.req.valid("query");
    const cursor = decodeActivityCursor(rawCursor);
    if (cursor === undefined) {
      return c.json(
        { error: { message: "Invalid cursor", code: "VALIDATION_ERROR" } },
        400,
      );
    }

    const membership = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: user.id, teamId } },
    });
    if (!membership) {
      return c.json(
        { error: { message: "Not a team member", code: "FORBIDDEN" } },
        403,
      );
    }

    const overviewSurface = surface === "overview";
    const requestedTypes = overviewSurface
      ? [...OVERVIEW_RECENT_UPDATE_TYPES]
      : parseActivityTypesQuery(typesRaw);
    const typeFilter =
      requestedTypes && requestedTypes.length > 0
        ? { type: { in: requestedTypes } }
        : {};

    const feedStart = new Date(
      Date.now() - ACTIVITY_FEED_DAYS * 24 * 60 * 60 * 1000,
    );
    const cursorDate = cursor ? new Date(cursor.createdAt) : null;
    const cursorBoundary =
      paginated && cursorDate && cursor
        ? {
            OR: [
              { createdAt: { lt: cursorDate } },
              { createdAt: cursorDate, id: { lt: cursor.id } },
            ],
          }
        : {};
    const members = await prisma.teamMember.findMany({
      where: { teamId },
      select: { userId: true },
    });
    const memberIds = members.map((member) => member.userId);
    const memberIdSet = new Set(memberIds);

    // Overview visibility can drop rows; overfetch then trim.
    const fetchTake = overviewSurface
      ? Math.min(100, Math.max(limit + 1, limit * 8))
      : paginated
        ? limit + 1
        : 100;

    const includePersonalCelebrations =
      !requestedTypes ||
      requestedTypes.includes("celebration") ||
      overviewSurface;

    const [teamActivities, personalCelebrations] = await Promise.all([
      prisma.teamActivity.findMany({
        where: {
          teamId,
          createdAt: { gte: feedStart },
          ...typeFilter,
          ...cursorBoundary,
        },
        include: activityInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: fetchTake,
      }),
      !includePersonalCelebrations || memberIds.length === 0
        ? Promise.resolve([])
        : prisma.teamActivity.findMany({
            where: {
              teamId: null,
              type: "celebration",
              userId: { in: memberIds },
              createdAt: { gte: feedStart },
              ...cursorBoundary,
            },
            include: activityInclude,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            // Recognition metadata needs an in-memory membership check, so
            // overfetch a bounded window rather than loading the full feed.
            take: paginated ? Math.min(100, (limit + 1) * 4) : 100,
          }),
    ]);

    const extras = personalCelebrations.filter((activity) =>
      personalCelebrationBelongsToTeam({
        actorUserId: activity.userId,
        metadata: parseActivityMetadata(activity.metadata),
        memberIds: memberIdSet,
      }),
    );

    const byId = new Map<string, (typeof teamActivities)[number]>();
    for (const activity of [...teamActivities, ...extras]) {
      byId.set(activity.id, activity);
    }
    let activities = [...byId.values()].sort(
      (left, right) =>
        right.createdAt.getTime() - left.createdAt.getTime() ||
        right.id.localeCompare(left.id),
    );

    if (overviewSurface) {
      const eventIds = collectOverviewEventIds(activities);
      const events =
        eventIds.length === 0
          ? []
          : await prisma.calendarEvent.findMany({
              where: { teamId, id: { in: eventIds } },
              select: {
                id: true,
                isHidden: true,
                approvalStatus: true,
                createdById: true,
                isVideoMeeting: true,
                isOneOnOne: true,
                reminderMinutes: true,
              },
            });
      const eventsById = new Map(
        events.map((event) => [
          event.id,
          {
            isHidden: event.isHidden,
            approvalStatus: event.approvalStatus,
            createdById: event.createdById,
            isVideoMeeting: event.isVideoMeeting,
            isOneOnOne: event.isOneOnOne,
            assigneeIds: parseEventAssigneeIds(event.reminderMinutes),
          },
        ]),
      );
      const visibilityCtx = {
        viewerUserId: user.id,
        viewerRole: membership.role,
        eventsById,
      };
      activities = activities.filter(
        (activity) =>
          isOverviewRecentUpdateType(activity.type) &&
          activityVisibleOnOverview(activity, visibilityCtx),
      );
    }

    activities = activities.slice(0, 100);

    // Preserve the original array response for older clients.
    if (!paginated) {
      return c.json({
        data: activities.map((activity) => serializeActivity(activity, teamId)),
      });
    }

    const cursorTime = cursor ? new Date(cursor.createdAt).getTime() : null;
    const eligible = cursor
      ? activities.filter((activity) => {
          const time = activity.createdAt.getTime();
          return (
            time < cursorTime! ||
            (time === cursorTime && activity.id.localeCompare(cursor.id) < 0)
          );
        })
      : activities;
    const page = eligible.slice(0, limit + 1);
    const hasMore = page.length > limit;
    if (hasMore) page.pop();
    const last = page.at(-1);

    return c.json({
      data: {
        items: page.map((activity) => serializeActivity(activity, teamId)),
        nextCursor:
          hasMore && last
            ? encodeActivityCursor({
                createdAt: last.createdAt.toISOString(),
                id: last.id,
              })
            : null,
      },
    });
  },
);

/** One post, for the detail screen and for deep links into a thread. */
activityRouter.get("/:teamId/activity/:activityId", async (c) => {
  const user = c.get("user")!;
  const { teamId, activityId } = c.req.param();

  const access = await loadActivityForTeam(user.id, teamId, activityId);
  if (!access.ok) {
    return c.json(
      { error: { message: access.message, code: access.code } },
      access.status,
    );
  }

  const activity = await prisma.teamActivity.findUnique({
    where: { id: activityId },
    include: activityInclude,
  });
  if (!activity) {
    return c.json(
      { error: { message: "Activity not found", code: "NOT_FOUND" } },
      404,
    );
  }

  return c.json({ data: serializeActivity(activity, teamId) });
});

activityRouter.post(
  "/:teamId/activity/celebrate",
  zValidator("json", z.object({
    targetUserId: z.string(),
    celebrationType: z.string(),
    message: z.string().max(300).optional(),
  })),
  async (c) => {
    const user = c.get("user")!;
    const { teamId } = c.req.param();
    const { targetUserId, celebrationType, message } = c.req.valid("json");

    const [membership, targetMember] = await Promise.all([
      prisma.teamMember.findUnique({ where: { userId_teamId: { userId: user.id, teamId } } }),
      prisma.teamMember.findUnique({
        where: { userId_teamId: { userId: targetUserId, teamId } },
        include: { user: { select: { id: true, name: true, image: true } } },
      }),
    ]);
    if (!membership) return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);
    if (!targetMember) return c.json({ error: { message: "Target not a team member", code: "NOT_FOUND" } }, 404);

    const activity = await prisma.teamActivity.create({
      data: {
        teamId,
        userId: user.id,
        type: "celebration",
        ...workspaceAudienceFields(teamId),
        metadata: JSON.stringify({
          targetUserId,
          targetName: targetMember.user.name,
          targetUserImage: targetMember.user.image ?? null,
          celebrationType,
          message: message?.trim() || null,
        }),
      },
    });

    return c.json({ data: { id: activity.id } }, 201);
  }
);

const POST_BODY_MAX = 2000;

/** A member sharing something with the workspace: text, a photo, or both. */
activityRouter.post(
  "/:teamId/activity/posts",
  zValidator(
    "json",
    z
      .object({
        body: z.string().trim().max(POST_BODY_MAX).optional(),
        imageUrl: z.string().url().optional(),
        imageWidth: z.number().int().positive().optional(),
        imageHeight: z.number().int().positive().optional(),
        mediaType: z.enum(["image", "video"]).optional(),
      })
      .refine((value) => !!value.body || !!value.imageUrl, {
        message: "Add a message or media",
      })
      .refine((value) => !value.mediaType || !!value.imageUrl, {
        message: "Media type requires an uploaded file",
      }),
  ),
  async (c) => {
    const user = c.get("user")!;
    const { teamId } = c.req.param();
    const { body, imageUrl, imageWidth, imageHeight, mediaType } =
      c.req.valid("json");

    const membership = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: user.id, teamId } },
    });
    if (!membership) {
      return c.json(
        { error: { message: "Not a team member", code: "FORBIDDEN" } },
        403,
      );
    }

    if (imageUrl) {
      const object = parseOwnedStorageObjectFromUrl(imageUrl);
      if (!object || !isOwnedPostMediaUploadPath(user.id, object.objectPath)) {
        return c.json(
          {
            error: {
              message: "Upload the photo or video before adding it.",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
    }

    const activity = await prisma.teamActivity.create({
      data: {
        teamId,
        userId: user.id,
        type: "post",
        ...workspaceAudienceFields(teamId),
        metadata: JSON.stringify({
          body: body?.trim() || null,
          imageUrl: imageUrl ?? null,
          imageWidth: imageWidth ?? null,
          imageHeight: imageHeight ?? null,
          mediaType: imageUrl ? (mediaType ?? "image") : null,
        }),
      },
      include: activityInclude,
    });

    return c.json({ data: serializeActivity(activity, teamId) }, 201);
  },
);

activityRouter.post(
  "/:teamId/activity/:activityId/react",
  zValidator("json", z.object({ emoji: z.string() })),
  async (c) => {
    const user = c.get("user")!;
    const { teamId, activityId } = c.req.param();
    const { emoji } = c.req.valid("json");

    const access = await loadActivityForTeam(user.id, teamId, activityId);
    if (!access.ok) {
      return c.json(
        { error: { message: access.message, code: access.code } },
        access.status,
      );
    }

    // Find any existing reaction from this user on this activity (one reaction per user max)
    const existingAny = await prisma.teamActivityReaction.findFirst({
      where: { activityId, userId: user.id },
    });

    if (existingAny) {
      // Always remove the existing reaction first
      await prisma.teamActivityReaction.delete({ where: { id: existingAny.id } });
      if (existingAny.emoji !== emoji) {
        // Different emoji → swap in the new one
        await prisma.teamActivityReaction.create({ data: { emoji, userId: user.id, activityId } });
        return c.json({ data: { toggled: true } });
      }
      // Same emoji → just removed (toggle off)
      return c.json({ data: { toggled: false } });
    }

    await prisma.teamActivityReaction.create({ data: { emoji, userId: user.id, activityId } });
    return c.json({ data: { toggled: true } });
  }
);

activityRouter.delete("/:teamId/activity/:activityId", async (c) => {
  const user = c.get("user")!;
  const { teamId, activityId } = c.req.param();

  const access = await loadActivityForTeam(user.id, teamId, activityId);
  if (!access.ok) {
    return c.json(
      { error: { message: access.message, code: access.code } },
      access.status,
    );
  }
  const { activity, membership } = access;

  if (activity.type !== "celebration" && activity.type !== "post") {
    return c.json(
      {
        error: {
          message: "Only posts and celebrations can be deleted",
          code: "FORBIDDEN",
        },
      },
      403,
    );
  }

  const isCreator = activity.userId === user.id;
  const canModerate = canModerateWorkspaceContent(membership.role);
  if (!isCreator && !canModerate) {
    return c.json({ error: { message: "Forbidden", code: "FORBIDDEN" } }, 403);
  }

  if (activity.type === "post") {
    await deletePostMediaFromActivityMetadata(activity.metadata);
  }
  await prisma.teamActivity.delete({ where: { id: activityId } });
  return c.body(null, 204);
});

const COMMENT_MAX_LENGTH = 1000;

const commentInclude = {
  user: { select: { id: true, name: true, image: true } },
  reactions: {
    include: { user: { select: { id: true, name: true } } },
  },
} as const;

type CommentRow = {
  id: string;
  body: string;
  createdAt: Date;
  userId: string;
  parentId: string | null;
  user: { id: string; name: string; image: string | null };
  reactions: ReactionRow[];
};

function serializeComment(comment: CommentRow, viewerId: string) {
  return {
    id: comment.id,
    body: comment.body,
    createdAt: comment.createdAt,
    parentId: comment.parentId,
    author: comment.user,
    canDelete: comment.userId === viewerId,
    reactions: mapReactions(comment.reactions),
  };
}

activityRouter.get("/:teamId/activity/:activityId/comments", async (c) => {
  const user = c.get("user")!;
  const { teamId, activityId } = c.req.param();

  const access = await loadActivityForTeam(user.id, teamId, activityId);
  if (!access.ok) {
    return c.json(
      { error: { message: access.message, code: access.code } },
      access.status,
    );
  }

  const comments = await prisma.teamActivityComment.findMany({
    where: { activityId },
    include: commentInclude,
    orderBy: { createdAt: "asc" },
    take: 400,
  });

  return c.json({
    data: comments.map((comment) => serializeComment(comment, user.id)),
  });
});

activityRouter.post(
  "/:teamId/activity/:activityId/comments",
  zValidator(
    "json",
    z.object({
      body: z.string().trim().min(1).max(COMMENT_MAX_LENGTH),
      parentId: z.string().optional(),
    }),
  ),
  async (c) => {
    const user = c.get("user")!;
    const { teamId, activityId } = c.req.param();
    const { body, parentId } = c.req.valid("json");

    const access = await loadActivityForTeam(user.id, teamId, activityId);
    if (!access.ok) {
      return c.json(
        { error: { message: access.message, code: access.code } },
        access.status,
      );
    }

    // Keep threads one level deep: replying to a reply attaches to its parent.
    let resolvedParentId: string | null = null;
    if (parentId) {
      const parent = await prisma.teamActivityComment.findUnique({
        where: { id: parentId },
        select: { id: true, activityId: true, parentId: true },
      });
      if (!parent || parent.activityId !== activityId) {
        return c.json(
          { error: { message: "Comment not found", code: "NOT_FOUND" } },
          404,
        );
      }
      resolvedParentId = parent.parentId ?? parent.id;
    }

    const comment = await prisma.teamActivityComment.create({
      data: {
        activityId,
        userId: user.id,
        body: body.trim(),
        parentId: resolvedParentId,
      },
      include: commentInclude,
    });

    return c.json({ data: serializeComment(comment, user.id) }, 201);
  },
);

/** Toggles the viewer's emoji on a comment, same rules as reacting to a post. */
activityRouter.post(
  "/:teamId/activity/:activityId/comments/:commentId/react",
  zValidator("json", z.object({ emoji: z.string().min(1).max(24) })),
  async (c) => {
    const user = c.get("user")!;
    const { teamId, activityId, commentId } = c.req.param();
    const { emoji } = c.req.valid("json");

    const access = await loadActivityForTeam(user.id, teamId, activityId);
    if (!access.ok) {
      return c.json(
        { error: { message: access.message, code: access.code } },
        access.status,
      );
    }

    const comment = await prisma.teamActivityComment.findUnique({
      where: { id: commentId },
      select: { id: true, activityId: true },
    });
    if (!comment || comment.activityId !== activityId) {
      return c.json(
        { error: { message: "Comment not found", code: "NOT_FOUND" } },
        404,
      );
    }

    const existing = await prisma.teamActivityCommentReaction.findUnique({
      where: {
        commentId_userId_emoji: { commentId, userId: user.id, emoji },
      },
    });

    if (existing) {
      await prisma.teamActivityCommentReaction.delete({
        where: { id: existing.id },
      });
    } else {
      // One reaction per person: swap whatever they had for the new emoji.
      await prisma.teamActivityCommentReaction.deleteMany({
        where: { commentId, userId: user.id },
      });
      await prisma.teamActivityCommentReaction.create({
        data: { commentId, userId: user.id, emoji },
      });
    }

    const updated = await prisma.teamActivityComment.findUnique({
      where: { id: commentId },
      include: commentInclude,
    });

    return c.json({
      data: updated ? serializeComment(updated, user.id) : null,
    });
  },
);

activityRouter.delete(
  "/:teamId/activity/:activityId/comments/:commentId",
  async (c) => {
    const user = c.get("user")!;
    const { teamId, activityId, commentId } = c.req.param();

    const access = await loadActivityForTeam(user.id, teamId, activityId);
    if (!access.ok) {
      return c.json(
        { error: { message: access.message, code: access.code } },
        access.status,
      );
    }

    const comment = await prisma.teamActivityComment.findUnique({
      where: { id: commentId },
    });
    if (!comment || comment.activityId !== activityId) {
      return c.json(
        { error: { message: "Comment not found", code: "NOT_FOUND" } },
        404,
      );
    }
    if (comment.userId !== user.id) {
      return c.json({ error: { message: "Forbidden", code: "FORBIDDEN" } }, 403);
    }

    await prisma.teamActivityComment.delete({ where: { id: commentId } });
    return c.body(null, 204);
  },
);

const RECOGNITION_TYPE_KEYS = [
  "leadership",
  "customer_service",
  "teamwork",
  "operational_excellence",
  "beyond",
] as const;

type RecognitionTypeKey = (typeof RECOGNITION_TYPE_KEYS)[number];

function isRecognitionTypeKey(value: string): value is RecognitionTypeKey {
  return (RECOGNITION_TYPE_KEYS as readonly string[]).includes(value);
}

/** Map Chat Activity celebration keys onto Recognition’s five types for analytics. */
function normalizeRecognitionType(value: string): RecognitionTypeKey | "other" {
  if (isRecognitionTypeKey(value)) return value;
  const legacy: Record<string, RecognitionTypeKey> = {
    beyond: "beyond",
    teamplayer: "teamwork",
    mvp: "leadership",
    rockstar: "leadership",
    clutch: "leadership",
    onfire: "beyond",
    shoutout: "customer_service",
    grateful: "teamwork",
    bigbrain: "operational_excellence",
    milestone: "leadership",
  };
  return legacy[value] ?? "other";
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1, 0, 0, 0, 0);
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

activityRouter.get("/:teamId/recognitions", async (c) => {
  const user = c.get("user")!;
  const { teamId } = c.req.param();
  const range = (c.req.query("range") ?? "month").toLowerCase();
  const typeFilter = c.req.query("type")?.trim() || null;
  const limitRaw = Number(c.req.query("limit") ?? "20");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 50) : 20;
  const cursor = c.req.query("cursor")?.trim() || null;

  const membership = await prisma.teamMember.findUnique({
    where: { userId_teamId: { userId: user.id, teamId } },
  });
  if (!membership) {
    return c.json({ error: { message: "Not a team member", code: "FORBIDDEN" } }, 403);
  }

  const ownerMember = await prisma.teamMember.findFirst({
    where: { teamId, role: "owner" },
    include: { user: { select: { id: true, name: true, email: true, image: true } } },
  });

  const now = new Date();
  const thisMonthStart = startOfMonth(now);
  const lastMonthStart = addMonths(thisMonthStart, -1);
  const nextMonthStart = addMonths(thisMonthStart, 1);
  const last30Start = daysAgo(30);
  const prior30Start = daysAgo(60);

  const oldestNeeded = daysAgo(400);
  const celebrations = await prisma.teamActivity.findMany({
    where: {
      teamId,
      type: "celebration",
      createdAt: { gte: oldestNeeded },
    },
    include: {
      user: { select: { id: true, name: true, email: true, image: true } },
      reactions: {
        include: { user: { select: { id: true, name: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });

  type ParsedCelebration = {
    id: string;
    createdAt: Date;
    giver: { id: string; name: string | null; email: string | null; image: string | null } | null;
    targetUserId: string | null;
    targetName: string | null;
    targetUserImage: string | null;
    celebrationType: string;
    message: string | null;
    reactions: Record<string, { count: number; userIds: string[]; users: { id: string; name: string | null }[] }>;
  };

  const parsed: ParsedCelebration[] = celebrations.map((a) => {
    const meta = parseActivityMetadata(a.metadata);
    const celebrationType =
      typeof meta?.celebrationType === "string" && meta.celebrationType.trim()
        ? meta.celebrationType.trim()
        : "other";
    return {
      id: a.id,
      createdAt: a.createdAt,
      giver: a.user,
      targetUserId: typeof meta?.targetUserId === "string" ? meta.targetUserId : null,
      targetName: typeof meta?.targetName === "string" ? meta.targetName : null,
      targetUserImage: typeof meta?.targetUserImage === "string" ? meta.targetUserImage : null,
      celebrationType,
      message: typeof meta?.message === "string" ? meta.message : null,
      reactions: a.reactions.reduce(
        (
          acc: Record<string, { count: number; userIds: string[]; users: { id: string; name: string | null }[] }>,
          r,
        ) => {
          if (!acc[r.emoji]) acc[r.emoji] = { count: 0, userIds: [], users: [] };
          acc[r.emoji]!.count++;
          acc[r.emoji]!.userIds.push(r.userId);
          acc[r.emoji]!.users.push({ id: r.user.id, name: r.user.name });
          return acc;
        },
        {},
      ),
    };
  });

  const inRange = (item: ParsedCelebration, start: Date, endExclusive?: Date) => {
    if (item.createdAt < start) return false;
    if (endExclusive && item.createdAt >= endExclusive) return false;
    return true;
  };

  const thisMonth = parsed.filter((p) => inRange(p, thisMonthStart, nextMonthStart));
  const lastMonth = parsed.filter((p) => inRange(p, lastMonthStart, thisMonthStart));
  const last30 = parsed.filter((p) => inRange(p, last30Start));
  const prior30 = parsed.filter((p) => inRange(p, prior30Start, last30Start));

  const uniqueTargets = (items: ParsedCelebration[]) =>
    new Set(items.map((i) => i.targetUserId).filter(Boolean)).size;

  const giverCounts = (items: ParsedCelebration[]) => {
    const map = new Map<
      string,
      { userId: string; name: string | null; image: string | null; count: number }
    >();
    for (const item of items) {
      if (!item.giver?.id) continue;
      const existing = map.get(item.giver.id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.giver.id, {
          userId: item.giver.id,
          name: item.giver.name,
          image: item.giver.image,
          count: 1,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || (a.name ?? "").localeCompare(b.name ?? ""));
  };

  const monthGivers = giverCounts(thisMonth);
  const topRecognizer = monthGivers[0] ?? null;

  const breakdownSource =
    range === "30d" ? last30 : range === "all" ? parsed : thisMonth;

  const breakdownCounts: Record<RecognitionTypeKey | "other", number> = {
    leadership: 0,
    customer_service: 0,
    teamwork: 0,
    operational_excellence: 0,
    beyond: 0,
    other: 0,
  };
  for (const item of breakdownSource) {
    const key = normalizeRecognitionType(item.celebrationType);
    breakdownCounts[key] += 1;
  }

  let feedSource =
    range === "30d" ? last30 : range === "all" ? parsed : thisMonth;
  if (typeFilter && typeFilter !== "all") {
    if (typeFilter === "other") {
      feedSource = feedSource.filter((i) => normalizeRecognitionType(i.celebrationType) === "other");
    } else {
      feedSource = feedSource.filter(
        (i) =>
          i.celebrationType === typeFilter ||
          normalizeRecognitionType(i.celebrationType) === typeFilter,
      );
    }
  }

  let startIndex = 0;
  if (cursor) {
    const idx = feedSource.findIndex((i) => i.id === cursor);
    startIndex = idx >= 0 ? idx + 1 : 0;
  }
  const pageItems = feedSource.slice(startIndex, startIndex + limit);
  const nextCursor =
    startIndex + limit < feedSource.length ? pageItems[pageItems.length - 1]?.id ?? null : null;

  const topRecognizersSource =
    range === "30d" ? giverCounts(last30) : range === "all" ? giverCounts(parsed) : monthGivers;

  return c.json({
    data: {
      owner: ownerMember
        ? {
            id: ownerMember.user.id,
            name: ownerMember.user.name,
            email: ownerMember.user.email,
            image: ownerMember.user.image,
          }
        : null,
      kpis: {
        recognitionsGivenThisMonth: thisMonth.length,
        recognitionsGivenLastMonth: lastMonth.length,
        recognitionsGivenChangePct: percentChange(thisMonth.length, lastMonth.length),
        teamMembersRecognizedThisMonth: uniqueTargets(thisMonth),
        totalLast30Days: last30.length,
        totalPrior30Days: prior30.length,
        totalChangePct: percentChange(last30.length, prior30.length),
        topRecognizer: topRecognizer
          ? {
              userId: topRecognizer.userId,
              name: topRecognizer.name,
              image: topRecognizer.image,
              count: topRecognizer.count,
              isCurrentUser: topRecognizer.userId === user.id,
            }
          : null,
      },
      breakdown: [
        ...RECOGNITION_TYPE_KEYS.map((key) => ({
          key,
          count: breakdownCounts[key],
        })),
        { key: "other" as const, count: breakdownCounts.other },
      ],
      topRecognizers: topRecognizersSource.slice(0, 10).map((row, index) => ({
        rank: index + 1,
        userId: row.userId,
        name: row.name,
        image: row.image,
        count: row.count,
        isCurrentUser: row.userId === user.id,
      })),
      items: pageItems.map((item) => ({
        id: item.id,
        createdAt: item.createdAt.toISOString(),
        celebrationType: item.celebrationType,
        message: item.message,
        giver: item.giver
          ? {
              id: item.giver.id,
              name: item.giver.name,
              image: item.giver.image,
            }
          : null,
        target: {
          id: item.targetUserId,
          name: item.targetName,
          image: item.targetUserImage,
        },
        reactions: item.reactions,
        visibility: "public" as const,
      })),
      nextCursor,
      range,
      typeFilter: typeFilter ?? "all",
    },
  });
});

export { activityRouter };
