import { describe, expect, test } from "bun:test";
import {
  buildStarsJourney,
  isStarsMilestone,
  nextStarsMilestone,
  previousStarsMilestone,
  STARS_JOURNEY_CATALOG,
  STARS_MAX_MILESTONE,
  starsMilestoneSegment,
} from "./stars";

describe("stars ladder catalog", () => {
  test("next milestone thresholds", () => {
    expect(nextStarsMilestone(0)).toBe(5);
    expect(nextStarsMilestone(12)).toBe(20);
    expect(nextStarsMilestone(50)).toBe(100);
    expect(nextStarsMilestone(65)).toBe(100);
    expect(nextStarsMilestone(100)).toBe(250);
    expect(nextStarsMilestone(5000)).toBe(STARS_MAX_MILESTONE);
    expect(isStarsMilestone(15)).toBe(false);
    expect(isStarsMilestone(20)).toBe(true);
    expect(isStarsMilestone(100)).toBe(true);
    expect(isStarsMilestone(150)).toBe(false);
  });

  test("segment math", () => {
    expect(starsMilestoneSegment(12)).toMatchObject({
      nextMilestone: 20,
      previousMilestone: 10,
      filledInSegment: 2,
      segmentSize: 10,
      remainingToMilestone: 8,
      maxReached: false,
    });
    expect(starsMilestoneSegment(65)).toMatchObject({
      nextMilestone: 100,
      previousMilestone: 50,
      filledInSegment: 15,
      segmentSize: 50,
      remainingToMilestone: 35,
    });
    expect(starsMilestoneSegment(5000)).toMatchObject({
      nextMilestone: 5000,
      remainingToMilestone: 0,
      maxReached: true,
    });
  });

  test("previous milestone respects catalog", () => {
    expect(previousStarsMilestone(0)).toBe(0);
    expect(previousStarsMilestone(65)).toBe(50);
    expect(previousStarsMilestone(250)).toBe(250);
    expect(previousStarsMilestone(251)).toBe(250);
  });
});

describe("buildStarsJourney status", () => {
  test("completed / active / locked from a star count", () => {
    const journey = buildStarsJourney(12);
    expect(journey).toHaveLength(STARS_JOURNEY_CATALOG.length);
    expect(
      journey.slice(0, 4).map((step) => ({
        title: step.title,
        status: step.status,
        progress: `${step.progressCurrent}/${step.progressTarget}`,
      })),
    ).toEqual([
      { title: "Getting Started", status: "completed", progress: "5/5" },
      { title: "Finding Your Rhythm", status: "completed", progress: "10/10" },
      { title: "Building Momentum", status: "active", progress: "12/20" },
      { title: "Going Further", status: "locked", progress: "12/50" },
    ]);
  });

  test("empty starts on Getting Started", () => {
    expect(buildStarsJourney(0)[0]).toMatchObject({
      title: "Getting Started",
      status: "active",
      progressCurrent: 0,
      progressTarget: 5,
    });
  });

  test("65 stars focuses Making an Impact", () => {
    const journey = buildStarsJourney(65);
    const active = journey.find((step) => step.status === "active");
    expect(active).toMatchObject({
      title: "Making an Impact",
      metal: "sapphire",
      progressCurrent: 65,
      progressTarget: 100,
    });
    expect(journey.filter((step) => step.status === "completed")).toHaveLength(
      4,
    );
  });

  test("max milestone keeps accumulating with no next target", () => {
    const journey = buildStarsJourney(5200);
    expect(journey.every((step) => step.status === "completed")).toBe(true);
    expect(journey[journey.length - 1]?.title).toBe("Beyond Excellence");
  });
});
