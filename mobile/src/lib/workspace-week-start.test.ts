import { expect, test } from "bun:test";
import {
  formatWorkspaceWeekStartsOnLabel,
  resolveWorkspaceWeekStartsOn,
  startOfWorkspaceWeek,
  workspaceWeekdayLabels,
} from "./workspace-week-start";

test("resolves week start with Sunday default", () => {
  expect(resolveWorkspaceWeekStartsOn(null)).toBe(0);
  expect(resolveWorkspaceWeekStartsOn(1)).toBe(1);
  expect(formatWorkspaceWeekStartsOnLabel(1)).toBe("Monday");
});

test("builds Sunday and Monday week starts", () => {
  const friday = new Date(2026, 11, 11, 15);
  expect(startOfWorkspaceWeek(friday, 0).toISOString().slice(0, 10)).toBe("2026-12-06");
  expect(startOfWorkspaceWeek(friday, 1).toISOString().slice(0, 10)).toBe("2026-12-07");
});

test("rotates weekday labels", () => {
  expect(workspaceWeekdayLabels(0)[0]).toBe("Sun");
  expect(workspaceWeekdayLabels(1)[0]).toBe("Mon");
  expect(workspaceWeekdayLabels(1)[6]).toBe("Sun");
});
