import { expect, test } from "bun:test";
import type { TeamMomentumMemberSummary } from "@/lib/team-momentum";
import { rankStarsLeaderboard } from "./workspace-overview-stars";

function member(
  id: string,
  name: string,
  extras: Partial<TeamMomentumMemberSummary> = {},
): TeamMomentumMemberSummary {
  return {
    teamMemberId: `tm-${id}`,
    userId: id,
    name,
    email: `${id}@example.com`,
    image: null,
    role: "member",
    currentStreak: 0,
    currentStars: 0,
    personalBestStreak: 0,
    momentumRunStartedAt: null,
    momentumLastQualifiedAt: null,
    completedThisMonth: 0,
    overdueTaskCount: 0,
    ...extras,
  };
}

test("omits zero-star members and never invents ranks", () => {
  const ranked = rankStarsLeaderboard(
    [
      member("a", "Alex", { currentStars: 0, completedThisMonth: 0 }),
      member("b", "Blake", { currentStars: 0, completedThisMonth: 0 }),
    ],
    "all",
  );
  expect(ranked).toEqual([]);
});

test("ranks a single earner without padding open spots", () => {
  const ranked = rankStarsLeaderboard(
    [
      member("a", "Alex", { currentStars: 4 }),
      member("b", "Blake", { currentStars: 0 }),
    ],
    "all",
  );
  expect(ranked.map((row) => [row.rank, row.member.userId, row.stars])).toEqual([
    [1, "a", 4],
  ]);
});

test("ranks two earners without a third placeholder", () => {
  const ranked = rankStarsLeaderboard(
    [
      member("a", "Alex", { currentStars: 3 }),
      member("b", "Blake", { currentStars: 8 }),
      member("c", "Casey", { currentStars: 0 }),
    ],
    "all",
  );
  expect(ranked.map((row) => row.member.userId)).toEqual(["b", "a"]);
  expect(ranked).toHaveLength(2);
});

test("supports three-plus earners and stable tie breaks", () => {
  const ranked = rankStarsLeaderboard(
    [
      member("c", "Casey", { currentStars: 5 }),
      member("a", "Alex", { currentStars: 5 }),
      member("b", "Blake", { currentStars: 9 }),
      member("d", "Drew", { currentStars: 2 }),
    ],
    "all",
  );
  expect(ranked.map((row) => [row.rank, row.member.userId, row.stars])).toEqual([
    [1, "b", 9],
    [2, "a", 5],
    [3, "c", 5],
    [4, "d", 2],
  ]);
});

test("This Month and All Time use distinct star totals", () => {
  const roster = [
    member("a", "Alex", { currentStars: 12, completedThisMonth: 1, starsThisWeek: 0 }),
    member("b", "Blake", { currentStars: 3, completedThisMonth: 7, starsThisWeek: 2 }),
  ];
  expect(rankStarsLeaderboard(roster, "month").map((row) => row.member.userId)).toEqual([
    "b",
    "a",
  ]);
  expect(rankStarsLeaderboard(roster, "all").map((row) => row.member.userId)).toEqual([
    "a",
    "b",
  ]);
  expect(rankStarsLeaderboard(roster, "week").map((row) => row.member.userId)).toEqual(["b"]);
});

test("dedupes roster entries by userId", () => {
  const ranked = rankStarsLeaderboard(
    [
      member("a", "Alex", { currentStars: 2 }),
      member("a", "Alex Updated", { currentStars: 2 }),
    ],
    "all",
  );
  expect(ranked).toHaveLength(1);
  expect(ranked[0]?.member.name).toBe("Alex Updated");
});

test("scales past thirty-five earners without inventing members", () => {
  const roster = Array.from({ length: 40 }, (_, index) =>
    member(`u${index}`, `Member ${String(index).padStart(2, "0")}`, {
      currentStars: index === 0 ? 0 : 40 - index,
    }),
  );
  const ranked = rankStarsLeaderboard(roster, "all");
  expect(ranked).toHaveLength(39);
  expect(ranked[0]?.member.userId).toBe("u1");
  expect(ranked[38]?.rank).toBe(39);
  expect(ranked.every((row) => row.stars > 0)).toBe(true);
});
