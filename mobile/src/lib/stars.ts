/** Client helpers for the Stars product (replaces Momentum bands). */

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

/** Medal finish for achievement emblems — catalog-driven and extensible. */
export type StarsMetal =
  | "bronze"
  | "silver"
  | "gold"
  | "platinum"
  | "sapphire"
  | "emerald"
  | "ruby"
  | "diamond"
  | "elite"
  | "legendary";

export type StarsJourneyCatalogEntry = {
  id: string;
  threshold: number;
  title: string;
  iconKey: StarsJourneyIconKey;
  metal: StarsMetal;
};

export type StarsJourneyStatus = "completed" | "active" | "locked";

export type StarsJourneyStep = {
  id: string;
  threshold: number;
  title: string;
  iconKey: StarsJourneyIconKey;
  metal: StarsMetal;
  status: StarsJourneyStatus;
  progressCurrent: number;
  progressTarget: number;
};

/**
 * Central achievement ladder. Append new tiers here — UI + milestone math
 * read from this catalog only (no per-card hardcoding).
 */
export const STARS_JOURNEY_CATALOG: readonly StarsJourneyCatalogEntry[] = [
  {
    id: "getting-started",
    threshold: 5,
    title: "Getting Started",
    iconKey: "star",
    metal: "bronze",
  },
  {
    id: "finding-rhythm",
    threshold: 10,
    title: "Finding Your Rhythm",
    iconKey: "bolt",
    metal: "silver",
  },
  {
    id: "building-momentum",
    threshold: 20,
    title: "Building Momentum",
    iconKey: "mountain",
    metal: "gold",
  },
  {
    id: "going-further",
    threshold: 50,
    title: "Going Further",
    iconKey: "trophy",
    metal: "platinum",
  },
  {
    id: "making-an-impact",
    threshold: 100,
    title: "Making an Impact",
    iconKey: "impact",
    metal: "sapphire",
  },
  {
    id: "raising-the-standard",
    threshold: 250,
    title: "Raising the Standard",
    iconKey: "standard",
    metal: "emerald",
  },
  {
    id: "pursuit-of-excellence",
    threshold: 500,
    title: "Pursuit of Excellence",
    iconKey: "excellence",
    metal: "ruby",
  },
  {
    id: "leading-by-example",
    threshold: 1000,
    title: "Leading by Example",
    iconKey: "leader",
    metal: "diamond",
  },
  {
    id: "legacy-builder",
    threshold: 2500,
    title: "Legacy Builder",
    iconKey: "legacy",
    metal: "elite",
  },
  {
    id: "beyond-excellence",
    threshold: 5000,
    title: "Beyond Excellence",
    iconKey: "legend",
    metal: "legendary",
  },
] as const;

export const STARS_MAX_MILESTONE =
  STARS_JOURNEY_CATALOG[STARS_JOURNEY_CATALOG.length - 1]?.threshold ?? 5000;

export const STARS_METAL_LABEL: Record<StarsMetal, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  platinum: "Platinum",
  sapphire: "Sapphire",
  emerald: "Emerald",
  ruby: "Ruby",
  diamond: "Diamond",
  elite: "Elite",
  legendary: "Legendary",
};

/** Metallic palette — locked states use the muted variants. */
export const STARS_METAL_PALETTE: Record<
  StarsMetal,
  {
    rim: string;
    face: string;
    shine: string;
    ink: string;
    mutedRim: string;
    mutedFace: string;
    mutedShine: string;
    mutedInk: string;
  }
> = {
  bronze: {
    rim: "#8F6A3D",
    face: "#C48A4A",
    shine: "#E8C08A",
    ink: "#5C3D1E",
    mutedRim: "#9A8B78",
    mutedFace: "#C2B4A3",
    mutedShine: "#D9CFC3",
    mutedInk: "#6B5E52",
  },
  silver: {
    rim: "#6B7280",
    face: "#A8B0BC",
    shine: "#E5E7EB",
    ink: "#374151",
    mutedRim: "#8B919A",
    mutedFace: "#C5CAD1",
    mutedShine: "#E2E5E9",
    mutedInk: "#5B616A",
  },
  gold: {
    rim: "#A67C1A",
    face: "#D4AF37",
    shine: "#F5E6A3",
    ink: "#6B4E0E",
    mutedRim: "#9A8B6A",
    mutedFace: "#C9BFA0",
    mutedShine: "#E4DCC8",
    mutedInk: "#6B624E",
  },
  platinum: {
    rim: "#4B5563",
    face: "#94A3B8",
    shine: "#F1F5F9",
    ink: "#1E293B",
    mutedRim: "#7B8494",
    mutedFace: "#B8C0CC",
    mutedShine: "#E8ECF1",
    mutedInk: "#4B5563",
  },
  sapphire: {
    rim: "#1D4ED8",
    face: "#3B82F6",
    shine: "#BFDBFE",
    ink: "#1E3A8A",
    mutedRim: "#7B8FB5",
    mutedFace: "#A8B9D4",
    mutedShine: "#D7E0EE",
    mutedInk: "#4B5B76",
  },
  emerald: {
    rim: "#047857",
    face: "#10B981",
    shine: "#A7F3D0",
    ink: "#064E3B",
    mutedRim: "#6F9A88",
    mutedFace: "#A3C4B5",
    mutedShine: "#D5E8DE",
    mutedInk: "#456356",
  },
  ruby: {
    rim: "#B91C1C",
    face: "#EF4444",
    shine: "#FECACA",
    ink: "#7F1D1D",
    mutedRim: "#A87B7B",
    mutedFace: "#C9A4A4",
    mutedShine: "#E8D4D4",
    mutedInk: "#6B4848",
  },
  diamond: {
    rim: "#0E7490",
    face: "#67E8F9",
    shine: "#ECFEFF",
    ink: "#164E63",
    mutedRim: "#7A9AA3",
    mutedFace: "#B0C9CF",
    mutedShine: "#E2EEF1",
    mutedInk: "#4A6068",
  },
  elite: {
    rim: "#6D28D9",
    face: "#A78BFA",
    shine: "#EDE9FE",
    ink: "#4C1D95",
    mutedRim: "#8E82A8",
    mutedFace: "#BDB4D1",
    mutedShine: "#E6E1EF",
    mutedInk: "#5A5268",
  },
  legendary: {
    rim: "#B45309",
    face: "#F59E0B",
    shine: "#FEF3C7",
    ink: "#78350F",
    mutedRim: "#A8906A",
    mutedFace: "#D0C09A",
    mutedShine: "#EBE3CF",
    mutedInk: "#6B5C3E",
  },
};

export function starsCatalogEntryForThreshold(
  threshold: number,
): StarsJourneyCatalogEntry | undefined {
  return STARS_JOURNEY_CATALOG.find((entry) => entry.threshold === threshold);
}

export function starsMetalForThreshold(threshold: number): StarsMetal {
  return starsCatalogEntryForThreshold(threshold)?.metal ?? "platinum";
}

export function highestEarnedStarsAchievement(
  stars: number,
): StarsJourneyCatalogEntry | null {
  const value = Math.max(0, Math.floor(stars));
  let earned: StarsJourneyCatalogEntry | null = null;
  for (const entry of STARS_JOURNEY_CATALOG) {
    if (value >= entry.threshold) earned = entry;
    else break;
  }
  return earned;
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
  maxReached: boolean;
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
      maxReached: true,
    };
  }
  const nextMilestone = nextStarsMilestone(currentStars);
  const previousMilestone = previousStarsMilestone(currentStars);
  const segmentSize = Math.max(1, nextMilestone - previousMilestone);
  const filledInSegment = Math.min(
    segmentSize,
    currentStars - previousMilestone,
  );
  return {
    currentStars,
    nextMilestone,
    previousMilestone,
    filledInSegment,
    segmentSize,
    remainingToMilestone: Math.max(0, nextMilestone - currentStars),
    maxReached: false,
  };
}

export function isStarsMilestone(value: number): boolean {
  return STARS_JOURNEY_CATALOG.some((entry) => entry.threshold === value);
}

export function starsJourneyTitle(threshold: number): string {
  return (
    starsCatalogEntryForThreshold(threshold)?.title ??
    highestEarnedStarsAchievement(threshold)?.title ??
    "Beyond Excellence"
  );
}

export function starsJourneyIconKey(threshold: number): StarsJourneyIconKey {
  return starsCatalogEntryForThreshold(threshold)?.iconKey ?? "legend";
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
        metal: entry.metal,
        status: "completed" as const,
        progressCurrent: entry.threshold,
        progressTarget: entry.threshold,
      };
    }
    const previous = previousStarsMilestone(entry.threshold - 1);
    const active = currentStars >= previous && currentStars < entry.threshold;
    return {
      id: entry.id,
      threshold: entry.threshold,
      title: entry.title,
      iconKey: entry.iconKey,
      metal: entry.metal,
      status: (active ? "active" : "locked") as StarsJourneyStatus,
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

/** Ensure journey steps carry metal + icon for the achievements UI. */
export function normalizeStarsJourney(
  steps: Array<Omit<StarsJourneyStep, "metal"> & { metal?: StarsMetal }>,
): StarsJourneyStep[] {
  return steps.map((step) => ({
    ...step,
    iconKey: step.iconKey ?? starsJourneyIconKey(step.threshold),
    metal: step.metal ?? starsMetalForThreshold(step.threshold),
  }));
}

/** Cap the hero segment star row so large ladders stay readable. */
export function starsHeroSegmentDisplay(stars: number): {
  displaySize: number;
  displayFilled: number;
} {
  const { filledInSegment, segmentSize } = starsMilestoneSegment(stars);
  const displaySize = Math.min(segmentSize, 10);
  const displayFilled = Math.round(
    (filledInSegment / segmentSize) * displaySize,
  );
  return { displaySize, displayFilled };
}

export const STARS_GOLD = "#C9A227";
export const STARS_NAVY = "#0F172A";
/** Matches theme `palette.violet` / `colors.brand`. */
export const STARS_PURPLE = "#6d28d9";
export const STARS_INDIGO = "#1a0b45";
