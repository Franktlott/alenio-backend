import { eventCalendarDayRange, calendarDateFromIsoDay } from "@/lib/calendar-grid";
import { hasChosenClock } from "@/lib/schedule-time";
import type { CalendarEvent, Task } from "@/lib/types";
import type { USFederalHoliday } from "@/lib/us-federal-holidays";

const MONTH_WEEK_COUNT = 5;

/** Month grid locked to five week rows (never a sixth). `weekStartsOn`: 0=Sun, 1=Mon. */
export function sundayMonthWeeks(
  year: number,
  month: number,
  weekStartsOn: number = 0,
): Date[][] {
  const start = weekStartsOn === 1 ? 1 : 0;
  const firstWeekday = new Date(year, month, 1).getDay();
  const leading = (firstWeekday - start + 7) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  const cells: Date[] = [];
  for (let i = leading - 1; i >= 0; i--) {
    cells.push(new Date(year, month - 1, prevMonthDays - i));
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(new Date(year, month, day));
  }
  // Finish complete weeks first, then pad out to the locked five-row height.
  while (cells.length % 7 !== 0 || cells.length < MONTH_WEEK_COUNT * 7) {
    const last = cells[cells.length - 1]!;
    cells.push(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1));
  }
  const allWeeks: Date[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    allWeeks.push(cells.slice(i, i + 7));
  }
  if (allWeeks.length <= MONTH_WEEK_COUNT) {
    return allWeeks;
  }
  // Six-week months: five aligned rows, preferring a window that keeps the 1st.
  let bestStart = 0;
  let bestScore = -1;
  const maxStart = allWeeks.length - MONTH_WEEK_COUNT;
  for (let weekIndex = 0; weekIndex <= maxStart; weekIndex++) {
    let inMonth = 0;
    let hasFirst = false;
    for (let w = weekIndex; w < weekIndex + MONTH_WEEK_COUNT; w++) {
      for (const day of allWeeks[w]!) {
        if (day.getMonth() !== month) continue;
        inMonth += 1;
        if (day.getDate() === 1) hasFirst = true;
      }
    }
    const score = (hasFirst ? 1_000 : 0) + inMonth;
    if (score > bestScore) {
      bestScore = score;
      bestStart = weekIndex;
    }
  }
  return allWeeks.slice(bestStart, bestStart + MONTH_WEEK_COUNT);
}

export function isDateOnlyOrUtcMidnight(iso: string): boolean {
  const day = iso.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return true;
  return (
    iso.startsWith(day) &&
    /T00:00:00(\.\d+)?(Z|[+-]00:00)?$/.test(iso.slice(10))
  );
}

/** Local calendar day for date-only deadlines without UTC day-shift. */
export function datedItemLocalIso(iso: string): string {
  if (isDateOnlyOrUtcMidnight(iso)) {
    return iso.slice(0, 10);
  }
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function holidayLocalIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

export function datedTasksOnly(tasks: Task[]): Task[] {
  return tasks.filter((task) => Boolean(task.dueDate));
}

/** Drop dated tasks that already appear as a calendar event on the same local day. */
export function dedupeDatedTasksAgainstEvents(
  tasks: Task[],
  events: CalendarEvent[],
): Task[] {
  const eventTitlesByDay = new Map<string, Set<string>>();
  for (const event of events) {
    const title = normalizeTitle(event.title);
    if (!title) continue;
    const { start, end } = eventCalendarDayRange(event);
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    while (cursor <= last) {
      const iso = holidayLocalIso(cursor);
      const titles = eventTitlesByDay.get(iso) ?? new Set<string>();
      titles.add(title);
      eventTitlesByDay.set(iso, titles);
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  return datedTasksOnly(tasks).filter((task) => {
    if (!task.dueDate) return false;
    const iso = datedItemLocalIso(task.dueDate);
    const titles = eventTitlesByDay.get(iso);
    if (!titles) return true;
    return !titles.has(normalizeTitle(task.title));
  });
}

export function localIsoFromParts(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function eventsOnLocalIso(events: CalendarEvent[], iso: string): CalendarEvent[] {
  const target = calendarDateFromIsoDay(iso);
  return events.filter((event) => {
    const { start, end } = eventCalendarDayRange(event);
    return start <= target && target <= end;
  });
}

export function holidaysOnLocalIso(
  holidays: USFederalHoliday[],
  iso: string,
): USFederalHoliday[] {
  return holidays.filter((holiday) => holidayLocalIso(holiday.date) === iso);
}

export function tasksOnLocalIso(tasks: Task[], iso: string): Task[] {
  return datedTasksOnly(tasks).filter(
    (task) => task.dueDate && datedItemLocalIso(task.dueDate) === iso,
  );
}

type CalendarDeadline = Pick<Task, "id" | "title" | "dueDate" | "status" | "completedAt" | "archivedAt">;

/** First instant an unresolved task is late, using the calendar's local day. */
export function calendarTaskOverdueAt(task: CalendarDeadline): number | null {
  if (!task.dueDate || task.status !== "todo" || task.completedAt || task.archivedAt) return null;
  const due = new Date(task.dueDate);
  if (!Number.isFinite(due.getTime())) return null;
  if (isDateOnlyOrUtcMidnight(task.dueDate) || !hasChosenClock(due)) {
    const end = calendarDateFromIsoDay(datedItemLocalIso(task.dueDate));
    end.setDate(end.getDate() + 1);
    return end.getTime();
  }
  return due.getTime() + 1;
}

/** Partition already-visible task occurrences without changing their scheduled dates. */
export function partitionCalendarTasks<T extends CalendarDeadline>(
  tasks: T[],
  selectedIso: string,
  now: Date,
): { overdue: T[]; agenda: T[] } {
  const todayIso = holidayLocalIso(now);
  const overdue: T[] = [];
  const agenda: T[] = [];
  for (const task of new Map(tasks.map((task) => [task.id, task])).values()) {
    if (!task.dueDate || task.archivedAt) continue;
    if (!Number.isFinite(Date.parse(task.dueDate))) continue;
    const dueDay = datedItemLocalIso(task.dueDate);
    const overdueAt = selectedIso === todayIso ? calendarTaskOverdueAt(task) : null;
    if (overdueAt !== null && dueDay <= todayIso && overdueAt <= now.getTime()) {
      overdue.push(task);
    } else if (dueDay === selectedIso) {
      agenda.push(task);
    }
  }
  const compare = (a: T, b: T) =>
    datedItemLocalIso(a.dueDate!).localeCompare(datedItemLocalIso(b.dueDate!)) ||
    new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime() ||
    a.title.localeCompare(b.title);
  return { overdue: overdue.sort(compare), agenda: agenda.sort(compare) };
}

export function dayHasDotActivity(args: {
  iso: string;
  events: CalendarEvent[];
  tasks: Task[];
}): boolean {
  const { iso } = args;
  return eventsOnLocalIso(args.events, iso).length > 0 || tasksOnLocalIso(args.tasks, iso).length > 0;
}

export function dayHasVisibleActivity(args: {
  iso: string;
  events: CalendarEvent[];
  tasks: Task[];
  holidays: USFederalHoliday[];
}): boolean {
  return (
    dayHasDotActivity(args) || holidaysOnLocalIso(args.holidays, args.iso).length > 0
  );
}

export type AgendaKind = "holiday" | "event" | "task";

export function compareAgendaOrder(
  a: { kind: AgendaKind; allDay?: boolean; startMs?: number; title: string },
  b: { kind: AgendaKind; allDay?: boolean; startMs?: number; title: string },
): number {
  const group = (item: typeof a) => {
    if (item.kind === "task") return 2;
    if (item.allDay || item.kind === "holiday") return 0;
    return 1;
  };
  const groupDelta = group(a) - group(b);
  if (groupDelta !== 0) return groupDelta;
  if (a.kind === "holiday" && b.kind !== "holiday") return -1;
  if (a.kind !== "holiday" && b.kind === "holiday") return 1;
  if ((a.startMs ?? 0) !== (b.startMs ?? 0)) return (a.startMs ?? 0) - (b.startMs ?? 0);
  return a.title.localeCompare(b.title);
}
