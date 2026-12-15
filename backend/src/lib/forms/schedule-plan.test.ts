import { describe, expect, test } from "bun:test";
import { planSlots, runsOnDay, scheduleProblem, slotStatus, windowsOverlap, type PlanSchedule } from "./schedule-plan";
import { zonedLocalToUtc } from "../zoned-time";

const base = (over: Partial<PlanSchedule> = {}): PlanSchedule => ({
  timezone: "America/New_York",
  recurrence: "DAILY",
  daysOfWeek: [],
  dayOfMonth: null,
  effectiveFrom: zonedLocalToUtc(2026, 3, 1, 0, "America/New_York"),
  effectiveTo: null,
  windows: [{ id: "w1", startMinutes: 8 * 60, dueMinutes: 10 * 60, graceMinutes: 30 }],
  ...over,
});
const day = (year: number, month: number, d: number, weekday = 0) => ({ year, month, day: d, weekday });

describe("form schedule planning", () => {
  test("daily plans each window per day in the workspace zone, including across daylight saving", () => {
    const now = zonedLocalToUtc(2026, 3, 7, 12 * 60, "America/New_York");
    const slots = planSlots(base(), now, 3);
    // Yesterday through three days ahead.
    expect(slots).toHaveLength(5);
    // 8:00 local is 13:00 UTC before the 8 March change and 12:00 UTC after it.
    expect(slots.map((slot) => slot.windowStart.toISOString())).toEqual([
      "2026-03-06T13:00:00.000Z", "2026-03-07T13:00:00.000Z", "2026-03-08T12:00:00.000Z",
      "2026-03-09T12:00:00.000Z", "2026-03-10T12:00:00.000Z",
    ]);
    expect(slots[1]!.dueAt.toISOString()).toBe("2026-03-07T15:00:00.000Z");
    expect(slots[1]!.graceEndsAt.toISOString()).toBe("2026-03-07T15:30:00.000Z");
  });

  test("multiple windows produce one slot each and overnight windows end on the next day", () => {
    const now = zonedLocalToUtc(2026, 5, 10, 12 * 60, "UTC");
    const slots = planSlots(base({
      timezone: "UTC", effectiveFrom: zonedLocalToUtc(2026, 5, 1, 0, "UTC"),
      windows: [
        { id: "a", startMinutes: 6 * 60, dueMinutes: 8 * 60, graceMinutes: 0 },
        { id: "b", startMinutes: 23 * 60, dueMinutes: 60, graceMinutes: 0 },
      ],
    }), now, 0).filter((slot) => slot.windowStart.getUTCDate() === 10);
    expect(slots.map((slot) => slot.scheduleWindowId)).toEqual(["a", "b"]);
    expect(slots[1]!.dueAt.toISOString()).toBe("2026-05-11T01:00:00.000Z");
  });

  test("weekly runs only on chosen weekdays and monthly clamps to short months", () => {
    const first = { year: 2026, month: 1, day: 1 };
    expect(runsOnDay({ recurrence: "WEEKLY", daysOfWeek: [1, 3], dayOfMonth: null }, first, day(2026, 5, 4, 1))).toBe(true);
    expect(runsOnDay({ recurrence: "WEEKLY", daysOfWeek: [1, 3], dayOfMonth: null }, first, day(2026, 5, 5, 2))).toBe(false);
    const monthly = { recurrence: "MONTHLY", daysOfWeek: [], dayOfMonth: 31 };
    expect(runsOnDay(monthly, first, day(2026, 1, 31))).toBe(true);
    expect(runsOnDay(monthly, first, day(2026, 2, 28))).toBe(true);
    expect(runsOnDay(monthly, first, day(2026, 2, 27))).toBe(false);
    expect(runsOnDay(monthly, first, day(2028, 2, 29))).toBe(true);
    expect(runsOnDay(monthly, first, day(2026, 4, 30))).toBe(true);
    expect(runsOnDay(monthly, first, day(2026, 4, 29))).toBe(false);
  });

  test("once runs only on its date, nothing runs before the start or after the end, and on-demand never plans", () => {
    const now = zonedLocalToUtc(2026, 6, 15, 12 * 60, "UTC");
    const common = { timezone: "UTC" };
    const once = planSlots(base({ ...common, recurrence: "ONCE", effectiveFrom: zonedLocalToUtc(2026, 6, 16, 0, "UTC") }), now, 5);
    expect(once.map((slot) => slot.windowStart.toISOString())).toEqual(["2026-06-16T08:00:00.000Z"]);
    expect(planSlots(base({ ...common, effectiveFrom: zonedLocalToUtc(2026, 6, 17, 0, "UTC") }), now, 5)).toHaveLength(4);
    expect(planSlots(base({ ...common, effectiveFrom: zonedLocalToUtc(2026, 6, 1, 0, "UTC"), effectiveTo: zonedLocalToUtc(2026, 6, 16, 0, "UTC") }), now, 5).length).toBe(2);
    expect(planSlots(base({ recurrence: "ON_DEMAND" }), now, 5)).toEqual([]);
  });

  test("windows that closed before the schedule was saved are not created as instant misses", () => {
    const now = zonedLocalToUtc(2026, 6, 15, 15 * 60, "UTC");
    const schedule = base({ timezone: "UTC", effectiveFrom: zonedLocalToUtc(2026, 6, 1, 0, "UTC") });
    expect(planSlots(schedule, now, 0, now).map((slot) => slot.windowStart.getUTCDate())).toEqual([]);
    expect(planSlots(schedule, now, 1, now).map((slot) => slot.windowStart.getUTCDate())).toEqual([16]);
  });

  test("status follows the clock and windows may not overlap", () => {
    const slot = { windowStart: new Date("2026-06-15T08:00:00Z"), graceEndsAt: new Date("2026-06-15T10:30:00Z") };
    expect(slotStatus(new Date("2026-06-15T07:59:00Z"), slot)).toBe("UPCOMING");
    expect(slotStatus(new Date("2026-06-15T10:30:00Z"), slot)).toBe("AVAILABLE");
    expect(slotStatus(new Date("2026-06-15T10:31:00Z"), slot)).toBe("MISSED");
    expect(windowsOverlap([{ startMinutes: 480, dueMinutes: 600, graceMinutes: 30 }, { startMinutes: 620, dueMinutes: 700 }])).toBe(true);
    expect(windowsOverlap([{ startMinutes: 480, dueMinutes: 600 }, { startMinutes: 600, dueMinutes: 700 }])).toBe(false);
  });

  test("schedule validation explains what is missing", () => {
    const window = { startMinutes: 480, dueMinutes: 600, graceMinutes: 0 };
    const input = { recurrence: "DAILY" as const, windows: [window], assignScope: "WORKSPACE" as const, completionMode: "SHARED" as const, isActive: true };
    expect(scheduleProblem(input)).toBeUndefined();
    expect(scheduleProblem({ ...input, recurrence: "ON_DEMAND", windows: [] })).toBeUndefined();
    expect(scheduleProblem({ ...input, windows: [] })).toMatch(/time window/);
    expect(scheduleProblem({ ...input, recurrence: "WEEKLY" })).toMatch(/day of the week/);
    expect(scheduleProblem({ ...input, recurrence: "ONCE" })).toMatch(/date/);
    expect(scheduleProblem({ ...input, assignScope: "ROLE" })).toMatch(/role/);
    expect(scheduleProblem({ ...input, assignScope: "USER", assignUserIds: [] })).toMatch(/person/);
    expect(scheduleProblem({ ...input, startDate: "2026-06-10", endDate: "2026-06-01" })).toMatch(/end date/);
    expect(scheduleProblem({ ...input, timezone: "Nope/Zone" })).toMatch(/time zone/);
  });
});
