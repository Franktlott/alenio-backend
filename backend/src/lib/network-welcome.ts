import type { Prisma, PrismaClient } from "@prisma/client";
import type { PersonalFeedItem } from "./personal-feed";

export const NETWORK_WELCOME_FEED_ID = "featured:network_welcome";
export const NETWORK_WELCOME_KIND = "network_welcome";

export const NETWORK_WELCOME_DISPLAY = [
  "natural",
  "empty_only",
  "pinned",
] as const;
export type NetworkWelcomeDisplayBehavior =
  (typeof NETWORK_WELCOME_DISPLAY)[number];

export const NETWORK_WELCOME_DURATIONS = [
  "24h",
  "7d",
  "14d",
  "30d",
  "none",
] as const;
export type NetworkWelcomeVisibilityDuration =
  (typeof NETWORK_WELCOME_DURATIONS)[number];

export const NETWORK_WELCOME_DESTINATIONS = [
  "find_people",
  "create_post",
  "explore_feed",
  "connections",
  "discover",
  "home",
  "external_url",
] as const;
export type NetworkWelcomeDestination =
  (typeof NETWORK_WELCOME_DESTINATIONS)[number];

export type NetworkWelcomeAction = {
  id: string;
  label: string;
  destinationType: NetworkWelcomeDestination;
  destinationValue?: string | null;
  /** Where the button sits relative to the cover media. Default "below". */
  position?: "above" | "below";
  /** When true, tapping the cover media also runs this action. */
  linkMedia?: boolean;
};

export type NetworkWelcomeContent = {
  headline: string;
  body: string;
  mediaUrl: string | null;
  mediaKind: "image" | "video" | null;
  mediaAlt: string | null;
  actions: NetworkWelcomeAction[];
  displayBehavior: NetworkWelcomeDisplayBehavior;
  visibilityDuration: NetworkWelcomeVisibilityDuration;
  dismissible: boolean;
};

export const DEFAULT_NETWORK_WELCOME_CONTENT: NetworkWelcomeContent = {
  headline: "Welcome to Alenio!",
  body: "Alenio is the professional network for frontline leaders — share what works, recognize great shifts, and stay connected with people who get the work.",
  mediaUrl: null,
  mediaKind: null,
  mediaAlt: null,
  actions: [
    {
      id: "image_tap",
      label: "Open",
      destinationType: "connections",
      position: "below",
      linkMedia: true,
    },
  ],
  displayBehavior: "natural",
  visibilityDuration: "7d",
  dismissible: true,
};

const DURATION_MS: Record<
  Exclude<NetworkWelcomeVisibilityDuration, "none">,
  number
> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "14d": 14 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

export function normalizeWelcomeDisplay(
  value: string | null | undefined,
): NetworkWelcomeDisplayBehavior {
  return NETWORK_WELCOME_DISPLAY.includes(
    value as NetworkWelcomeDisplayBehavior,
  )
    ? (value as NetworkWelcomeDisplayBehavior)
    : "natural";
}

export function normalizeWelcomeDuration(
  value: string | null | undefined,
): NetworkWelcomeVisibilityDuration {
  return NETWORK_WELCOME_DURATIONS.includes(
    value as NetworkWelcomeVisibilityDuration,
  )
    ? (value as NetworkWelcomeVisibilityDuration)
    : "7d";
}

export function normalizeWelcomeActions(raw: unknown): NetworkWelcomeAction[] {
  if (!Array.isArray(raw)) return [];
  const out: NetworkWelcomeAction[] = [];
  for (const row of raw.slice(0, 3)) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const item = row as Record<string, unknown>;
    const label =
      typeof item.label === "string" ? item.label.trim().slice(0, 60) : "";
    const destinationType = NETWORK_WELCOME_DESTINATIONS.includes(
      item.destinationType as NetworkWelcomeDestination,
    )
      ? (item.destinationType as NetworkWelcomeDestination)
      : null;
    if (!label || !destinationType) continue;
    const id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim().slice(0, 40)
        : `action_${out.length + 1}`;
    const destinationValue =
      typeof item.destinationValue === "string"
        ? item.destinationValue.trim().slice(0, 200) || null
        : null;
    if (destinationType === "external_url") {
      if (!destinationValue || !/^https:\/\//i.test(destinationValue)) continue;
    }
    out.push({
      id,
      label,
      destinationType,
      destinationValue,
      position: item.position === "above" ? "above" : "below",
      linkMedia: item.linkMedia === true,
    });
  }
  // Only one action may own the image tap.
  let seenLink = false;
  for (const action of out) {
    if (action.linkMedia) {
      if (seenLink) action.linkMedia = false;
      seenLink = true;
    }
  }
  return out;
}

export function contentFromConfig(row: {
  headline: string;
  body: string;
  mediaUrl: string | null;
  mediaKind: string | null;
  mediaAlt: string | null;
  actions: unknown;
  displayBehavior: string;
  visibilityDuration: string;
  dismissible: boolean;
}): NetworkWelcomeContent {
  const mediaKind =
    row.mediaKind === "image" || row.mediaKind === "video"
      ? row.mediaKind
      : null;
  return {
    headline: row.headline?.trim() || DEFAULT_NETWORK_WELCOME_CONTENT.headline,
    body: row.body?.trim() || "",
    mediaUrl: row.mediaUrl?.trim() || null,
    mediaKind,
    mediaAlt: row.mediaAlt?.trim() || null,
    actions: normalizeWelcomeActions(row.actions),
    displayBehavior: normalizeWelcomeDisplay(row.displayBehavior),
    visibilityDuration: normalizeWelcomeDuration(row.visibilityDuration),
    dismissible: row.dismissible !== false,
  };
}

export function parseDraftPayload(raw: unknown): NetworkWelcomeContent | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const draft = raw as Record<string, unknown>;
  return contentFromConfig({
    headline:
      typeof draft.headline === "string"
        ? draft.headline
        : DEFAULT_NETWORK_WELCOME_CONTENT.headline,
    body: typeof draft.body === "string" ? draft.body : "",
    mediaUrl: typeof draft.mediaUrl === "string" ? draft.mediaUrl : null,
    mediaKind: typeof draft.mediaKind === "string" ? draft.mediaKind : null,
    mediaAlt: typeof draft.mediaAlt === "string" ? draft.mediaAlt : null,
    actions: draft.actions,
    displayBehavior:
      typeof draft.displayBehavior === "string"
        ? draft.displayBehavior
        : "natural",
    visibilityDuration:
      typeof draft.visibilityDuration === "string"
        ? draft.visibilityDuration
        : "7d",
    dismissible: draft.dismissible !== false,
  });
}

export function welcomeStillWithinDuration(
  accountCreatedAt: Date,
  duration: NetworkWelcomeVisibilityDuration,
  nowMs = Date.now(),
): boolean {
  if (duration === "none") return true;
  const created = accountCreatedAt.getTime();
  if (!Number.isFinite(created)) return false;
  return nowMs - created <= DURATION_MS[duration];
}

export function serializeWelcomeFeedItem(
  content: NetworkWelcomeContent,
  placementAt: Date,
): PersonalFeedItem {
  return {
    id: NETWORK_WELCOME_FEED_ID,
    source: "alenio",
    sourceLabel: "Network Welcome",
    teamId: null,
    type: NETWORK_WELCOME_KIND,
    createdAt: placementAt.toISOString(),
    metadata: {
      headline: content.headline,
      body: content.body,
      mediaUrl: content.mediaUrl,
      mediaKind: content.mediaKind,
      mediaAlt: content.mediaAlt,
      actions: content.actions,
      dismissible: content.dismissible,
      featuredKind: NETWORK_WELCOME_KIND,
      displayBehavior: content.displayBehavior,
    },
    user: { id: "alenio", name: "Alenio Network", image: null },
    reactions: {},
    commentCount: 0,
    commentsLocked: true,
    alenioAudience: "all",
    canDelete: false,
  };
}

export async function ensureNetworkWelcomeConfig(
  db: PrismaClient,
): Promise<{
  id: string;
  enabled: boolean;
  status: string;
  headline: string;
  body: string;
  mediaUrl: string | null;
  mediaKind: string | null;
  mediaAlt: string | null;
  actions: Prisma.JsonValue;
  displayBehavior: string;
  visibilityDuration: string;
  dismissible: boolean;
  draftPayload: Prisma.JsonValue | null;
  publishedAt: Date | null;
  publishedRevision: number;
  impressionCount: number;
  uniqueImpressionCount: number;
  actionClickCount: number;
  dismissCount: number;
  updatedAt: Date;
}> {
  const existing = await db.networkWelcomeConfig.findUnique({
    where: { id: "default" },
  });
  if (existing) return existing;
  return db.networkWelcomeConfig.create({
    data: {
      id: "default",
      enabled: false,
      status: "draft",
      headline: DEFAULT_NETWORK_WELCOME_CONTENT.headline,
      body: DEFAULT_NETWORK_WELCOME_CONTENT.body,
      actions: DEFAULT_NETWORK_WELCOME_CONTENT.actions as unknown as Prisma.InputJsonValue,
      displayBehavior: DEFAULT_NETWORK_WELCOME_CONTENT.displayBehavior,
      visibilityDuration: DEFAULT_NETWORK_WELCOME_CONTENT.visibilityDuration,
      dismissible: true,
      draftPayload:
        DEFAULT_NETWORK_WELCOME_CONTENT as unknown as Prisma.InputJsonValue,
    },
  });
}

/**
 * Resolve whether the Network Welcome Post should appear for this viewer,
 * and ensure a stable placement timestamp (set once).
 */
export async function resolveNetworkWelcomeForViewer(
  db: PrismaClient,
  viewer: { id: string; createdAt: Date },
  options: { genuineFeedCount: number },
): Promise<PersonalFeedItem | null> {
  const config = await ensureNetworkWelcomeConfig(db);
  if (!config.enabled || config.status !== "published") return null;

  const content = contentFromConfig(config);
  if (!welcomeStillWithinDuration(viewer.createdAt, content.visibilityDuration)) {
    return null;
  }

  let state = await db.networkWelcomeUserState.findUnique({
    where: { userId: viewer.id },
  });
  if (state?.dismissedAt) return null;

  if (
    content.displayBehavior === "empty_only" &&
    options.genuineFeedCount > 0
  ) {
    return null;
  }

  if (!state) {
    state = await db.networkWelcomeUserState.create({
      data: {
        userId: viewer.id,
        placementAt: new Date(),
      },
    });
  }

  return serializeWelcomeFeedItem(content, state.placementAt);
}

export function mergeWelcomeIntoFeedPage(args: {
  items: PersonalFeedItem[];
  welcome: PersonalFeedItem | null;
  isFirstPage: boolean;
  displayBehavior: NetworkWelcomeDisplayBehavior | null;
}): PersonalFeedItem[] {
  const { items, welcome, isFirstPage, displayBehavior } = args;
  if (!welcome || !isFirstPage) {
    return items.filter((item) => item.id !== NETWORK_WELCOME_FEED_ID);
  }

  const withoutDup = items.filter(
    (item) => item.id !== NETWORK_WELCOME_FEED_ID,
  );

  if (displayBehavior === "pinned") {
    return [welcome, ...withoutDup];
  }

  // natural (and empty_only when shown): sort by createdAt desc with welcome's
  // stable placementAt so edits never bump it back to the top.
  return [...withoutDup, welcome].sort((a, b) => {
    const aAt = Date.parse(a.createdAt);
    const bAt = Date.parse(b.createdAt);
    if (aAt !== bAt) return bAt - aAt;
    return b.id.localeCompare(a.id);
  });
}
