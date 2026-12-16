import type {
  FormAssignScope, FormCompletionMode, FormSchedule, FormScheduleInput, FormScheduleStatus, FormScheduleWindow,
} from "./forms";

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** Local clock label such as "8:00 AM" for minutes after midnight (values past 24h wrap). */
export function minutesLabel(minutes: number): string {
  const day = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(day / 60);
  const minute = day % 60;
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** Accepts "8:30", "08:30", "8:30 pm" and "20:30"; returns minutes after midnight. */
export function parseClock(text: string): number | undefined {
  const match = /^\s*(\d{1,2})(?::(\d{2}))?\s*([ap]m?)?\s*$/i.exec(text);
  if (!match) return undefined;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const meridiem = match[3]?.toLowerCase();
  if (minute > 59) return undefined;
  if (meridiem) {
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (meridiem.startsWith("p") ? 12 : 0);
  } else if (hour > 23) return undefined;
  return hour * 60 + minute;
}

const ordinal = (n: number) => {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
};

/** How often it repeats. "Custom" is a pick-your-own set of weekdays. */
export type RepeatChoice = "never" | "daily" | "weekly" | "monthly" | "custom";
export const REPEAT_CHOICES: readonly { value: RepeatChoice; label: string }[] = [
  { value: "never", label: "Never" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "custom", label: "Custom" },
];

/** Minutes before something is due; null means no reminder. */
export const REMINDER_CHOICES: readonly { value: number | null; label: string }[] = [
  { value: null, label: "None" },
  { value: 15, label: "15 min before" },
  { value: 60, label: "1 hour before" },
  { value: 1440, label: "1 day before" },
];

/** What the schedule sheet edits. Everything else about a schedule is derived from it. */
export type ScheduleDraft = {
  name: string;
  assignScope: FormAssignScope;
  assignRole: string | null;
  assignUserIds: string[];
  completionMode: FormCompletionMode;
  /** First due date, YYYY-MM-DD. */
  dueDate: string;
  dueMinutes: number;
  repeat: RepeatChoice;
  customDays: number[];
  reminderMinutes: number | null;
  /** Kept when an older schedule has its own windows or end date, so saving never silently drops them. */
  windows?: FormScheduleWindow[];
  endDate?: string | null;
};

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseIsoDate = (value: string) => new Date(`${value}T12:00:00`);

export function defaultScheduleDraft(formTitle: string, today = new Date()): ScheduleDraft {
  return {
    name: formTitle,
    assignScope: "WORKSPACE",
    assignRole: null,
    assignUserIds: [],
    completionMode: "SHARED",
    dueDate: isoDate(today),
    dueMinutes: 17 * 60,
    repeat: "never",
    customDays: [],
    reminderMinutes: null,
  };
}

/** A schedule with one window is edited by its due time; older multi-window ones keep their windows as they are. */
const editableWindow = (schedule: Pick<FormSchedule, "windows">) => schedule.windows.length === 1;

export function draftFromSchedule(schedule: FormSchedule): ScheduleDraft {
  const days = [...schedule.daysOfWeek].sort();
  const repeat: RepeatChoice = schedule.recurrence === "DAILY" ? "daily"
    : schedule.recurrence === "MONTHLY" ? "monthly"
      : schedule.recurrence === "WEEKLY" ? (days.length === 1 ? "weekly" : "custom") : "never";
  const window = schedule.windows[0];
  return {
    name: schedule.name,
    assignScope: schedule.assignScope,
    assignRole: schedule.assignRole,
    assignUserIds: schedule.assignUserIds,
    completionMode: schedule.completionMode,
    dueDate: schedule.startDate,
    dueMinutes: window ? window.dueMinutes % 1440 : 17 * 60,
    repeat,
    customDays: repeat === "custom" ? days : [],
    reminderMinutes: schedule.reminderMinutes,
    ...(editableWindow(schedule) ? {} : { windows: schedule.windows }),
    endDate: schedule.endDate,
  };
}

/**
 * One item per day: it opens at the start of the day, is due at the chosen time, and a late
 * completion is still accepted (and recorded as late) until the end of the day.
 */
export function windowForDue(dueMinutes: number): FormScheduleWindow {
  const due = dueMinutes <= 0 ? 1440 : Math.min(dueMinutes, 1439);
  return { startMinutes: 0, dueMinutes: due, graceMinutes: Math.max(0, 1440 - due) };
}

const weekdayOf = (iso: string) => parseIsoDate(iso).getDay();

export function scheduleIssue(draft: ScheduleDraft): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dueDate)) return "Choose a due date.";
  if (draft.repeat === "custom" && !draft.customDays.length) return "Choose at least one day of the week.";
  if (draft.assignScope === "ROLE" && !draft.assignRole) return "Choose who this is assigned to.";
  if (draft.assignScope === "USER" && !draft.assignUserIds.length) return "Choose at least one person.";
  if (draft.endDate && draft.endDate < draft.dueDate) return "The end date can't be before the due date.";
  return undefined;
}

/** The request body for the API. Only fields that apply to the chosen repeat are sent. */
export function draftToInput(draft: ScheduleDraft): FormScheduleInput {
  const recurrence = draft.repeat === "never" ? "ONCE" : draft.repeat === "daily" ? "DAILY" : draft.repeat === "monthly" ? "MONTHLY" : "WEEKLY";
  const weekly = recurrence === "WEEKLY";
  const assigned = draft.assignScope !== "WORKSPACE";
  return {
    name: draft.name.trim() || undefined,
    recurrence,
    daysOfWeek: weekly ? (draft.repeat === "custom" ? [...new Set(draft.customDays)].sort() : [weekdayOf(draft.dueDate)]) : [],
    ...(recurrence === "MONTHLY" ? { dayOfMonth: parseIsoDate(draft.dueDate).getDate() } : {}),
    startDate: draft.dueDate,
    endDate: recurrence === "ONCE" ? null : draft.endDate ?? null,
    windows: draft.windows ?? [windowForDue(draft.dueMinutes)],
    assignScope: draft.assignScope,
    assignRole: draft.assignScope === "ROLE" ? draft.assignRole : null,
    assignUserIds: draft.assignScope === "USER" ? draft.assignUserIds : [],
    completionMode: assigned ? draft.completionMode : "SHARED",
    reminderMinutes: draft.reminderMinutes,
    isActive: true,
  };
}

/** Whether the person is choosing between "one completes it" and "each person completes their own". */
export const needsCompletionChoice = (draft: Pick<ScheduleDraft, "assignScope" | "assignUserIds">) =>
  draft.assignScope === "ROLE" || (draft.assignScope === "USER" && draft.assignUserIds.length > 1);

export const SCHEDULE_STATUS_LABELS: Record<FormScheduleStatus, string> = {
  ACTIVE: "Active", UPCOMING: "Upcoming", PAUSED: "Paused", COMPLETED: "Completed", CANCELLED: "Cancelled",
};

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** "Daily", "Weekly on Monday", "Mon, Wed, Fri", "Monthly on the 1st" or "Once". */
export function repeatLabel(schedule: Pick<FormSchedule, "recurrence" | "daysOfWeek" | "dayOfMonth" | "startDate">): string {
  switch (schedule.recurrence) {
    case "DAILY": return "Daily";
    case "WEEKLY": {
      const days = [...schedule.daysOfWeek].sort();
      return days.length === 1 ? `Weekly on ${WEEKDAY_NAMES[days[0]!]}` : days.map((day) => WEEKDAY_LABELS[day]).join(", ") || "Weekly";
    }
    case "MONTHLY": return `Monthly on the ${ordinal(schedule.dayOfMonth ?? 1)}`;
    default: return "Once";
  }
}

/** One line for a schedule row: how often and when it is due. */
export function scheduleLabel(schedule: Pick<FormSchedule, "recurrence" | "daysOfWeek" | "dayOfMonth" | "startDate" | "windows">): string {
  const windows = schedule.windows;
  const due = windows.length > 1 ? `${windows.length} times a day`
    : windows[0] ? `due ${minutesLabel(windows[0].dueMinutes)}` : "";
  const when = schedule.recurrence === "ONCE" ? `${shortDate.format(parseIsoDate(schedule.startDate))}${due ? `, ${due}` : ""}`
    : `${repeatLabel(schedule)}${due ? ` · ${due}` : ""}`;
  return schedule.recurrence === "ONCE" ? `Once · ${when}` : when;
}

const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" });

/** "today 6:00 AM", "tomorrow 6:00 AM", "Mon 6:00 AM" or "Dec 20, 6:00 AM". */
export function dueLabel(iso: string, now: Date = new Date()): string {
  const due = new Date(iso);
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(due) - midnight(now)) / 86_400_000);
  const day = days === 0 ? "today" : days === 1 ? "tomorrow" : days > 1 && days < 7 ? weekday.format(due) : shortDate.format(due);
  return `${day} ${clock.format(due)}`;
}

/** True while a scheduled occurrence's window has not started. Compared by time, not by the stored status. */
export function isNotOpenYet(windowStartIso: string | null | undefined, now: Date = new Date()): boolean {
  const start = windowStartIso ? Date.parse(windowStartIso) : Number.NaN;
  return Number.isFinite(start) && start > now.getTime();
}

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "long" });
const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** "Opens today at 6:00 AM", "Opens tomorrow at …", "Opens Monday at …" or "Opens Dec 20 at …". */
export function opensLabel(windowStartIso: string, now: Date = new Date()): string {
  const start = new Date(windowStartIso);
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(start) - midnight(now)) / 86_400_000);
  const when = days <= 0 ? "today" : days === 1 ? "tomorrow" : days < 7 ? weekdayFormat.format(start) : dateFormat.format(start);
  return `Opens ${when} at ${clockFormat.format(start)}`;
}
