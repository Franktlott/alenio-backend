import { datedItemLocalIso, holidayLocalIso } from "@/lib/calendar-month-view";
import { eventCalendarDayRange } from "@/lib/calendar-grid";
import { eventShowsScheduledTime } from "@/lib/format-event-time";
import type { CalendarEvent, Task } from "@/lib/types";
import type { MemberStatsRow, WorkplaceStandards } from "@/lib/workplace-standards";

export function selectBriefingGoalProgress(
  stats: MemberStatsRow | undefined,
  standards: WorkplaceStandards,
) {
  if (stats?.activeDevGoals == null) return undefined;
  const value = Math.max(0, stats.activeDevGoals);
  const compliance = stats.standardsCompliance;
  const minimum = compliance?.minimumActiveGoals ?? standards.minimumActiveGoals;
  const requirement = standards.goalsRequired && compliance?.goalsStatus !== "not_required" && minimum > 0
    ? minimum
    : null;
  return {
    value,
    requirement,
    status: requirement == null ? "not-required" as const : value < requirement ? "below" as const : "met" as const,
  };
}

export function selectBriefingCheckInProgress(
  memberUserIds: readonly string[],
  stats: Readonly<Record<string, MemberStatsRow>> | undefined,
  standards: WorkplaceStandards,
) {
  if (!standards.checkInRequired || !stats) return undefined;
  let value = 0;
  let requirement = 0;
  for (const id of new Set(memberUserIds)) {
    const status = stats[id]?.standardsCompliance?.checkInStatus;
    if (!status || status === "not_required") continue;
    requirement++;
    if (status === "on_track" || status === "due_soon") value++;
  }
  return requirement > 0 ? { value, requirement } : undefined;
}

export function selectClassicDevelopment(
  memberUserIds: readonly string[],
  stats: Readonly<Record<string, MemberStatsRow>> | undefined,
  standards: WorkplaceStandards,
) {
  let goalUnits = 0;
  let goalMembers = 0;
  let onTrackCount = 0;
  let needsAttentionCount = 0;
  let notStartedCount = 0;
  for (const id of new Set(memberUserIds)) {
    const row = stats?.[id];
    if (!row) continue;
    const goals = selectBriefingGoalProgress(row, standards);
    const goalRequirement = goals?.requirement;
    if (goals && goalRequirement) {
      goalMembers++;
      goalUnits += Math.min(1, goals.value / goalRequirement);
    }

    const checkInStatus = row.standardsCompliance?.checkInStatus;
    const checkInApplies = standards.checkInRequired && !!checkInStatus && checkInStatus !== "not_required";
    if (!goalRequirement && !checkInApplies) continue;
    if (row.daysSinceLastOneOnOne == null && row.activeDevGoals === 0) {
      notStartedCount++;
    } else if (goals?.status === "below" || (checkInApplies && checkInStatus !== "on_track")) {
      needsAttentionCount++;
    } else {
      onTrackCount++;
    }
  }
  const checkIns = selectBriefingCheckInProgress(memberUserIds, stats, standards);
  return {
    goalsOnTrackPercent: goalMembers > 0 ? Math.round(goalUnits * 100 / goalMembers) : null,
    checkInsOnTrackPercent: checkIns ? Math.round(checkIns.value * 100 / checkIns.requirement) : null,
    onTrackCount,
    needsAttentionCount,
    notStartedCount,
  };
}

export function isLegacyDateOnlyDeadline(value: string) {
  return /^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.\d+)?(?:Z|[+-]00:00)?)?$/.test(value);
}

export function selectBriefingTasks(tasks: Task[], now: Date) {
  const today = holidayLocalIso(now);
  const open = tasks.filter((task) => task.status !== "done" && !task.archivedAt);
  const dated = open.flatMap((task) => {
    if (!task.dueDate || !Number.isFinite(Date.parse(task.dueDate))) return [];
    return [{
      task,
      day: datedItemLocalIso(task.dueDate),
      sortTime: isLegacyDateOnlyDeadline(task.dueDate) ? 0 : Date.parse(task.dueDate),
    }];
  }).sort((a, b) =>
    a.day.localeCompare(b.day) ||
    a.sortTime - b.sortTime ||
    a.task.title.localeCompare(b.task.title),
  );
  return {
    openCount: open.length,
    overdue: dated.filter(({ day }) => day < today).map(({ task }) => task),
    dueToday: dated.filter(({ day }) => day === today).map(({ task }) => task),
  };
}

export function selectBriefingTaskProgress(active: Task[], completed: Task[], now: Date) {
  const today = holidayLocalIso(now);
  const completedIds = new Set<string>();
  const datedCompletionIds = new Set<string>();
  const onTimeIds = new Set<string>();
  for (const task of completed) {
    if (task.status !== "done" || task.archivedAt || !task.completedAt) continue;
    const completedAt = new Date(task.completedAt);
    if (!Number.isFinite(completedAt.getTime()) || holidayLocalIso(completedAt) !== today) continue;
    completedIds.add(task.id);
    if (!task.dueDate) continue;
    const deadline = Date.parse(task.dueDate);
    if (!Number.isFinite(deadline)) continue;
    datedCompletionIds.add(task.id);
    if (isLegacyDateOnlyDeadline(task.dueDate)
      ? today <= datedItemLocalIso(task.dueDate)
      : completedAt.getTime() <= deadline) {
      onTimeIds.add(task.id);
    }
  }
  const { overdue, dueToday } = selectBriefingTasks(active, now);
  const overdueIds = new Set(overdue.map(({ id }) => id).filter((id) => !completedIds.has(id)));
  const remainingIds = new Set(overdueIds);
  for (const { id } of dueToday) {
    if (!completedIds.has(id)) remainingIds.add(id);
  }
  return {
    value: completedIds.size,
    requirement: completedIds.size + remainingIds.size,
    overdue: overdueIds.size,
    onTime: { value: onTimeIds.size, requirement: datedCompletionIds.size },
  };
}

export type BriefingTaskProgress = ReturnType<typeof selectBriefingTaskProgress>;

function orderedWorkspaceEvents(events: CalendarEvent[], now: Date) {
  const today = holidayLocalIso(now);
  return events.flatMap((event) => {
    const startMs = Date.parse(event.startDate);
    if (!Number.isFinite(startMs) || event.approvalStatus === "rejected") return [];
    const { start, end } = eventCalendarDayRange(event);
    const day = holidayLocalIso(start);
    const lastDay = holidayLocalIso(end);
    if (lastDay < today) return [];
    const endMs = Date.parse(event.endDate ?? event.startDate);
    const timed = eventShowsScheduledTime(event);
    const remaining = timed
      ? (Number.isFinite(endMs) ? endMs : startMs) >= now.getTime()
      : true;
    return [{ event, day, remaining, sortTime: timed ? startMs : 0 }];
  }).sort((a, b) => a.day.localeCompare(b.day) || a.sortTime - b.sortTime);
}

export function selectUpcomingWorkspaceEvents(events: CalendarEvent[], now: Date, limit: number) {
  return orderedWorkspaceEvents(events, now)
    .filter(({ remaining }) => remaining)
    .slice(0, limit)
    .map(({ event }) => event);
}

export function selectBriefingEvents(events: CalendarEvent[], now: Date) {
  const today = holidayLocalIso(now);
  const nextWeek = new Date(now);
  nextWeek.setDate(now.getDate() + 7);
  const weekEnd = holidayLocalIso(nextWeek);
  const scheduled = orderedWorkspaceEvents(events, now);

  return {
    today: scheduled.filter(({ day, remaining }) => day <= today && remaining)
      .map(({ event }) => event),
    next: scheduled.find(({ day }) => day > today)?.event,
    weekCheckIns: scheduled.filter(
      ({ day, event, remaining }) => remaining && day < weekEnd && event.isOneOnOne &&
        event.approvalStatus !== "pending",
    ).length,
  };
}
