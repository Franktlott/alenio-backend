import { DAY_MINUTES, daysInMonth, localDateParts, startOfZonedDay, zonedLocalToUtc } from "../zoned-time";
import { isValidTimeZone } from "../timezone";
import type { FormScheduleInput } from "./contracts";

export type PlanWindow = { id: string; startMinutes: number; dueMinutes: number; graceMinutes: number };
export type PlanSchedule = {
  timezone: string;
  recurrence: string;
  daysOfWeek: number[];
  dayOfMonth: number | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  windows: PlanWindow[];
};
export type PlannedSlot = { windowStart: Date; dueAt: Date; graceEndsAt: Date; scheduleWindowId: string };
export type SlotStatus = "UPCOMING" | "AVAILABLE" | "MISSED";

export const slotStatus = (now: Date, slot: Pick<PlannedSlot, "windowStart" | "graceEndsAt">): SlotStatus =>
  now < slot.windowStart ? "UPCOMING" : now <= slot.graceEndsAt ? "AVAILABLE" : "MISSED";

const dayKey = (parts: { year: number; month: number; day: number }) => parts.year * 10_000 + parts.month * 100 + parts.day;

/** Whether the schedule runs on a local calendar day (the day is already on or after the start date). */
export function runsOnDay(
  schedule: Pick<PlanSchedule, "recurrence" | "daysOfWeek" | "dayOfMonth">,
  first: { year: number; month: number; day: number },
  day: { year: number; month: number; day: number; weekday: number },
): boolean {
  if (dayKey(day) < dayKey(first)) return false;
  switch (schedule.recurrence) {
    case "ONCE": return dayKey(day) === dayKey(first);
    case "DAILY": return true;
    case "WEEKLY": return schedule.daysOfWeek.includes(day.weekday);
    case "MONTHLY": {
      // A 31st-of-the-month schedule runs on the last day of shorter months.
      const wanted = schedule.dayOfMonth ?? first.day;
      return day.day === Math.min(wanted, daysInMonth(day.year, day.month));
    }
    default: return false;
  }
}

/**
 * Every window that should exist from yesterday through `daysAhead` days out.
 * Windows that had already closed before `notBefore` (when the schedule was last
 * saved) are skipped so a new schedule never starts with instant misses.
 */
export function planSlots(schedule: PlanSchedule, now: Date, daysAhead: number, notBefore?: Date): PlannedSlot[] {
  if (schedule.recurrence === "ON_DEMAND" || !schedule.windows.length) return [];
  const first = localDateParts(schedule.effectiveFrom, schedule.timezone);
  const today = startOfZonedDay(now, schedule.timezone);
  const slots: PlannedSlot[] = [];
  for (let offset = -1; offset <= daysAhead; offset += 1) {
    // Step by calendar day in the schedule time zone, not raw UTC + 24 hours.
    const probe = new Date(today.getTime() + offset * 86_400_000 + 12 * 3_600_000);
    const parts = localDateParts(probe, schedule.timezone);
    if (!runsOnDay(schedule, first, parts)) continue;
    for (const window of schedule.windows) {
      const windowStart = zonedLocalToUtc(parts.year, parts.month, parts.day, window.startMinutes, schedule.timezone);
      const dueMinutes = window.dueMinutes <= window.startMinutes ? window.dueMinutes + DAY_MINUTES : window.dueMinutes;
      const dueAt = zonedLocalToUtc(parts.year, parts.month, parts.day, dueMinutes, schedule.timezone);
      const graceEndsAt = new Date(dueAt.getTime() + window.graceMinutes * 60_000);
      if (schedule.effectiveTo && windowStart > schedule.effectiveTo) continue;
      if (notBefore && graceEndsAt <= notBefore) continue;
      slots.push({ windowStart, dueAt, graceEndsAt, scheduleWindowId: window.id });
    }
  }
  return slots;
}

/** Windows may not overlap once grace is included; adjacent windows are fine. */
export function windowsOverlap(windows: { startMinutes: number; dueMinutes: number; graceMinutes?: number }[]): boolean {
  const ranges = windows.map((window) => {
    const due = window.dueMinutes <= window.startMinutes ? window.dueMinutes + DAY_MINUTES : window.dueMinutes;
    return { open: window.startMinutes, close: due + (window.graceMinutes ?? 0) };
  }).sort((a, b) => a.open - b.open || a.close - b.close);
  return ranges.some((range, index) => {
    const next = ranges[index + 1];
    return !!next && range.open < next.close && next.open < range.close;
  });
}

/** A human-readable reason the schedule can't be saved, or undefined when it is valid. */
export function scheduleProblem(input: FormScheduleInput): string | undefined {
  if (input.timezone !== undefined && !isValidTimeZone(input.timezone)) return "Choose a valid time zone.";
  if (input.recurrence === "ON_DEMAND") return undefined;
  if (!input.windows.length) return "Add at least one time window.";
  if (input.windows.some((window) => window.dueMinutes === window.startMinutes)) {
    return "A window needs a start time that differs from its due time.";
  }
  if (windowsOverlap(input.windows)) return "Time windows overlap. Adjust the times or grace periods.";
  if (input.recurrence === "WEEKLY" && !input.daysOfWeek?.length) return "Choose at least one day of the week.";
  if (input.recurrence === "ONCE" && !input.startDate) return "Choose the date this should happen.";
  if (input.endDate && input.startDate && input.endDate < input.startDate) return "The end date can't be before the start date.";
  if (input.assignScope === "ROLE" && !input.assignRole?.trim()) return "Choose a role to assign.";
  if (input.assignScope === "USER" && !input.assignUserIds?.length) return "Choose at least one person to assign.";
  return undefined;
}
