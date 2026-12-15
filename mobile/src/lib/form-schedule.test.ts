// @ts-expect-error Bun supplies this module at test runtime, outside Expo's types.
import { expect, test } from "bun:test";
import {
  isNotOpenYet, opensLabel,
  defaultScheduleInput, defaultWindow, formMode, minutesLabel, modeOf, scheduleLabel, windowsEvery, parseClock, scheduleIssue, scheduleRequest, scheduleSummary, scheduleToInput,
} from "./form-schedule";
import type { FormScheduleInput } from "./forms";

const daily = (over: Partial<FormScheduleInput> = {}): FormScheduleInput => ({
  ...defaultScheduleInput(), recurrence: "DAILY", windows: [defaultWindow()], ...over,
});

test("clock labels and typed times round-trip", () => {
  expect(minutesLabel(0)).toBe("12:00 AM");
  expect(minutesLabel(8 * 60 + 5)).toBe("8:05 AM");
  expect(minutesLabel(12 * 60)).toBe("12:00 PM");
  expect(minutesLabel(23 * 60 + 59)).toBe("11:59 PM");
  expect(parseClock("8:30 pm")).toBe(20 * 60 + 30);
  expect(parseClock("20:30")).toBe(20 * 60 + 30);
  expect(parseClock("12 am")).toBe(0);
  expect(parseClock("12:15 PM")).toBe(12 * 60 + 15);
  expect(parseClock("25:00")).toBeUndefined();
  expect(parseClock("noon")).toBeUndefined();
});

test("schedule problems are explained before saving", () => {
  expect(scheduleIssue(defaultScheduleInput())).toBeUndefined();
  expect(scheduleIssue(daily())).toBeUndefined();
  expect(scheduleIssue(daily({ windows: [] }))).toMatch(/time window/);
  expect(scheduleIssue(daily({ recurrence: "WEEKLY" }))).toMatch(/day of the week/);
  expect(scheduleIssue(daily({ recurrence: "ONCE" }))).toMatch(/date/);
  expect(scheduleIssue(daily({ windows: [{ startMinutes: 480, dueMinutes: 480, graceMinutes: 0 }] }))).toMatch(/differ/);
  expect(scheduleIssue(daily({ windows: [{ startMinutes: 480, dueMinutes: 600, graceMinutes: 60 }, { startMinutes: 630, dueMinutes: 700, graceMinutes: 0 }] }))).toMatch(/overlap/);
  expect(scheduleIssue(daily({ assignScope: "USER" }))).toMatch(/person/);
  expect(scheduleIssue(daily({ startDate: "2026-12-10", endDate: "2026-12-01" }))).toMatch(/end date/);
});

test("summaries read naturally and requests drop fields that do not apply", () => {
  expect(scheduleSummary(daily())).toBe("Every day, 8:00 AM – 10:00 AM.");
  expect(scheduleSummary(daily({ recurrence: "WEEKLY", daysOfWeek: [3, 1] }))).toBe("Every Monday, Wednesday, 8:00 AM – 10:00 AM.");
  expect(scheduleSummary(daily({ recurrence: "MONTHLY", dayOfMonth: 22 }))).toMatch(/^Monthly on the 22nd/);
  expect(scheduleSummary(defaultScheduleInput())).toMatch(/whenever/);
  expect(scheduleRequest(daily({ recurrence: "WEEKLY", daysOfWeek: [2] })).daysOfWeek).toEqual([2]);
  expect(scheduleRequest(daily({ daysOfWeek: [2] })).daysOfWeek).toEqual([]);
  expect(scheduleRequest(daily({ recurrence: "MONTHLY" })).dayOfMonth).toBe(1);
  expect(scheduleRequest(daily({ recurrence: "ON_DEMAND" })).windows).toEqual([]);
});

test("a saved schedule loads back into editable input", () => {
  const input = scheduleToInput({
    formId: "f", timezone: "UTC", recurrence: "WEEKLY", daysOfWeek: [1], dayOfMonth: null, startDate: "2026-12-01", endDate: null,
    windows: [defaultWindow()], assignScope: "ROLE", assignRole: "member", assignUserIds: [], completionMode: "INDIVIDUAL", isActive: true,
  });
  expect(input).toMatchObject({ recurrence: "WEEKLY", assignRole: "member", completionMode: "INDIVIDUAL", startDate: "2026-12-01" });
  expect("formId" in input).toBe(false);
  expect(scheduleToInput(null).recurrence).toBe("ON_DEMAND");
});

test("a form's mode comes from how it is scheduled, never from a template type", () => {
  expect(formMode(undefined)).toBe("on_demand");
  expect(modeOf("ON_DEMAND")).toBe("on_demand");
  expect(modeOf("ONCE")).toBe("assigned");
  for (const recurrence of ["DAILY", "WEEKLY", "MONTHLY"] as const) expect(modeOf(recurrence)).toBe("recurring");
});

test("library schedule labels read naturally", () => {
  const base = { timezone: "UTC", daysOfWeek: [] as number[], dayOfMonth: null, startDate: "2026-12-14", endDate: null };
  const window = (startMinutes: number) => ({ startMinutes, dueMinutes: startMinutes + 60, graceMinutes: 0 });
  expect(scheduleLabel(undefined)).toBe("On demand");
  expect(scheduleLabel({ ...base, recurrence: "DAILY", windows: [window(360)] })).toBe("Daily at 6:00 AM");
  expect(scheduleLabel({ ...base, recurrence: "DAILY", windows: [window(360), window(720)] })).toBe("Daily at 6:00 AM, 12:00 PM");
  expect(scheduleLabel({ ...base, recurrence: "DAILY", windows: [window(480), window(600), window(720), window(840)] })).toBe("Every 2 hours");
  expect(scheduleLabel({ ...base, recurrence: "WEEKLY", daysOfWeek: [3, 1], windows: [window(420)] })).toBe("Mon, Wed at 7:00 AM");
  expect(scheduleLabel({ ...base, recurrence: "MONTHLY", dayOfMonth: 1, windows: [window(540)] })).toBe("Monthly on the 1st at 9:00 AM");
  expect(scheduleLabel({ ...base, recurrence: "ONCE", windows: [window(540)] })).toBe("Assigned 2026-12-14, due 10:00 AM");
  expect(scheduleLabel({ ...base, recurrence: "ONCE", windows: [{ startMinutes: 0, dueMinutes: 1439, graceMinutes: 0 }] })).toBe("Assigned 2026-12-14");
});

test("evenly spaced windows cover a span without overlapping", () => {
  const windows = windowsEvery(120, 8 * 60, 14 * 60);
  expect(windows.map((window) => window.startMinutes)).toEqual([480, 600, 720, 840]);
  expect(windows.every((window) => window.dueMinutes - window.startMinutes === 120)).toBe(true);
  expect(scheduleIssue({ ...defaultScheduleInput(), recurrence: "DAILY", windows })).toBeUndefined();
  expect(windowsEvery(60, 600, 600, 30)).toEqual([{ startMinutes: 600, dueMinutes: 630, graceMinutes: 0 }]);
  expect(windowsEvery(5, 0, 600)).toEqual([]);
  expect(windowsEvery(60, 600, 500)).toEqual([]);
});

test("not-open-yet is decided by time and labelled without nudging", () => {
  const now = new Date(2026, 11, 13, 5, 0);
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
  expect(isNotOpenYet(at(13, 6), now)).toBe(true);
  expect(isNotOpenYet(at(13, 5), now)).toBe(false);
  expect(isNotOpenYet(null, now)).toBe(false);
  expect(opensLabel(at(13, 6), now)).toMatch(/^Opens today at 6:00\sAM$/);
  expect(opensLabel(at(14, 6), now)).toMatch(/^Opens tomorrow at /);
  expect(opensLabel(at(20, 6), now)).toMatch(/^Opens Dec 20 at /);
});
