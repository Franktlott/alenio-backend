import {
  memberStars,
  type TeamMomentumMemberSummary,
} from "@/lib/team-momentum";

export const STARS_LEADERBOARD_PERIODS = [
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "all", label: "All Time" },
] as const;

export type StarsLeaderboardPeriod = (typeof STARS_LEADERBOARD_PERIODS)[number]["key"];

export type StarsRankedMember = {
  member: TeamMomentumMemberSummary;
  stars: number;
  rank: number;
};

export function starsForPeriod(
  member: TeamMomentumMemberSummary,
  period: StarsLeaderboardPeriod,
) {
  if (period === "week") return member.starsThisWeek ?? 0;
  if (period === "month") return member.completedThisMonth;
  return memberStars(member);
}

/**
 * Rank members who earned stars for the selected period.
 * Ties: higher stars first, then name, then userId (stable).
 * Zero-star members are omitted — never simulated.
 */
export function rankStarsLeaderboard(
  roster: TeamMomentumMemberSummary[],
  period: StarsLeaderboardPeriod,
): StarsRankedMember[] {
  const distinct = Array.from(new Map(roster.map((member) => [member.userId, member])).values());
  return distinct
    .map((member) => ({ member, stars: starsForPeriod(member, period) }))
    .filter((row) => row.stars > 0)
    .sort(
      (a, b) =>
        b.stars - a.stars ||
        a.member.name.localeCompare(b.member.name) ||
        a.member.userId.localeCompare(b.member.userId),
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));
}
