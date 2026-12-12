export type MomentumOutcome = {
  id: string;
  completedAt: Date;
  /** Kept for storage/compat; Stars counting ignores on-time. */
  onTime: boolean;
};

export type MomentumProjection = {
  /** Active star count = non-revoked eligible completions. */
  currentStreak: number;
  /** Highest star total reached from this evidence set. */
  personalBestStreak: number;
  momentumRunStartedAt: Date | null;
  momentumLastQualifiedAt: Date | null;
};

export type StarsJourneyIconKey =
  | "star"
  | "bolt"
  | "mountain"
  | "trophy"
  | "impact"
  | "standard"
  | "excellence"
  | "leader"
  | "legacy"
  | "legend";

export type StarsJourneyCatalogEntry = {
  id: string;
  threshold: number;
  title: string;
  iconKey: StarsJourneyIconKey;
};

/** Central achievement ladder — keep in sync with mobile/src/lib/stars.ts. */
export const STARS_JOURNEY_CATALOG: readonly StarsJourneyCatalogEntry[] = [
  { id: "getting-started", threshold: 5, title: "Getting Started", iconKey: "star" },
  { id: "finding-rhythm", threshold: 10, title: "Finding Your Rhythm", iconKey: "bolt" },
  { id: "building-momentum", threshold: 20, title: "Building Momentum", iconKey: "mountain" },
  { id: "going-further", threshold: 50, title: "Going Further", iconKey: "trophy" },
  { id: "making-an-impact", threshold: 100, title: "Making an Impact", iconKey: "impact" },
  { id: "raising-the-standard", threshold: 250, title: "Raising the Standard", iconKey: "standard" },
  { id: "pursuit-of-excellence", threshold: 500, title: "Pursuit of Excellence", iconKey: "excellence" },
  { id: "leading-by-example", threshold: 1000, title: "Leading by Example", iconKey: "leader" },
  { id: "legacy-builder", threshold: 2500, title: "Legacy Builder", iconKey: "legacy" },
  { id: "beyond-excellence", threshold: 5000, title: "Beyond Excellence", iconKey: "legend" },
] as const;

export const STARS_MAX_MILESTONE =
  STARS_JOURNEY_CATALOG[STARS_JOURNEY_CATALOG.length - 1]?.threshold ?? 5000;

export type StarsJourneyStatus = "completed" | "active" | "locked";

export type StarsJourneyStep = {
  id: string;
  threshold: number;
  title: string;
  iconKey: StarsJourneyIconKey;
  status: StarsJourneyStatus;
  progressCurrent: number;
  progressTarget: number;
};

function oldestFirst(a: MomentumOutcome, b: MomentumOutcome): number {
  const dateOrder = a.completedAt.getTime() - b.completedAt.getTime();
  return dateOrder !== 0 ? dateOrder : a.id.localeCompare(b.id);
}

function newestFirst(a: MomentumOutcome, b: MomentumOutcome): number {
  const dateOrder = b.completedAt.getTime() - a.completedAt.getTime();
  return dateOrder !== 0 ? dateOrder : b.id.localeCompare(a.id);
}

export function nextStarsMilestone(stars: number): number {
  const value = Math.max(0, Math.floor(stars));
  for (const entry of STARS_JOURNEY_CATALOG) {
    if (value < entry.threshold) return entry.threshold;
  }
  return STARS_MAX_MILESTONE;
}

export function previousStarsMilestone(stars: number): number {
  const value = Math.max(0, Math.floor(stars));
  let previous = 0;
  for (const entry of STARS_JOURNEY_CATALOG) {
    if (value < entry.threshold) return previous;
    previous = entry.threshold;
  }
  return previous;
}

export function starsMilestoneSegment(stars: number): {
  currentStars: number;
  nextMilestone: number;
  previousMilestone: number;
  filledInSegment: number;
  segmentSize: number;
  remainingToMilestone: number;
} {
  const currentStars = Math.max(0, Math.floor(stars));
  if (currentStars >= STARS_MAX_MILESTONE) {
    return {
      currentStars,
      nextMilestone: STARS_MAX_MILESTONE,
      previousMilestone: STARS_MAX_MILESTONE,
      filledInSegment: 1,
      segmentSize: 1,
      remainingToMilestone: 0,
    };
  }
  const nextMilestone = nextStarsMilestone(currentStars);
  const previousMilestone = previousStarsMilestone(currentStars);
  const segmentSize = Math.max(1, nextMilestone - previousMilestone);
  const filledInSegment = Math.min(segmentSize, currentStars - previousMilestone);
  return {
    currentStars,
    nextMilestone,
    previousMilestone,
    filledInSegment,
    segmentSize,
    remainingToMilestone: Math.max(0, nextMilestone - currentStars),
  };
}

export function isStarsMilestone(value: number): boolean {
  return STARS_JOURNEY_CATALOG.some((entry) => entry.threshold === value);
}

export function starsJourneyTitle(threshold: number): string {
  const named = STARS_JOURNEY_CATALOG.find((entry) => entry.threshold === threshold);
  if (named) return named.title;
  return "Beyond Excellence";
}

export function starsJourneyIconKey(threshold: number): StarsJourneyIconKey {
  const named = STARS_JOURNEY_CATALOG.find((entry) => entry.threshold === threshold);
  return named?.iconKey ?? "legend";
}

/** Build the full achievement collection for a lifetime star total. */
export function buildStarsJourney(stars: number): StarsJourneyStep[] {
  const currentStars = Math.max(0, Math.floor(stars));
  const steps: StarsJourneyStep[] = STARS_JOURNEY_CATALOG.map((entry) => {
    if (currentStars >= entry.threshold) {
      return {
        id: entry.id,
        threshold: entry.threshold,
        title: entry.title,
        iconKey: entry.iconKey,
        status: "completed",
        progressCurrent: entry.threshold,
        progressTarget: entry.threshold,
      };
    }
    const previous = previousStarsMilestone(entry.threshold - 1);
    const active =
      currentStars >= previous && currentStars < entry.threshold;
    return {
      id: entry.id,
      threshold: entry.threshold,
      title: entry.title,
      iconKey: entry.iconKey,
      status: active ? "active" : "locked",
      progressCurrent: Math.min(currentStars, entry.threshold),
      progressTarget: entry.threshold,
    };
  });

  let sawActive = false;
  for (const step of steps) {
    if (step.status === "active") {
      if (sawActive) step.status = "locked";
      else sawActive = true;
    }
  }
  if (!sawActive && currentStars < STARS_MAX_MILESTONE) {
    const locked = steps.find((step) => step.status === "locked");
    if (locked) {
      locked.status = "active";
      locked.progressCurrent = Math.min(currentStars, locked.threshold);
    }
  }

  return steps;
}

/**
 * Consecutive local calendar days (YYYY-MM-DD) with ≥1 completion, ending at
 * today or yesterday. A gap resets the streak.
 */
export function computeStarsDayStreak(
  completionDays: readonly string[],
  todayLocalDay: string,
): number {
  const unique = [...new Set(completionDays.filter(Boolean))].sort();
  if (unique.length === 0) return 0;

  const daySet = new Set(unique);
  const parse = (day: string) => {
    const [y, m, d] = day.split("-").map(Number);
    return Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
  };
  const format = (ms: number) => {
    const date = new Date(ms);
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };
  const shift = (day: string, delta: number) =>
    format(parse(day) + delta * 86_400_000);

  let cursor = todayLocalDay;
  if (!daySet.has(cursor)) {
    cursor = shift(todayLocalDay, -1);
    if (!daySet.has(cursor)) return 0;
  }

  let streak = 0;
  while (daySet.has(cursor)) {
    streak += 1;
    cursor = shift(cursor, -1);
  }
  return streak;
}

/**
 * Stars projection: every non-revoked completion credit counts.
 * Late vs on-time no longer breaks the total — uncomplete/revoke is what removes a star.
 */
export function projectMomentum(outcomes: readonly MomentumOutcome[]): MomentumProjection {
  const orderedOldest = [...outcomes].sort(oldestFirst);
  const orderedNewest = [...outcomes].sort(newestFirst);
  const currentStreak = outcomes.length;
  const personalBestStreak = currentStreak;
  const oldest = orderedOldest[0] ?? null;
  const newest = orderedNewest[0] ?? null;

  return {
    currentStreak,
    personalBestStreak,
    momentumRunStartedAt: oldest?.completedAt ?? null,
    momentumLastQualifiedAt: newest?.completedAt ?? null,
  };
}
