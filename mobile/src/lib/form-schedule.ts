import type { FormRecurrence, FormSchedule, FormScheduleInput, FormScheduleSummary, FormScheduleWindow } from "./forms";

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export const defaultWindow = () => ({ startMinutes: 8 * 60, dueMinutes: 10 * 60, graceMinutes: 0 });

export function defaultScheduleInput(): FormScheduleInput {
  return {
    recurrence: "ON_DEMAND",
    daysOfWeek: [],
    windows: [],
    assignScope: "WORKSPACE",
    assignUserIds: [],
    completionMode: "SHARED",
    isActive: true,
  };
}

export function scheduleToInput(schedule: FormSchedule | null | undefined): FormScheduleInput {
  if (!schedule) return defaultScheduleInput();
  const { formId: _formId, timezone: _timezone, dayOfMonth, startDate, endDate, assignRole, ...rest } = schedule;
  return {
    ...rest,
    ...(dayOfMonth != null ? { dayOfMonth } : {}),
    startDate,
    endDate,
    assignRole,
  };
}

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

export function scheduleSummary(input: FormScheduleInput): string {
  const times = input.windows
    .map((window) => `${minutesLabel(window.startMinutes)} – ${minutesLabel(window.dueMinutes)}`)
    .join(" and ");
  switch (input.recurrence) {
    case "ON_DEMAND": return "Anyone can complete this whenever they need to. It won't appear in the Agenda.";
    case "ONCE": {
      const window = input.windows[0];
      const due = !window || (window.startMinutes === 0 && window.dueMinutes === 1439) ? "due by the end of the day" : `due by ${minutesLabel(window.dueMinutes)}`;
      return `Assigned for ${input.startDate ?? "the chosen date"}, ${due}.`;
    }
    case "DAILY": return `Every day${times ? `, ${times}` : ""}.`;
    case "WEEKLY": {
      const days = [...(input.daysOfWeek ?? [])].sort().map((day) => WEEKDAY_NAMES[day]);
      return `Every ${days.length ? days.join(", ") : "week"}${times ? `, ${times}` : ""}.`;
    }
    case "MONTHLY": return `Monthly on the ${ordinal(input.dayOfMonth ?? 1)}${times ? `, ${times}` : ""}. Shorter months use their last day.`;
  }
}

/** Mirrors the server's rules so problems show before saving. */
export function scheduleIssue(input: FormScheduleInput): string | undefined {
  if (input.recurrence === "ON_DEMAND") return undefined;
  if (!input.windows.length) return "Add at least one time window.";
  if (input.windows.some((window) => window.startMinutes === window.dueMinutes)) return "A window's due time must differ from its start time.";
  const ranges = input.windows.map((window) => ({
    open: window.startMinutes,
    close: (window.dueMinutes <= window.startMinutes ? window.dueMinutes + 1440 : window.dueMinutes) + window.graceMinutes,
  })).sort((a, b) => a.open - b.open);
  if (ranges.some((range, index) => ranges[index + 1] && range.open < ranges[index + 1]!.close && ranges[index + 1]!.open < range.close)) {
    return "Time windows overlap. Adjust the times or grace periods.";
  }
  if (input.recurrence === "WEEKLY" && !input.daysOfWeek.length) return "Choose at least one day of the week.";
  if (input.recurrence === "ONCE" && !input.startDate) return "Choose the date this should happen.";
  if (input.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) return "Enter the start date as YYYY-MM-DD.";
  if (input.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) return "Enter the end date as YYYY-MM-DD.";
  if (input.endDate && input.startDate && input.endDate < input.startDate) return "The end date can't be before the start date.";
  if (input.assignScope === "ROLE" && !input.assignRole) return "Choose who this is assigned to.";
  if (input.assignScope === "USER" && !input.assignUserIds.length) return "Choose at least one person.";
  return undefined;
}

/** The request body: only fields that apply to the chosen recurrence. */
export function scheduleRequest(input: FormScheduleInput): FormScheduleInput {
  const { timezone: _timezone, ...rest } = input;
  if (input.recurrence === "ON_DEMAND") return { ...defaultScheduleInput(), recurrence: "ON_DEMAND", isActive: input.isActive };
  return {
    ...rest,
    daysOfWeek: input.recurrence === "WEEKLY" ? input.daysOfWeek : [],
    ...(input.recurrence === "MONTHLY" ? { dayOfMonth: input.dayOfMonth ?? 1 } : {}),
  };
}

/** How a form operates. It describes availability, not a template type. */
export type FormMode = "on_demand" | "assigned" | "recurring";
export const FORM_MODES: readonly FormMode[] = ["on_demand", "assigned", "recurring"];
export const FORM_MODE_LABELS: Record<FormMode, string> = { on_demand: "On demand", assigned: "Assigned", recurring: "Recurring" };

export const modeOf = (recurrence: FormRecurrence | undefined): FormMode =>
  !recurrence || recurrence === "ON_DEMAND" ? "on_demand" : recurrence === "ONCE" ? "assigned" : "recurring";

/** A form with no live schedule is on demand. */
export const formMode = (summary: Pick<FormScheduleSummary, "recurrence"> | undefined): FormMode => modeOf(summary?.recurrence);

/**
 * Evenly spaced windows between two times, for routines like "every 2 hours". Each window opens at
 * its slot and is due `dueAfterMinutes` later (never past the next slot). Returns at most 24.
 */
export function windowsEvery(everyMinutes: number, fromMinutes: number, toMinutes: number, dueAfterMinutes = everyMinutes): FormScheduleWindow[] {
  if (!(everyMinutes >= 15) || toMinutes < fromMinutes) return [];
  const windows: FormScheduleWindow[] = [];
  for (let start = fromMinutes; start <= toMinutes && windows.length < 24 && start < 1440; start += everyMinutes) {
    const due = Math.min(start + Math.min(dueAfterMinutes, everyMinutes), 1439);
    if (due > start) windows.push({ startMinutes: start, dueMinutes: due, graceMinutes: 0 });
  }
  return windows;
}

const hoursLabel = (minutes: number) => {
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours} ${hours === 1 ? "hour" : "hours"}` : `${minutes} minutes`;
};

/** Short, scannable line for the library: "Daily at 6:00 AM", "Every 2 hours", "Mon, Wed at 7:00 AM". */
export function scheduleLabel(summary: FormScheduleSummary | undefined): string {
  if (!summary || summary.recurrence === "ON_DEMAND") return "On demand";
  const starts = [...summary.windows].sort((a, b) => a.startMinutes - b.startMinutes).map((window) => window.startMinutes);
  const gaps = new Set(starts.slice(1).map((start, index) => start - starts[index]!));
  const regular = starts.length >= 3 && gaps.size === 1;
  const at = regular && summary.recurrence === "DAILY" ? "" : starts.length
    ? ` at ${starts.slice(0, 3).map(minutesLabel).join(", ")}${starts.length > 3 ? ` +${starts.length - 3}` : ""}` : "";
  switch (summary.recurrence) {
    case "ONCE": {
      const window = summary.windows[0];
      return `Assigned ${summary.startDate}${!window || (window.startMinutes === 0 && window.dueMinutes === 1439) ? "" : `, due ${minutesLabel(window.dueMinutes)}`}`;
    }
    case "DAILY": return regular ? `Every ${hoursLabel([...gaps][0]!)}` : `Daily${at}`;
    case "WEEKLY": return `${[...summary.daysOfWeek].sort().map((day) => WEEKDAY_LABELS[day]).join(", ") || "Weekly"}${at}`;
    case "MONTHLY": return `Monthly on the ${ordinal(summary.dayOfMonth ?? 1)}${at}`;
  }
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
