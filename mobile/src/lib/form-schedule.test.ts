// @ts-expect-error Bun supplies this module at test runtime, outside Expo's types.
import { expect, test } from "bun:test";
import {
  defaultScheduleDraft, draftFromSchedule, draftToInput, dueLabel, isNotOpenYet, minutesLabel, needsCompletionChoice, opensLabel,
  parseClock, scheduleIssue, scheduleLabel, windowForDue,
} from "./form-schedule";
import type { FormSchedule } from "./forms";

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

const schedule = (over: Partial<FormSchedule> = {}): FormSchedule => ({
  id: "s1", formId: "f", name: "Opening", timezone: "UTC", recurrence: "DAILY", daysOfWeek: [], dayOfMonth: null,
  startDate: "2026-12-14", endDate: null, windows: [windowForDue(6 * 60)], assignScope: "WORKSPACE", assignRole: null,
  assignUserIds: [], completionMode: "SHARED", reminderMinutes: null, isActive: true, status: "ACTIVE", assignedTo: null,
  nextDueAt: null, recent: { completed: 0, missed: 0, overdue: 0, completionPct: null }, ...over,
});

test("a due time becomes one daily item that stays completable, as late, until the end of the day", () => {
  expect(windowForDue(6 * 60)).toEqual({ startMinutes: 0, dueMinutes: 360, graceMinutes: 1080 });
  expect(windowForDue(0)).toEqual({ startMinutes: 0, dueMinutes: 1440, graceMinutes: 0 });
  expect(windowForDue(23 * 60 + 59)).toEqual({ startMinutes: 0, dueMinutes: 1439, graceMinutes: 1 });
});

test("problems are explained before saving", () => {
  const draft = defaultScheduleDraft("Opening", new Date(2026, 11, 14));
  expect(scheduleIssue(draft)).toBeUndefined();
  expect(scheduleIssue({ ...draft, dueDate: "" })).toMatch(/due date/);
  expect(scheduleIssue({ ...draft, repeat: "custom" })).toMatch(/day of the week/);
  expect(scheduleIssue({ ...draft, assignScope: "ROLE" })).toMatch(/assigned/);
  expect(scheduleIssue({ ...draft, assignScope: "USER" })).toMatch(/person/);
  expect(scheduleIssue({ ...draft, endDate: "2026-12-01" })).toMatch(/end date/);
});

test("repeat choices map onto the existing recurrence model", () => {
  const draft = { ...defaultScheduleDraft("Opening", new Date(2026, 11, 14)), dueMinutes: 8 * 60 };
  expect(draftToInput(draft)).toMatchObject({ recurrence: "ONCE", daysOfWeek: [], startDate: "2026-12-14", endDate: null, assignScope: "WORKSPACE", isActive: true });
  expect(draftToInput({ ...draft, repeat: "daily" }).recurrence).toBe("DAILY");
  expect(draftToInput({ ...draft, repeat: "weekly" })).toMatchObject({ recurrence: "WEEKLY", daysOfWeek: [1] });
  expect(draftToInput({ ...draft, repeat: "custom", customDays: [5, 1, 3] })).toMatchObject({ recurrence: "WEEKLY", daysOfWeek: [1, 3, 5] });
  expect(draftToInput({ ...draft, repeat: "monthly" })).toMatchObject({ recurrence: "MONTHLY", dayOfMonth: 14 });
  expect(draftToInput({ ...draft, repeat: "daily" }).daysOfWeek).toEqual([]);
  expect(draftToInput({ ...draft, name: "  " }).name).toBeUndefined();
});

test("assignment decides who completes it, and is optional", () => {
  const draft = defaultScheduleDraft("Opening", new Date(2026, 11, 14));
  const open = draftToInput({ ...draft, completionMode: "INDIVIDUAL" });
  expect(open).toMatchObject({ assignScope: "WORKSPACE", completionMode: "SHARED", assignUserIds: [] });
  const role = draftToInput({ ...draft, assignScope: "ROLE", assignRole: "member", completionMode: "INDIVIDUAL" });
  expect(role).toMatchObject({ assignRole: "member", completionMode: "INDIVIDUAL" });
  expect(draftToInput({ ...draft, assignScope: "USER", assignUserIds: ["u1"], assignRole: "member" })).toMatchObject({ assignRole: null, assignUserIds: ["u1"] });
  expect(needsCompletionChoice(draft)).toBe(false);
  expect(needsCompletionChoice({ assignScope: "ROLE", assignUserIds: [] })).toBe(true);
  expect(needsCompletionChoice({ assignScope: "USER", assignUserIds: ["a"] })).toBe(false);
  expect(needsCompletionChoice({ assignScope: "USER", assignUserIds: ["a", "b"] })).toBe(true);
});

test("a saved schedule loads back into the sheet and saves unchanged", () => {
  const saved = schedule({ recurrence: "WEEKLY", daysOfWeek: [1], assignScope: "ROLE", assignRole: "member", completionMode: "INDIVIDUAL", reminderMinutes: 60 });
  const draft = draftFromSchedule(saved);
  expect(draft).toMatchObject({ name: "Opening", repeat: "weekly", dueMinutes: 360, dueDate: "2026-12-14", reminderMinutes: 60, assignRole: "member" });
  expect(draftToInput(draft)).toMatchObject({ recurrence: "WEEKLY", daysOfWeek: [1], windows: saved.windows, assignRole: "member", completionMode: "INDIVIDUAL", reminderMinutes: 60 });
  expect(draftFromSchedule(schedule({ recurrence: "WEEKLY", daysOfWeek: [3, 1] })).repeat).toBe("custom");
  expect(draftFromSchedule(schedule({ recurrence: "ONCE" })).repeat).toBe("never");
  expect(draftFromSchedule(schedule({ windows: [windowForDue(0)] })).dueMinutes).toBe(0);
});

test("older schedules with several windows keep them when edited", () => {
  const windows = [{ startMinutes: 360, dueMinutes: 420, graceMinutes: 0 }, { startMinutes: 720, dueMinutes: 780, graceMinutes: 0 }];
  const draft = draftFromSchedule(schedule({ windows, endDate: "2027-01-01" }));
  expect(draftToInput(draft)).toMatchObject({ windows, endDate: "2027-01-01" });
});

test("schedule labels read naturally", () => {
  const base = { daysOfWeek: [] as number[], dayOfMonth: null, startDate: "2026-12-14" };
  const window = [{ startMinutes: 0, dueMinutes: 360, graceMinutes: 0 }];
  expect(scheduleLabel({ ...base, recurrence: "DAILY", windows: window })).toBe("Daily · due 6:00 AM");
  expect(scheduleLabel({ ...base, recurrence: "WEEKLY", daysOfWeek: [1], windows: window })).toBe("Weekly on Monday · due 6:00 AM");
  expect(scheduleLabel({ ...base, recurrence: "WEEKLY", daysOfWeek: [3, 1], windows: window })).toBe("Mon, Wed · due 6:00 AM");
  expect(scheduleLabel({ ...base, recurrence: "MONTHLY", dayOfMonth: 1, windows: window })).toBe("Monthly on the 1st · due 6:00 AM");
  expect(scheduleLabel({ ...base, recurrence: "ONCE", windows: window })).toMatch(/^Once · \w+ 14, due 6:00\sAM$/);
  expect(scheduleLabel({ ...base, recurrence: "DAILY", windows: [...window, ...window] })).toBe("Daily · 2 times a day");
});

test("due labels say when, relative to today", () => {
  const now = new Date(2026, 11, 13, 5, 0);
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
  expect(dueLabel(at(13, 6), now)).toMatch(/^today 6:00\sAM$/);
  expect(dueLabel(at(14, 6), now)).toMatch(/^tomorrow /);
  expect(dueLabel(at(30, 6), now)).toMatch(/^Dec 30 /);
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
