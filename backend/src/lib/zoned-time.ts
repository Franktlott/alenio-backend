import { Temporal } from "@js-temporal/polyfill";

export const DAY_MINUTES = 24 * 60;

export function localDateParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: weekdayMap[parts.weekday ?? "Sun"] ?? 0,
  };
}

/** Local calendar day (in `timeZone`) at 00:00 as a UTC Date. */
export function startOfZonedDay(date: Date, timeZone: string): Date {
  const parts = localDateParts(date, timeZone);
  return zonedLocalToUtc(parts.year, parts.month, parts.day, 0, timeZone);
}

/**
 * Convert wall time using Temporal's compatible policy: skipped times move
 * forward and repeated times use the earlier occurrence.
 */
export function zonedLocalToUtc(
  year: number,
  month: number,
  day: number,
  minutes: number,
  timeZone: string,
): Date {
  const dayOffset = Math.floor(minutes / DAY_MINUTES);
  const minuteOfDay =
    ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  const localDate = Temporal.PlainDate.from({
    year,
    month,
    day,
  }).add({ days: dayOffset });
  const zoned = localDate
    .toPlainDateTime({
      hour: Math.floor(minuteOfDay / 60),
      minute: minuteOfDay % 60,
    })
    .toZonedDateTime(timeZone, { disambiguation: "compatible" });
  return new Date(zoned.epochMilliseconds);
}


/** Number of days in a calendar month (month is 1–12). */
export function daysInMonth(year: number, month: number): number {
  return Temporal.PlainDate.from({ year, month, day: 1 }).daysInMonth;
}
