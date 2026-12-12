import { describe, expect, test } from "bun:test";
import { selectBriefingCheckInProgress, selectBriefingEvents, selectBriefingGoalProgress, selectBriefingTaskProgress, selectBriefingTasks, selectClassicDevelopment, selectUpcomingWorkspaceEvents } from "./workspace-briefing";
import { DEFAULT_WORKPLACE_STANDARDS } from "./workplace-standards";

const now = new Date(2026, 11, 5, 10);
const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();
const task = (id, dueDate, extras = {}) =>
  ({ id, title: id, dueDate, status: "todo", ...extras });
const event = (id, day, hour, extras = {}) =>
  ({ id, title: id, startDate: at(day, hour), allDay: false, ...extras });

describe("Workspace daily briefing", () => {
  test("keeps date-only deadlines on the displayed calendar day and ignores closed work", () => {
    const result = selectBriefingTasks([
      task("old reminder", "2026-12-03", { kind: "reminder" }),
      task("due today", "2026-12-05"),
      task("midnight due today", "2026-12-05T00:00:00.000Z"),
      task("timed today", at(5, 14)),
      task("tomorrow", at(6, 11)),
      task("undated"),
      task("invalid", "invalid"),
      task("done", "2026-12-04", { status: "done" }),
      task("archived", "2026-12-04", { archivedAt: at(4, 12) }),
    ], now);
    expect(result.overdue.map(({ id }) => id)).toEqual(["old reminder"]);
    expect(result.dueToday.map(({ id }) => id)).toEqual(["due today", "midnight due today", "timed today"]);
    expect(result.openCount).toBe(7);
  });

  test("shows active and remaining events today without repeating them in Coming up", () => {
    const result = selectBriefingEvents([
      event("past", 5, 8),
      event("all day", 5, 0, { allDay: true, startDate: "2026-12-05T00:00:00Z" }),
      event("in progress", 5, 9, { endDate: at(5, 11) }),
      event("later", 5, 13),
      event("tomorrow", 6, 13),
      event("rejected", 5, 11, { approvalStatus: "rejected" }),
    ], now);
    expect(result.today.map(({ id }) => id)).toEqual(["all day", "in progress", "later"]);
    expect(result.next?.id).toBe("tomorrow");
  });

  test("counts scheduled check-ins in the rolling seven-day window", () => {
    const result = selectBriefingEvents([
      event("past check-in", 5, 8, { isOneOnOne: true }),
      event("today check-in", 5, 11, { isOneOnOne: true }),
      event("next check-in", 11, 17, { isOneOnOne: true }),
      event("pending check-in", 9, 11, { isOneOnOne: true, approvalStatus: "pending" }),
      event("outside window", 12, 11, { isOneOnOne: true }),
      event("regular meeting", 6, 11),
    ], now);
    expect(result.weekCheckIns).toBe(2);
  });

  test("classic upcoming events excludes expired and rejected events and limits live rows", () => {
    const result = selectUpcomingWorkspaceEvents([
      event("tomorrow", 6, 13),
      event("past", 5, 8),
      event("later today", 5, 13),
      event("in progress", 5, 9, { endDate: at(5, 11) }),
      event("rejected", 5, 11, { approvalStatus: "rejected" }),
    ], now, 2);
    expect(result.map(({ id }) => id)).toEqual(["in progress", "later today"]);
  });

  test("shows zero active goals and checks the count against the required minimum", () => {
    const standards = { ...DEFAULT_WORKPLACE_STANDARDS, minimumActiveGoals: 3 };
    expect(selectBriefingGoalProgress({ activeDevGoals: 0 }, standards))
      .toEqual({ value: 0, requirement: 3, status: "below" });
    expect(selectBriefingGoalProgress({ activeDevGoals: 3 }, standards))
      .toEqual({ value: 3, requirement: 3, status: "met" });
    expect(selectBriefingGoalProgress({ activeDevGoals: 4 }, standards))
      .toEqual({ value: 4, requirement: 3, status: "met" });
  });

  test("uses the member's effective minimum and leaves waived or disabled requirements neutral", () => {
    const standards = DEFAULT_WORKPLACE_STANDARDS;
    const stats = { activeDevGoals: 1 };
    expect(selectBriefingGoalProgress({
      ...stats, standardsCompliance: { goalsStatus: "on_track", minimumActiveGoals: 1 },
    }, standards)).toEqual({ value: 1, requirement: 1, status: "met" });
    expect(selectBriefingGoalProgress({
      ...stats, standardsCompliance: { goalsStatus: "not_required", minimumActiveGoals: 2 },
    }, standards)).toEqual({ value: 1, requirement: null, status: "not-required" });
    expect(selectBriefingGoalProgress(stats, { ...standards, goalsRequired: false }))
      .toEqual({ value: 1, requirement: null, status: "not-required" });
    expect(selectBriefingGoalProgress(undefined, standards)).toBeUndefined();
  });

  test("counts current check-ins against the required roster, not the calendar", () => {
    const standards = DEFAULT_WORKPLACE_STANDARDS;
    const stats = {
      current: { standardsCompliance: { checkInStatus: "on_track" } },
      dueSoon: { standardsCompliance: { checkInStatus: "due_soon" } },
      overdue: { standardsCompliance: { checkInStatus: "overdue" } },
      waived: { standardsCompliance: { checkInStatus: "not_required" } },
    };
    expect(selectBriefingCheckInProgress(
      ["current", "dueSoon", "overdue", "waived", "current", "missing"],
      stats,
      standards,
    )).toEqual({ value: 2, requirement: 3 });
    expect(selectBriefingCheckInProgress(["overdue"], stats, standards))
      .toEqual({ value: 0, requirement: 1 });
    expect(selectBriefingCheckInProgress(["waived"], stats, standards)).toBeUndefined();
    expect(selectBriefingCheckInProgress(["current"], stats, { ...standards, checkInRequired: false }))
      .toBeUndefined();
  });

  test("counts today's completions and remaining due or overdue tasks without double-counting", () => {
    const active = [
      task("overdue", "2026-12-04"),
      task("today", "2026-12-05T00:00:00Z"),
      task("stale open", "2026-12-05"),
      task("later", "2026-12-06"),
      task("undated"),
      task("archived", "2026-12-04", { archivedAt: at(5, 9) }),
    ];
    const completed = [
      task("stale open", "2026-12-05", { status: "done", completedAt: at(5, 9) }),
      task("unscheduled done", undefined, { status: "done", completedAt: at(5, 9) }),
      task("yesterday", "2026-12-05", { status: "done", completedAt: at(4, 9) }),
    ];
    expect(selectBriefingTaskProgress(active, completed, now)).toEqual({
      value: 2, requirement: 4, overdue: 1, onTime: { value: 1, requirement: 1 },
    });
    expect(selectBriefingTaskProgress([], [], now)).toEqual({
      value: 0, requirement: 0, overdue: 0, onTime: { value: 0, requirement: 0 },
    });
  });

  test("measures on-time completion only for today's finished tasks with a valid deadline", () => {
    const done = { status: "done", completedAt: at(5, 9) };
    const atDeadline = task("exact deadline", at(5, 9), done);
    const completed = [
      atDeadline,
      atDeadline,
      task("same day legacy", "2026-12-05T00:00:00.000Z", done),
      task("finished early", "2026-12-06", done),
      task("late by time", at(5, 8), done),
      task("late by day", "2026-12-04", done),
      task("no deadline", null, done),
      task("invalid deadline", "invalid", done),
      task("previous completion", at(5, 9), { ...done, completedAt: at(4, 9) }),
      task("archived", at(5, 9), { ...done, archivedAt: at(5, 9) }),
    ];
    expect(selectBriefingTaskProgress([task("pending", at(5, 8))], completed, now).onTime)
      .toEqual({ value: 3, requirement: 5 });
  });

  test("summarizes classic development rings from eligible members and skips missing data", () => {
    const stats = {
      current: { activeDevGoals: 2, daysSinceLastOneOnOne: 4, standardsCompliance: { checkInStatus: "on_track" } },
      dueSoon: { activeDevGoals: 1, daysSinceLastOneOnOne: 20, standardsCompliance: { checkInStatus: "due_soon" } },
      notStarted: { activeDevGoals: 0, standardsCompliance: { checkInStatus: "overdue" } },
      waived: { activeDevGoals: 0, standardsCompliance: { checkInStatus: "not_required", goalsStatus: "not_required" } },
    };
    const standards = { ...DEFAULT_WORKPLACE_STANDARDS, minimumActiveGoals: 2 };
    expect(selectClassicDevelopment(["current", "current", "dueSoon", "notStarted", "waived", "missing"], stats, standards))
      .toEqual({ goalsOnTrackPercent: 50, checkInsOnTrackPercent: 67, onTrackCount: 1, needsAttentionCount: 1, notStartedCount: 1 });
    expect(selectClassicDevelopment(["missing"], undefined, standards))
      .toEqual({ goalsOnTrackPercent: null, checkInsOnTrackPercent: null, onTrackCount: 0, needsAttentionCount: 0, notStartedCount: 0 });
  });
});
