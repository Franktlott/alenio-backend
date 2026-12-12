import { describe, expect, test } from "bun:test";
import {
  canChangeWorkspaceWeekStartsOn,
  resolveWorkspaceWeekStartsOn,
  validateWorkspaceWeekStartsOn,
} from "./workspace-week-start";

describe("workspace week start", () => {
  test("reserves writes for owners", () => {
    expect(canChangeWorkspaceWeekStartsOn("owner")).toBe(true);
    expect(canChangeWorkspaceWeekStartsOn("team_leader")).toBe(false);
    expect(canChangeWorkspaceWeekStartsOn("member")).toBe(false);
  });

  test("validates Sunday and Monday only", () => {
    expect(validateWorkspaceWeekStartsOn(0)).toEqual({ ok: true, value: 0 });
    expect(validateWorkspaceWeekStartsOn(1)).toEqual({ ok: true, value: 1 });
    expect(validateWorkspaceWeekStartsOn("1")).toEqual({ ok: true, value: 1 });
    expect(validateWorkspaceWeekStartsOn(2).ok).toBe(false);
    expect(validateWorkspaceWeekStartsOn(null).ok).toBe(false);
  });

  test("resolves null and invalid stored values to Sunday", () => {
    expect(resolveWorkspaceWeekStartsOn(null)).toBe(0);
    expect(resolveWorkspaceWeekStartsOn(undefined)).toBe(0);
    expect(resolveWorkspaceWeekStartsOn(7)).toBe(0);
    expect(resolveWorkspaceWeekStartsOn(1)).toBe(1);
  });
});
