import {
  calendarTaskOverdueAt,
  datedItemLocalIso,
  holidayLocalIso,
  isDateOnlyOrUtcMidnight,
} from "./calendar-month-view";
import type { FormOccurrence } from "./forms";
import { isFeedbackTaskDescription } from "./one-on-one-feedback";
import { hasChosenClock } from "./schedule-time";
import { isSubtaskSharedComplete } from "./subtask-completion";
import { isLocationTask } from "./task-kind";
import type { Task } from "./types";
import {
  resolveWorkspaceWeekStartsOn,
  startOfWorkspaceWeek,
  type WorkspaceWeekStartsOn,
} from "./workspace-week-start";

/**
 * Operational activity sources for the Operations Agenda.
 * Only `workspace_task` (shared location tasks) is wired today; other values
 * reserve the contract for eHACCP, Briefings, Walks, Cascades, and Development.
 */
export type OperationalActivitySource =
  | "workspace_task"
  | "form"
  | "ehaccp"
  | "briefing"
  | "operational_walk"
  | "cascade"
  | "development";

type OperationsAgendaItemBase = {
  id: string;
  title: string;
  at: string;
  timed: boolean;
  status?: "Done" | "Overdue";
  progress: { completed: number; total: number };
};

export type OperationsAgendaTaskItem = OperationsAgendaItemBase & { source: "workspace_task"; task: Task };

/** One scheduled Forms & Checklists occurrence is one execution item; it never becomes a Task row. */
export type OperationsAgendaFormItem = OperationsAgendaItemBase & {
  source: "form";
  occurrence: FormOccurrence;
};

export type OperationsAgendaItem = OperationsAgendaTaskItem | OperationsAgendaFormItem;

export type OperationsAgendaDay = {
  date: Date;
  iso: string;
  overdue: OperationsAgendaItem[];
  inProgress: OperationsAgendaItem[];
  upcoming: OperationsAgendaItem[];
  completed: OperationsAgendaItem[];
  /** Scheduled for this calendar day only (execution denominator). */
  count: number;
};

export type OperationsAgendaExecution =
  | { state: "empty"; completed: 0; total: 0; percent: null; ratio: 0 }
  | { state: "zero" | "partial" | "complete"; completed: number; total: number; percent: number; ratio: number };

/** Keep the Overview strip on the same week as the workspace calendar. */
export function operationsWeekStart(
  date: Date,
  weekStartsOn: number | null | undefined = 0,
) {
  return startOfWorkspaceWeek(date, weekStartsOn);
}

export function operationsAgendaHasTime(dueDate?: string | null) {
  return !!dueDate && !isDateOnlyOrUtcMidnight(dueDate) && hasChosenClock(new Date(dueDate));
}

/** Daily execution from scheduled-for-day items only — never carry-over overdue. */
export function operationsAgendaExecution(
  completed: number,
  total: number,
): OperationsAgendaExecution {
  if (total <= 0) {
    return { state: "empty", completed: 0, total: 0, percent: null, ratio: 0 };
  }
  const safeCompleted = Math.max(0, Math.min(completed, total));
  const ratio = safeCompleted / total;
  const percent = Math.round(ratio * 100);
  if (safeCompleted === 0) {
    return { state: "zero", completed: 0, total, percent: 0, ratio: 0 };
  }
  if (safeCompleted >= total) {
    return { state: "complete", completed: total, total, percent: 100, ratio: 1 };
  }
  return { state: "partial", completed: safeCompleted, total, percent, ratio };
}

function dedupeTasks(tasks: Task[]) {
  const taskById = new Map<string, Task>();
  for (const task of tasks) {
    const previous = taskById.get(task.id);
    if (!previous || Date.parse(task.updatedAt) >= Date.parse(previous.updatedAt)) {
      taskById.set(task.id, task);
    }
  }
  return [...taskById.values()];
}

/** Shared location / operational workspace tasks visible in the Agenda. */
export function operationsAgendaVisibleTasks(tasks: Task[]) {
  return dedupeTasks(tasks).filter((task) =>
    isLocationTask(task) &&
    !task.oneOnOneMeetingId &&
    !task.oneOnOneMeeting &&
    !isFeedbackTaskDescription(task.description) &&
    !!task.dueDate &&
    !task.archivedAt &&
    Number.isFinite(Date.parse(task.dueDate)),
  );
}

export function workspaceAgendaWeek(
  tasks: Task[],
  now: Date,
  weekOf: Date = now,
  weekStartsOn: number | null | undefined = 0,
  occurrences: FormOccurrence[] = [],
): OperationsAgendaDay[] {
  const visible = operationsAgendaVisibleTasks(tasks);
  const scheduled = operationsAgendaVisibleOccurrences(occurrences);
  const start = resolveWorkspaceWeekStartsOn(weekStartsOn) as WorkspaceWeekStartsOn;
  const weekStart = operationsWeekStart(weekOf, start);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + index, 12);
    const iso = holidayLocalIso(date);
    // Stay on the due day only — do not roll unfinished work into later days' counts.
    const dayTasks = visible
      .filter((task) => datedItemLocalIso(task.dueDate!) === iso)
      .sort((a, b) =>
        new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime() ||
        a.title.localeCompare(b.title),
      );
    const dayOccurrences = scheduled
      .filter((occurrence) => holidayLocalIso(new Date(occurrence.windowStart)) === iso)
      .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt) || a.title.localeCompare(b.title));
    const overdue: OperationsAgendaItem[] = [];
    const inProgress: OperationsAgendaItem[] = [];
    const upcoming: OperationsAgendaItem[] = [];
    const completed: OperationsAgendaItem[] = [];
    for (const task of dayTasks) {
      const overdueAt = calendarTaskOverdueAt(task);
      const late = overdueAt !== null && overdueAt <= now.getTime();
      const item = taskItem(task, late);
      if (item.status === "Done") completed.push(item);
      else if (late) overdue.push(item);
      // Tasks have no in-progress status. A checked step is evidence of work started.
      else if (item.progress.completed > 0) inProgress.push(item);
      else upcoming.push(item);
    }
    for (const occurrence of dayOccurrences) {
      const item = occurrenceItem(occurrence, now);
      if (item.status === "Done") completed.push(item);
      else if (item.status === "Overdue") overdue.push(item);
      else upcoming.push(item);
    }
    upcoming.sort((a, b) => Number(b.timed) - Number(a.timed));
    return {
      date,
      iso,
      overdue,
      inProgress,
      upcoming,
      completed,
      count: dayTasks.length + dayOccurrences.length,
    };
  });
}

/**
 * Unresolved overdue items due before `beforeIso` (typically today).
 * Surfaced when viewing today; never counted toward today's execution %.
 */
export function operationsAgendaCarryOverOverdue(
  tasks: Task[],
  now: Date,
  beforeIso: string,
  occurrences: FormOccurrence[] = [],
): OperationsAgendaItem[] {
  const items: OperationsAgendaItem[] = [];
  for (const occurrence of operationsAgendaVisibleOccurrences(occurrences)) {
    if (holidayLocalIso(new Date(occurrence.windowStart)) >= beforeIso) continue;
    const item = occurrenceItem(occurrence, now);
    if (item.status === "Overdue") items.push(item);
  }
  for (const task of operationsAgendaVisibleTasks(tasks)) {
    if (task.status === "done" || task.completedAt) continue;
    const dueIso = datedItemLocalIso(task.dueDate!);
    if (dueIso >= beforeIso) continue;
    const overdueAt = calendarTaskOverdueAt(task);
    if (overdueAt === null || overdueAt > now.getTime()) continue;
    items.push(taskItem(task, true));
  }
  return items.sort((a, b) =>
    new Date(a.at).getTime() - new Date(b.at).getTime() ||
    a.title.localeCompare(b.title),
  );
}

/** Cancelled occurrences (archived or paused forms) are not work anyone owes. */
export function operationsAgendaVisibleOccurrences(occurrences: FormOccurrence[]) {
  const seen = new Set<string>();
  return occurrences.filter((occurrence) => {
    if (occurrence.status === "CANCELLED" || seen.has(occurrence.id)) return false;
    seen.add(occurrence.id);
    return Number.isFinite(Date.parse(occurrence.windowStart)) && Number.isFinite(Date.parse(occurrence.dueAt));
  });
}

export function occurrenceItem(occurrence: FormOccurrence, now: Date): OperationsAgendaFormItem {
  const done = occurrence.status === "COMPLETED" || occurrence.status === "COMPLETED_LATE";
  const late = occurrence.status === "MISSED" || (!done && Date.parse(occurrence.dueAt) <= now.getTime());
  return {
    id: occurrence.id,
    source: "form",
    occurrence,
    title: occurrence.title.trim() || "Untitled form",
    at: occurrence.dueAt,
    timed: true,
    status: done ? "Done" : late ? "Overdue" : undefined,
    progress: { completed: 0, total: 0 },
  };
}

function taskItem(task: Task, overdue = false): OperationsAgendaTaskItem {
  const at = task.dueDate!;
  const steps = task.subtasks ?? [];
  return {
    id: task.id,
    source: "workspace_task",
    task,
    title: task.title,
    at,
    timed: operationsAgendaHasTime(at),
    status: task.status === "done" || task.completedAt ? "Done" : overdue ? "Overdue" : undefined,
    progress: { completed: steps.filter(isSubtaskSharedComplete).length, total: steps.length },
  };
}

/** The API filters due dates by month; pad the week for UTC/local boundary days. */
export function operationsAgendaDueMonths(sunday: Date) {
  const months = new Map<string, { year: number; month: number }>();
  for (let offset = -1; offset <= 7; offset++) {
    const day = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + offset);
    const year = day.getFullYear();
    const month = day.getMonth();
    months.set(`${year}-${month}`, { year, month });
  }
  return [...months.values()];
}
