import { afterEach, expect, setSystemTime, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { WorkspaceCalendar } from "../src/components/workspace/WorkspaceCalendar";
import type { ApiTask } from "../src/lib/api";
import { calendarOverdueAt, partitionWorkspaceAgenda } from "../src/lib/workspace-calendar-agenda";

const item = (id: string, due: string, kind: "task" | "reminder" | "event" | "holiday" = "task", done = false) => ({
  id, at: new Date(due).toISOString(), kind, done,
});
const now = new Date("2026-09-18T12:00:00");
afterEach(() => setSystemTime());

test("today splits only unresolved overdue occurrences and sorts the remaining agenda chronologically", () => {
  const older = item("series-older", "2026-08-12T23:59:59");
  const earlier = item("series-earlier", "2026-09-18T10:00:00");
  const later = item("series-later", "2026-09-18T16:00:00");
  const reminder = item("reminder", "2026-09-16T10:00:00", "reminder");
  const event = item("event", "2026-09-18T07:00:00", "event");
  const holiday = item("holiday", "2026-09-18T00:00:00", "holiday");
  const done = item("done", "2026-09-18T08:00:00", "task", true);
  const dateOnly = item("date-only", "2026-09-18T23:59:59");
  const exactTime = item("exact-time", "2026-09-18T12:00:00");
  const selected = [holiday, event, later, earlier, exactTime, dateOnly, done, earlier];
  const personal = [done, older, earlier, later, reminder, dateOnly, exactTime, earlier];

  const today = partitionWorkspaceAgenda(selected, personal, true, now);
  expect(today.attention).toEqual([older, reminder, earlier]);
  expect(today.agenda).toEqual([holiday, event, done, exactTime, later, dateOnly]);
  expect(partitionWorkspaceAgenda([older, reminder], personal, false, now))
    .toEqual({ attention: [], agenda: [older, reminder] });

  const completed = { ...earlier, done: true };
  expect(partitionWorkspaceAgenda([completed], [older, completed, later], true, now))
    .toEqual({ attention: [older], agenda: [completed] });
  expect(partitionWorkspaceAgenda([later], [later], true, now))
    .toEqual({ attention: [], agenda: [later] });
});

test("timed and date-only tasks become overdue on their own boundaries", () => {
  expect(calendarOverdueAt(item("timed", "2026-09-18T23:59:00"))).toBe(new Date("2026-09-18T23:59:00").getTime() + 1);
  expect(calendarOverdueAt(item("all-day", "2026-09-18T23:59:59"))).toBe(new Date("2026-09-19T00:00:00").getTime());
  expect(calendarOverdueAt({ ...item("legacy", "2026-09-18"), at: "2026-09-18T00:00:00.000Z" }))
    .toBe(new Date("2026-09-19T00:00:00").getTime());
  expect(calendarOverdueAt(item("event", "2026-09-18T10:00:00", "event"))).toBeNull();
});

test("the calendar renders attention expanded, with icons, assignment and the compact agenda", () => {
  setSystemTime(now);
  const queryClient = new QueryClient();
  queryClient.setQueryData(["workspace", "events", "workspace"], []);
  const assignee = { user: { id: "viewer", name: "Sam Example", image: null } };
  const overdue = new Date(now);
  overdue.setDate(overdue.getDate() - 1);
  overdue.setHours(9, 30, 0, 0);
  const tomorrow = new Date(overdue);
  tomorrow.setDate(tomorrow.getDate() + 2);
  const original: ApiTask = {
    id: "older",
    title: "Overdue stock count",
    description: null,
    dueDate: overdue.toISOString(),
    priority: "high",
    status: "todo",
    completedAt: null,
    recurrenceSeriesId: "series",
    assignments: [assignee],
  };
  const tasks: ApiTask[] = [
    original,
    { ...original, id: "future", title: "Future occurrence", dueDate: tomorrow.toISOString() },
    { ...original, id: "completed", title: "Completed occurrence", status: "done" },
    { ...original, id: "archived", title: "Archived occurrence", archivedAt: overdue.toISOString() },
    { ...original, id: "unassigned", title: "Unassigned occurrence", assignments: [] },
    { ...original, id: "location", title: "Open workspace task", kind: "location_task", assignments: [] },
    { ...original, id: "note", title: "Overdue reminder", kind: "reminder", creatorId: "viewer", assignments: [] },
  ];
  const markup = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <WorkspaceCalendar meId="viewer" teamId="workspace" canManage={false} tasks={tasks} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const agenda = markup.split('<aside class="ws-cal-agenda"')[1]!;
  expect(agenda).toContain("Needs attention");
  expect(agenda).toContain('aria-expanded="true"');
  expect(agenda).toContain("Today’s agenda");
  expect(agenda).toContain("Nothing else scheduled for today.");
  expect(agenda).toContain('aria-label="Open task: Overdue stock count"');
  expect(agenda).toContain('aria-label="Open reminder: Overdue reminder"');
  expect(agenda).toContain("Sam Example");
  expect(agenda).toContain("Open workspace task");
  expect(agenda).toContain("Anyone");
  expect(agenda).toContain("lucide-bell");
  expect(agenda).not.toContain("Future occurrence");
  expect(agenda).not.toContain("Completed occurrence");
  expect(markup).not.toContain("Unassigned occurrence");
  expect(markup).not.toContain("Archived occurrence");
});
