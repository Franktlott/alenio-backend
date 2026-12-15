import { expect, test } from "bun:test";
import type { FormOccurrence } from "./forms";
import type { Task } from "./types";
import { ONEONE_FEEDBACK_MARKER } from "./one-on-one-feedback";
import {
  operationsAgendaCarryOverOverdue,
  operationsAgendaDueMonths,
  operationsAgendaExecution,
  operationsWeekStart,
  workspaceAgendaWeek,
} from "./workspace-overview-agenda";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 15).toISOString();
function task(id: string, dueDate?: string, extra: Partial<Task> = {}): Task {
  const creator = { id: "user", name: "User", email: "user@example.com", createdAt: at(1, 8), updatedAt: at(1, 8) };
  return {
    id, title: id, dueDate, status: "todo", priority: "medium", kind: "location_task", teamId: "team",
    createdAt: at(1, 8), updatedAt: at(1, 8), assignments: [], subtasks: [], creatorId: creator.id, creator, ...extra,
  };
}

test("uses a Sunday-first week that can cross a month boundary", () => {
  const days = workspaceAgendaWeek([], new Date(2026, 11, 1, 9));
  expect(days.map((day) => day.iso)).toEqual([
    "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02",
    "2026-12-03", "2026-12-04", "2026-12-05",
  ]);
});

test("can show a different week while overdue still uses now", () => {
  const now = new Date(2026, 11, 11, 12);
  const days = workspaceAgendaWeek([
    task("Last week", "2026-12-04"),
    task("This week", "2026-12-11"),
  ], now, new Date(2026, 11, 4, 12));
  expect(days.map((day) => day.iso)[0]).toBe("2026-11-29");
  expect(days[5]?.overdue.map((item) => item.title)).toEqual(["Last week"]);
  expect(days.every((day) => day.upcoming.every((item) => item.title !== "This week"))).toBe(true);
});

test("can build a Monday-start week", () => {
  const days = workspaceAgendaWeek([], new Date(2026, 11, 11, 12), new Date(2026, 11, 11, 12), 1);
  expect(days.map((day) => day.iso)).toEqual([
    "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10",
    "2026-12-11", "2026-12-12", "2026-12-13",
  ]);
});

test("groups workspace tasks, keeps completions, and excludes private or undated work", () => {
  const days = workspaceAgendaWeek([
    task("Briefing", at(11, 14)),
    task("Early", at(11, 8), { status: "done" }),
    task("Restock", "2026-12-11"),
    task("Personal", at(11, 15), { kind: "reminder" }),
    task("Undated"),
    task("Invalid", "invalid"),
    task("Archived", at(11, 14), { status: "done", archivedAt: at(11, 16) }),
  ], new Date(2026, 11, 11, 12));
  const friday = days[5]!;
  expect(friday.completed.map((item) => [item.title, item.status])).toEqual([["Early", "Done"]]);
  expect(friday.upcoming.map((item) => item.title)).toEqual(["Briefing", "Restock"]);
  expect(friday.overdue).toEqual([]);
  expect(friday.count).toBe(3);
});

test("excludes check-in follow-ups by link or legacy feedback metadata, not by title", () => {
  const friday = workspaceAgendaWeek([
    task("Action item", at(11, 8), { oneOnOneMeetingId: "meeting" }),
    task("Development notes", at(11, 14), { oneOnOneMeeting: { id: "meeting" } }),
    task("Legacy follow-up", "2026-12-11", {
      description: `${ONEONE_FEEDBACK_MARKER}\n${JSON.stringify({
        meetingId: "meeting", fieldId: "feedback", teamId: "team", memberUserId: "user",
      })}`,
    }),
    task("Check in with delivery driver", "2026-12-11"),
  ], new Date(2026, 11, 11, 12))[5]!;
  expect(friday.count).toBe(1);
  expect(friday.upcoming.map((item) => item.title)).toEqual(["Check in with delivery driver"]);
});

test("shows only the shared Workspace task type, including in counts", () => {
  const assigned = task("Assigned to me", at(11, 8), { kind: "workspace_task" });
  assigned.assignments = [{ id: "assignment", userId: assigned.creatorId, user: assigned.creator }];
  const friday = workspaceAgendaWeek([
    assigned,
    task("Assigned type without an assignee", at(11, 14), { kind: "workspace_task" }),
    task("Completed assigned task", "2026-12-11", { kind: "workspace_task", status: "done" }),
    task("Older assigned payload", "2026-12-11", { kind: undefined }),
    task("Shared handover", "2026-12-11"),
  ], new Date(2026, 11, 11, 12))[5]!;
  expect(friday.count).toBe(1);
  expect(friday.overdue).toEqual([]);
  expect(friday.completed).toEqual([]);
  expect(friday.upcoming.map((item) => item.title)).toEqual(["Shared handover"]);
});

test("keeps unfinished tasks on their due day instead of rolling them into today", () => {
  const days = workspaceAgendaWeek([
    task("Backlog", "2026-11-30"),
    task("Yesterday", "2026-12-10"),
    task("This morning", at(11, 8)),
    task("Still due today", "2026-12-11"),
    task("Tomorrow", at(12, 8)),
  ], new Date(2026, 11, 11, 12));
  expect(days[4]?.overdue.map((item) => item.title)).toEqual(["Yesterday"]);
  expect(days[5]?.overdue.map((item) => item.title)).toEqual(["This morning"]);
  expect(days[5]?.upcoming.map((item) => item.title)).toEqual(["Still due today"]);
  expect(days[5]?.count).toBe(2);
  expect(days[6]?.upcoming.map((item) => item.title)).toEqual(["Tomorrow"]);
});

test("uses shared checklist progress and keeps started late tasks in Overdue only", () => {
  const started = task("Closing checklist", at(11, 17));
  const late = task("Opening checklist", at(11, 8));
  for (const entry of [started, late]) {
    entry.subtasks = [
      {
        id: `${entry.id}-1`, taskId: entry.id, title: "First", order: 0, createdAt: at(1, 8), completed: false,
        completions: [{ id: "completion", subtaskId: `${entry.id}-1`, userId: entry.creatorId, user: entry.creator, completedAt: at(11, 7) }],
      },
      { id: `${entry.id}-2`, taskId: entry.id, title: "Second", order: 1, createdAt: at(1, 8), completed: false },
    ];
  }
  const friday = workspaceAgendaWeek([started, late], new Date(2026, 11, 11, 12))[5]!;
  expect(friday.inProgress.map((item) => [item.title, item.progress])).toEqual([
    ["Closing checklist", { completed: 1, total: 2 }],
  ]);
  expect(friday.overdue.map((item) => item.title)).toEqual(["Opening checklist"]);
  expect(friday.upcoming).toEqual([]);
  expect(friday.count).toBe(2);
});

test("requests both months for a week spanning New Year", () => {
  expect(operationsAgendaDueMonths(operationsWeekStart(new Date(2026, 11, 31)))).toEqual([
    { year: 2026, month: 11 }, { year: 2027, month: 0 },
  ]);
});

test("keeps the latest task when open and completed queries overlap", () => {
  const original = task("Inventory", "2026-12-11");
  const edited = { ...original, status: "done" as const, updatedAt: at(11, 10) };
  const friday = workspaceAgendaWeek([edited, original], new Date(2026, 11, 11, 12))[5]!;
  expect(friday.count).toBe(1);
  expect(friday.completed[0]?.status).toBe("Done");
});

test("surfaces previous-day overdue for today without counting them in that day's total", () => {
  const now = new Date(2026, 11, 11, 12);
  const carry = operationsAgendaCarryOverOverdue(
    [
      task("Backlog", "2026-11-30"),
      task("Yesterday", "2026-12-10"),
      task("Still due today", "2026-12-11"),
      task("Done yesterday", "2026-12-10", { status: "done" }),
      task("Tomorrow", "2026-12-12"),
    ],
    now,
    "2026-12-11",
  );
  expect(carry.map((item) => item.title)).toEqual(["Backlog", "Yesterday"]);
  const friday = workspaceAgendaWeek(
    [
      task("Backlog", "2026-11-30"),
      task("Yesterday", "2026-12-10"),
      task("Still due today", "2026-12-11"),
    ],
    now,
  )[5]!;
  expect(friday.count).toBe(1);
  expect(friday.upcoming.map((item) => item.title)).toEqual(["Still due today"]);
});

test("execution states: empty dash, zero, partial, and complete", () => {
  expect(operationsAgendaExecution(0, 0)).toEqual({
    state: "empty",
    completed: 0,
    total: 0,
    percent: null,
    ratio: 0,
  });
  expect(operationsAgendaExecution(0, 4).state).toBe("zero");
  expect(operationsAgendaExecution(0, 4).percent).toBe(0);
  expect(operationsAgendaExecution(1, 4)).toMatchObject({
    state: "partial",
    completed: 1,
    total: 4,
    percent: 25,
  });
  expect(operationsAgendaExecution(4, 4)).toEqual({
    state: "complete",
    completed: 4,
    total: 4,
    percent: 100,
    ratio: 1,
  });
});

test("tags agenda items as workspace_task for future operational sources", () => {
  const friday = workspaceAgendaWeek(
    [task("Shared handover", "2026-12-11")],
    new Date(2026, 11, 11, 12),
  )[5]!;
  expect(friday.upcoming[0]?.source).toBe("workspace_task");
  expect(friday.upcoming[0]?.id).toBe("Shared handover");
});

function occurrence(id: string, day: number, status: FormOccurrence["status"], extra: Partial<FormOccurrence> = {}): FormOccurrence {
  return {
    id, formId: `form-${id}`, title: id,
    windowStart: new Date(2026, 11, day, 8).toISOString(), dueAt: new Date(2026, 11, day, 10).toISOString(),
    graceEndsAt: new Date(2026, 11, day, 10, 30).toISOString(), status, assigneeUserId: "", completionMode: "SHARED",
    completedAt: null, completedByUserId: null, completedByName: null, responseId: null, ...extra,
  };
}

test("scheduled forms and checklists are single execution items that sit beside tasks", () => {
  const now = new Date(2026, 11, 11, 9);
  const days = workspaceAgendaWeek([task("Restock", at(11, 14))], now, now, 0, [
    occurrence("Opening", 11, "AVAILABLE"),
    occurrence("Closing", 11, "UPCOMING", { dueAt: new Date(2026, 11, 11, 22).toISOString(), windowStart: new Date(2026, 11, 11, 20).toISOString() }),
    occurrence("Temps", 11, "COMPLETED"),
    occurrence("Walk", 10, "MISSED"),
    occurrence("Paused", 11, "CANCELLED"),
  ]);
  const today = days.find((day) => day.iso === "2026-12-11")!;
  expect(today.upcoming.map((item) => item.title).sort()).toEqual(["Closing", "Opening", "Restock"]);
  expect(today.completed.map((item) => item.title)).toEqual(["Temps"]);
  // Tasks plus occurrences count once each; cancelled work never counts.
  expect(today.count).toBe(4);
  expect(today.upcoming.find((item) => item.title === "Opening")).toMatchObject({ source: "form" });
  expect(days.find((day) => day.iso === "2026-12-10")!.overdue.map((item) => item.title)).toEqual(["Walk"]);
  expect(days.find((day) => day.iso === "2026-12-10")!.overdue[0]).toMatchObject({ source: "form" });
});

test("an open occurrence past its due time is overdue, and missed ones carry over to today", () => {
  const now = new Date(2026, 11, 11, 11);
  const days = workspaceAgendaWeek([], now, now, 0, [occurrence("Late", 11, "AVAILABLE")]);
  expect(days.find((day) => day.iso === "2026-12-11")!.overdue.map((item) => item.title)).toEqual(["Late"]);
  const carry = operationsAgendaCarryOverOverdue([], now, "2026-12-11", [
    occurrence("Yesterday", 10, "MISSED"), occurrence("Done", 9, "COMPLETED_LATE"), occurrence("Today", 11, "MISSED"),
  ]);
  expect(carry.map((item) => item.title)).toEqual(["Yesterday"]);
});
