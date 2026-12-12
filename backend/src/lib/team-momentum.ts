import type { PrismaClient } from "@prisma/client";
import { prisma } from "../prisma";
import type {
  TeamMomentumActiveTaskSummary,
  TeamMomentumCompletionEvidence,
  TeamMomentumDashboardStats,
  TeamMomentumLeaderSummary,
  TeamMomentumMemberDetail,
  TeamMomentumMemberSummary,
  TeamMomentumOverdueTaskSummary,
  TeamMomentumTaskSummary,
} from "../types";
import {
  buildStarsJourney,
  computeStarsDayStreak,
  starsMilestoneSegment,
} from "./momentum-projection";
import { calendarDayFromInstant, instantFromCalendarDateAndTime, resolveTimeZone } from "./timezone";
import type { WorkspaceAccessState } from "./workspace-access";
import { getWorkspaceAccess } from "./workspace-access";
import { canAccessWorkspaceManagerInsights } from "./workspace-role-policy";
import { getWorkspaceTimeZone } from "./workspace-timezone";
import { resolveWorkspaceWeekStartsOn, type WorkspaceWeekStartsOn } from "./workspace-week-start";

const ACTIVE_WINDOW_DAYS = 30 as const;
const DAY_MS = 86_400_000;

export const TEAM_MOMENTUM_LEADER_REQUIRED = "TEAM_MOMENTUM_LEADER_REQUIRED";
export const TEAM_MOMENTUM_PLAN_REQUIRED = "TEAM_MOMENTUM_PLAN_REQUIRED";

export class TeamMomentumAccessError extends Error {
  constructor(
    readonly status: 403 | 404,
    readonly code:
      | "WORKSPACE_MEMBERSHIP_REQUIRED"
      | typeof TEAM_MOMENTUM_LEADER_REQUIRED
      | typeof TEAM_MOMENTUM_PLAN_REQUIRED
      | "MEMBER_NOT_FOUND",
    message: string,
  ) {
    super(message);
  }
}

type MemberRow = {
  id: string;
  userId: string;
  role: string;
  currentStreak: number;
  personalBestStreak: number;
  momentumRunStartedAt: Date | null;
  momentumLastQualifiedAt: Date | null;
  user: {
    name: string;
    email: string;
    image: string | null;
  };
};

type CreditRow = {
  id: string;
  sourceTaskId: string;
  creditedUserId: string;
  sourceTaskTitle: string | null;
  sourceTaskIncognito: boolean;
  dueAt: Date;
  completedAt: Date;
  onTime: boolean;
};

type TaskRow = {
  id: string;
  title: string;
  incognito: boolean;
  priority: string;
  status: string;
  isJoint: boolean;
  dueDate: Date | null;
};

export function teamMomentumPlanEnabled(
  access: Pick<WorkspaceAccessState, "hasTeamFeatures" | "status">,
): boolean {
  return access.hasTeamFeatures && (access.status === "active" || access.status === "trialing");
}

export function assertTeamMomentumAccess(
  membership: { role: string } | null | undefined,
  access?: Pick<WorkspaceAccessState, "hasTeamFeatures" | "status">,
  scope: "summary" | "coaching" = "coaching",
): void {
  if (!membership) {
    throw new TeamMomentumAccessError(
      403,
      "WORKSPACE_MEMBERSHIP_REQUIRED",
      "Active workspace membership is required.",
    );
  }
  if (
    scope === "coaching" &&
    !canAccessWorkspaceManagerInsights(membership.role)
  ) {
    throw new TeamMomentumAccessError(
      403,
      TEAM_MOMENTUM_LEADER_REQUIRED,
      "Only workspace owners and team leaders can view another member's task details.",
    );
  }
  if (!access || !teamMomentumPlanEnabled(access)) {
    throw new TeamMomentumAccessError(
      403,
      TEAM_MOMENTUM_PLAN_REQUIRED,
      "Stars requires an active trial or paid Team plan.",
    );
  }
}

export function calendarMonthRange(now: Date, rawTimeZone?: string | null) {
  const timeZone = resolveTimeZone(rawTimeZone);
  const localDay = calendarDayFromInstant(now, timeZone);
  const [year = 1970, month = 1] = localDay.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  const startDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDay = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`;
  return {
    timeZone,
    start: instantFromCalendarDateAndTime(startDay, 0, 0, timeZone),
    end: instantFromCalendarDateAndTime(endDay, 0, 0, timeZone),
  };
}

export function calendarWeekStart(now: Date, timeZone: string, weekStartsOn: WorkspaceWeekStartsOn) {
  const day = new Date(`${calendarDayFromInstant(now, timeZone)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() - weekStartsOn + 7) % 7);
  return instantFromCalendarDateAndTime(day.toISOString().slice(0, 10), 0, 0, timeZone);
}

function toMemberSummary(
  member: MemberRow,
  completedThisMonth: number,
  overdueTaskCount: number,
  late: { title: string | null; incognito: boolean } | undefined,
): TeamMomentumMemberSummary {
  const currentStars = member.currentStreak;
  const personalBestStars = Math.max(member.personalBestStreak, currentStars);
  const segment = starsMilestoneSegment(currentStars);
  return {
    teamMemberId: member.id,
    userId: member.userId,
    name: member.user.name,
    email: member.user.email,
    image: member.user.image,
    role: member.role,
    currentStreak: currentStars,
    currentStars,
    personalBestStreak: personalBestStars,
    personalBestStars,
    nextMilestone: segment.nextMilestone,
    remainingToMilestone: segment.remainingToMilestone,
    needsNudge: currentStars === 0,
    momentumRunStartedAt: member.momentumRunStartedAt?.toISOString() ?? null,
    momentumLastQualifiedAt: member.momentumLastQualifiedAt?.toISOString() ?? null,
    completedThisMonth,
    overdueTaskCount,
    latestLateTaskTitle: late?.incognito ? null : late?.title ?? null,
    latestLateTaskIncognito: late?.incognito ?? false,
  };
}

const WEEK_MS = 7 * DAY_MS;
const DUE_SOON_MS = 7 * DAY_MS;

type SummaryCredit = {
  creditedUserId: string;
  completedAt: Date;
  onTime?: boolean;
  sourceTaskId?: string;
  sourceTaskTitle?: string | null;
  sourceTaskIncognito?: boolean;
};

function inRange(value: Date, start: Date, end: Date) {
  return value >= start && value < end;
}

function countOnTime(credits: SummaryCredit[], start: Date, end: Date) {
  return credits.filter(
    (credit) => credit.onTime !== false && inRange(credit.completedAt, start, end),
  ).length;
}

export function buildMomentumDashboard(input: {
  monthStart: Date;
  monthEnd: Date;
  previousMonthStart: Date;
  previousMonthEnd: Date;
  now: Date;
  credits: SummaryCredit[];
  openTasks: Array<{ id: string; dueDate: Date | null }>;
}): TeamMomentumDashboardStats {
  const onTimeCompletions = countOnTime(input.credits, input.monthStart, input.monthEnd);
  const previousOnTimeCompletions = countOnTime(
    input.credits,
    input.previousMonthStart,
    input.previousMonthEnd,
  );
  const weeks: TeamMomentumDashboardStats["weeks"] = [];
  for (let cursor = input.monthStart.getTime(); cursor < input.monthEnd.getTime(); cursor += WEEK_MS) {
    const start = new Date(cursor);
    const end = new Date(Math.min(input.monthEnd.getTime(), cursor + WEEK_MS));
    const inWeek = input.credits.filter((credit) => inRange(credit.completedAt, start, end));
    weeks.push({
      start: start.toISOString(),
      onTime: inWeek.filter((credit) => credit.onTime !== false).length,
      total: inWeek.length,
    });
  }

  const onTimeTaskIds = new Set<string>();
  for (const credit of input.credits) {
    if (credit.onTime === false || !credit.sourceTaskId) continue;
    if (!inRange(credit.completedAt, input.monthStart, input.monthEnd)) continue;
    onTimeTaskIds.add(credit.sourceTaskId);
  }

  const dueSoonEnd = input.now.getTime() + DUE_SOON_MS;
  const overdueIds = new Set<string>();
  const dueSoonIds = new Set<string>();
  for (const task of input.openTasks) {
    if (!task.dueDate) continue;
    const due = task.dueDate.getTime();
    if (due < input.now.getTime()) overdueIds.add(task.id);
    else if (due < dueSoonEnd) dueSoonIds.add(task.id);
  }

  return {
    onTimeCompletions,
    previousOnTimeCompletions,
    onTimeChangePercent:
      previousOnTimeCompletions === 0
        ? null
        : Math.round(((onTimeCompletions - previousOnTimeCompletions) / previousOnTimeCompletions) * 100),
    weeks,
    taskStatus: {
      onTime: onTimeTaskIds.size,
      dueSoon: dueSoonIds.size,
      overdue: overdueIds.size,
    },
  };
}

export function buildTeamMomentumSummary(input: {
  teamId: string;
  now: Date;
  weekStart?: Date;
  monthStart: Date;
  monthEnd: Date;
  previousMonthStart: Date;
  previousMonthEnd: Date;
  members: MemberRow[];
  credits: SummaryCredit[];
  overdueAssignments: Array<{ userId: string }>;
  openTasks?: Array<{ id: string; dueDate: Date | null }>;
}): TeamMomentumLeaderSummary {
  const historyUserIds = new Set(input.credits.map((credit) => credit.creditedUserId));
  const monthCounts = new Map<string, number>();
  const weekCounts = new Map<string, number>();
  for (const credit of input.credits) {
    if (credit.completedAt >= input.monthStart && credit.completedAt < input.monthEnd) {
      monthCounts.set(credit.creditedUserId, (monthCounts.get(credit.creditedUserId) ?? 0) + 1);
    }
    if (input.weekStart && credit.completedAt >= input.weekStart && credit.completedAt <= input.now) {
      weekCounts.set(credit.creditedUserId, (weekCounts.get(credit.creditedUserId) ?? 0) + 1);
    }
  }
  const lateByUser = new Map<string, { at: number; title: string | null; incognito: boolean }>();
  for (const credit of input.credits) {
    if (credit.onTime !== false) continue;
    const at = credit.completedAt.getTime();
    const current = lateByUser.get(credit.creditedUserId);
    if (current && current.at >= at) continue;
    lateByUser.set(credit.creditedUserId, {
      at,
      title: credit.sourceTaskIncognito ? null : credit.sourceTaskTitle ?? null,
      incognito: credit.sourceTaskIncognito === true,
    });
  }
  const overdueCounts = new Map<string, number>();
  for (const assignment of input.overdueAssignments) {
    overdueCounts.set(assignment.userId, (overdueCounts.get(assignment.userId) ?? 0) + 1);
  }

  const notEnoughActivity: TeamMomentumLeaderSummary["notEnoughActivity"]["members"] = [];

  const members = input.members
    .filter((item) => item.role !== "owner")
    .map((member) => ({
      ...toMemberSummary(
        member,
        monthCounts.get(member.userId) ?? 0,
        overdueCounts.get(member.userId) ?? 0,
        lateByUser.get(member.userId),
      ),
      ...(input.weekStart ? { starsThisWeek: weekCounts.get(member.userId) ?? 0 } : {}),
    }))
    .sort((left, right) => {
      // Needs nudge first, then fewest stars, then name.
      if (left.needsNudge !== right.needsNudge) {
        return left.needsNudge ? -1 : 1;
      }
      if (left.currentStars !== right.currentStars) {
        return left.currentStars - right.currentStars;
      }
      const nameOrder = left.name.localeCompare(right.name, undefined, {
        sensitivity: "base",
      });
      return nameOrder || left.email.localeCompare(right.email) ||
        left.userId.localeCompare(right.userId);
    });

  for (const summary of members) {
    if (!historyUserIds.has(summary.userId) || summary.currentStars === 0) {
      notEnoughActivity.push({ ...summary, reason: "no_qualifying_completions" });
    }
  }

  const withStars = members.filter((row) => row.currentStars > 0).length;
  const needsNudgeCount = members.filter((row) => row.needsNudge).length;

  return {
    teamId: input.teamId,
    generatedAt: input.now.toISOString(),
    activeWindowDays: ACTIVE_WINDOW_DAYS,
    activeCount: withStars,
    eligibleCount: members.length,
    roster: members,
    needsNudgeCount,
    groups: { strong: [], building: [], readyToRebuild: [] },
    notEnoughActivity: { count: notEnoughActivity.length, members: notEnoughActivity },
    coachingVisible: true,
    dashboard: buildMomentumDashboard({
      now: input.now,
      monthStart: input.monthStart,
      monthEnd: input.monthEnd,
      previousMonthStart: input.previousMonthStart,
      previousMonthEnd: input.previousMonthEnd,
      credits: input.credits,
      openTasks: input.openTasks ?? [],
    }),
  };
}

function withoutCoachingDetails<T extends TeamMomentumMemberSummary>(member: T): T {
  return {
    ...member,
    overdueTaskCount: 0,
    latestLateTaskTitle: null,
    latestLateTaskIncognito: false,
  };
}

/** Members see the crew rhythm. Overdue counts and late-task names stay with leaders. */
export function presentMomentumSummaryForViewer(
  summary: TeamMomentumLeaderSummary,
  coachingVisible: boolean,
): TeamMomentumLeaderSummary {
  if (coachingVisible) return { ...summary, coachingVisible: true };
  return {
    ...summary,
    coachingVisible: false,
    roster: summary.roster.map(withoutCoachingDetails),
    groups: {
      strong: [],
      building: [],
      readyToRebuild: [],
    },
    notEnoughActivity: {
      ...summary.notEnoughActivity,
      members: summary.notEnoughActivity.members.map(withoutCoachingDetails),
    },
    dashboard: {
      ...summary.dashboard,
      taskStatus: { ...summary.dashboard.taskStatus, overdue: 0 },
    },
  };
}

function normalizePriority(priority: string): TeamMomentumTaskSummary["priority"] {
  return priority === "low" || priority === "high" || priority === "urgent"
    ? priority
    : "medium";
}

function taskBase(task: TaskRow): TeamMomentumTaskSummary {
  return {
    id: task.id,
    title: task.incognito ? null : task.title,
    incognito: task.incognito,
    priority: normalizePriority(task.priority),
    status: task.status,
    isJoint: task.isJoint,
  };
}

function completionEvidence(
  credit: CreditRow,
  availableTaskIds: ReadonlySet<string>,
): TeamMomentumCompletionEvidence {
  return {
    creditId: credit.id,
    sourceTaskId: credit.sourceTaskId,
    sourceTaskAvailable: availableTaskIds.has(credit.sourceTaskId),
    title: credit.sourceTaskIncognito ? null : credit.sourceTaskTitle,
    incognito: credit.sourceTaskIncognito,
    dueAt: credit.dueAt.toISOString(),
    completedAt: credit.completedAt.toISOString(),
    onTime: credit.onTime,
  };
}

function newestFirst(a: CreditRow, b: CreditRow): number {
  return b.completedAt.getTime() - a.completedAt.getTime() || b.id.localeCompare(a.id);
}

export function buildTeamMomentumMemberDetail(input: {
  teamId: string;
  now: Date;
  monthStart: Date;
  monthEnd: Date;
  member: MemberRow;
  credits: CreditRow[];
  tasks: TaskRow[];
  availableTaskIds: ReadonlySet<string>;
  currentRunLimit: number;
  timeZone?: string | null;
}): TeamMomentumMemberDetail {
  const ordered = [...input.credits].sort(newestFirst);
  // Stars: every credit counts — show newest completions, not an on-time-only run.
  const currentRunCredits = ordered;
  const timeZone = resolveTimeZone(input.timeZone);

  const overdueTasks: TeamMomentumOverdueTaskSummary[] = [];
  const activeTasks: TeamMomentumActiveTaskSummary[] = [];
  for (const task of input.tasks) {
    if (task.dueDate && task.dueDate < input.now) {
      overdueTasks.push({
        ...taskBase(task),
        dueAt: task.dueDate.toISOString(),
        overdueSince: task.dueDate.toISOString(),
      });
    } else {
      activeTasks.push({
        ...taskBase(task),
        dueAt: task.dueDate?.toISOString() ?? null,
      });
    }
  }

  const completedThisMonth = ordered.filter(
    (credit) => credit.completedAt >= input.monthStart && credit.completedAt < input.monthEnd,
  ).length;
  const member = toMemberSummary(
    input.member,
    completedThisMonth,
    overdueTasks.length,
    undefined,
  );
  const hasHistory = ordered.length > 0;
  const returnedRun = currentRunCredits.slice(0, input.currentRunLimit);
  const segment = starsMilestoneSegment(member.currentStars);
  const todayLocalDay = calendarDayFromInstant(input.now, timeZone);
  const completionDays = ordered.map((credit) =>
    calendarDayFromInstant(credit.completedAt, timeZone),
  );
  const dayStreak = computeStarsDayStreak(completionDays, todayLocalDay);
  const journey = buildStarsJourney(member.currentStars);

  return {
    teamId: input.teamId,
    generatedAt: input.now.toISOString(),
    activeWindowDays: ACTIVE_WINDOW_DAYS,
    member,
    active: member.currentStars > 0,
    band: null,
    notEnoughActivityReason: hasHistory ? null : "no_qualifying_completions",
    nextMilestone: segment.nextMilestone,
    remainingToMilestone: segment.remainingToMilestone,
    filledInSegment: segment.filledInSegment,
    segmentSize: segment.segmentSize,
    dayStreak,
    journey,
    currentRun: {
      startedAt: input.member.momentumRunStartedAt?.toISOString() ?? null,
      lastQualifiedAt: input.member.momentumLastQualifiedAt?.toISOString() ?? null,
      totalCount: currentRunCredits.length,
      returnedCount: returnedRun.length,
      truncated: returnedRun.length < currentRunCredits.length,
      completions: returnedRun.map((credit) =>
        completionEvidence(credit, input.availableTaskIds),
      ),
    },
    latestStreakBreakingLateCompletion: null,
    activeTasks,
    overdueTasks,
  };
}

const memberSelect = {
  id: true,
  userId: true,
  role: true,
  currentStreak: true,
  personalBestStreak: true,
  momentumRunStartedAt: true,
  momentumLastQualifiedAt: true,
  user: { select: { name: true, email: true, image: true } },
} as const;

const creditSelect = {
  id: true,
  sourceTaskId: true,
  creditedUserId: true,
  sourceTaskTitle: true,
  sourceTaskIncognito: true,
  dueAt: true,
  completedAt: true,
  onTime: true,
} as const;

async function authorize(
  teamId: string,
  viewerUserId: string,
  now: Date,
  db: PrismaClient,
  scope: "summary" | "coaching",
) {
  const membership = await db.teamMember.findUnique({
    where: { userId_teamId: { userId: viewerUserId, teamId } },
    select: { role: true, user: { select: { timezone: true } } },
  });
  const access = await getWorkspaceAccess(teamId, now, db);
  assertTeamMomentumAccess(membership, access, scope);
  return membership!;
}

async function authorizeMemberDetail(
  teamId: string,
  memberUserId: string,
  viewerUserId: string,
  now: Date,
  db: PrismaClient,
) {
  if (memberUserId !== viewerUserId) {
    return authorize(teamId, viewerUserId, now, db, "coaching");
  }
  const membership = await db.teamMember.findUnique({
    where: { userId_teamId: { userId: viewerUserId, teamId } },
    select: { role: true, user: { select: { timezone: true } } },
  });
  if (!membership) {
    throw new TeamMomentumAccessError(
      403,
      "WORKSPACE_MEMBERSHIP_REQUIRED",
      "Active workspace membership is required.",
    );
  }
  const access = await getWorkspaceAccess(teamId, now, db);
  if (!teamMomentumPlanEnabled(access)) {
    throw new TeamMomentumAccessError(
      403,
      TEAM_MOMENTUM_PLAN_REQUIRED,
      "Stars requires an active trial or paid Team plan.",
    );
  }
  return membership;
}

export async function getTeamMomentumSummary(
  teamId: string,
  viewerUserId: string,
  now = new Date(),
  db: PrismaClient = prisma,
): Promise<TeamMomentumLeaderSummary> {
  const membership = await authorize(teamId, viewerUserId, now, db, "summary");
  const coachingVisible = canAccessWorkspaceManagerInsights(membership.role);
  const [timeZone, workspace] = await Promise.all([
    getWorkspaceTimeZone(db, teamId),
    db.team.findUnique({ where: { id: teamId }, select: { weekStartsOn: true } }),
  ]);
  const month = calendarMonthRange(now, timeZone);
  const previousMonth = calendarMonthRange(new Date(month.start.getTime() - DAY_MS), timeZone);
  const members = await db.teamMember.findMany({
    where: { teamId, role: { not: "owner" } },
    select: memberSelect,
  });
  const userIds = members.map((member) => member.userId);
  const [credits, overdueAssignments, openTasks] = userIds.length
    ? await Promise.all([
        db.momentumCompletionCredit.findMany({
          where: { teamId, creditedUserId: { in: userIds }, revokedAt: null },
          select: {
            creditedUserId: true,
            completedAt: true,
            onTime: true,
            sourceTaskId: true,
            sourceTaskTitle: true,
            sourceTaskIncognito: true,
          },
        }),
        coachingVisible
          ? db.taskAssignment.findMany({
              where: {
                userId: { in: userIds },
                task: {
                  teamId,
                  kind: "workspace_task",
                  status: { not: "done" },
                  archivedAt: null,
                  dueDate: { lt: now },
                },
              },
              select: { userId: true },
            })
          : Promise.resolve([]),
        db.task.findMany({
          where: {
            teamId,
            kind: "workspace_task",
            status: { not: "done" },
            archivedAt: null,
            dueDate: { not: null },
            assignments: { some: { userId: { in: userIds } } },
          },
          select: { id: true, dueDate: true },
        }),
      ])
    : [[], [], []];

  return presentMomentumSummaryForViewer(
    buildTeamMomentumSummary({
      teamId,
      now,
      weekStart: calendarWeekStart(now, timeZone, resolveWorkspaceWeekStartsOn(workspace?.weekStartsOn)),
      monthStart: month.start,
      monthEnd: month.end,
      previousMonthStart: previousMonth.start,
      previousMonthEnd: previousMonth.end,
      members,
      credits,
      overdueAssignments,
      openTasks,
    }),
    coachingVisible,
  );
}

export async function getTeamMomentumMemberDetail(
  teamId: string,
  memberUserId: string,
  viewerUserId: string,
  currentRunLimit = 50,
  now = new Date(),
  db: PrismaClient = prisma,
): Promise<TeamMomentumMemberDetail> {
  await authorizeMemberDetail(
    teamId,
    memberUserId,
    viewerUserId,
    now,
    db,
  );
  const member = await db.teamMember.findUnique({
    where: { userId_teamId: { userId: memberUserId, teamId } },
    select: memberSelect,
  });
  // Stars personal path is available to every workspace member, including owners.
  if (!member) {
    throw new TeamMomentumAccessError(
      404,
      "MEMBER_NOT_FOUND",
      "Active team member not found.",
    );
  }

  const timeZone = await getWorkspaceTimeZone(db, teamId);
  const month = calendarMonthRange(now, timeZone);
  const [credits, tasks] = await Promise.all([
    db.momentumCompletionCredit.findMany({
      where: { teamId, creditedUserId: memberUserId, revokedAt: null },
      select: creditSelect,
    }),
    db.task.findMany({
      where: {
        teamId,
        kind: "workspace_task",
        status: { not: "done" },
        archivedAt: null,
        assignments: { some: { userId: memberUserId } },
      },
      select: {
        id: true,
        title: true,
        incognito: true,
        priority: true,
        status: true,
        isJoint: true,
        dueDate: true,
      },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    }),
  ]);
  const availableTasks = credits.length
    ? await db.task.findMany({
        where: { teamId, id: { in: [...new Set(credits.map((credit) => credit.sourceTaskId))] } },
        select: { id: true },
      })
    : [];

  return buildTeamMomentumMemberDetail({
    teamId,
    now,
    monthStart: month.start,
    monthEnd: month.end,
    member,
    credits,
    tasks,
    availableTaskIds: new Set(availableTasks.map((task) => task.id)),
    currentRunLimit,
    timeZone,
  });
}
