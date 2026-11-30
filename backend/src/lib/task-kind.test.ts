import { describe, expect, test } from "bun:test";
import {
  isLocationTaskKind,
  isSharedTaskKind,
  isTaskKind,
  LEGACY_TASK_CLASSIFICATION,
  SHARED_TASK_KINDS,
  TASK_KINDS,
} from "./task-kind";

describe("task kinds", () => {
  test("exposes only the durable contract values", () => {
    expect(TASK_KINDS).toEqual(["workspace_task", "location_task", "reminder"]);
    expect(SHARED_TASK_KINDS).toEqual(["workspace_task", "location_task"]);
    expect(isTaskKind("workspace_task")).toBe(true);
    expect(isTaskKind("location_task")).toBe(true);
    expect(isTaskKind("reminder")).toBe(true);
    expect(isTaskKind("personal_task")).toBe(false);
    expect(isSharedTaskKind("location_task")).toBe(true);
    expect(isSharedTaskKind("reminder")).toBe(false);
    expect(isLocationTaskKind("location_task")).toBe(true);
    expect(isLocationTaskKind("workspace_task")).toBe(false);
  });

  test("uses the safe legacy classification", () => {
    expect(LEGACY_TASK_CLASSIFICATION).toEqual({
      kind: "workspace_task",
      momentumEligible: false,
    });
    expect(Object.isFrozen(LEGACY_TASK_CLASSIFICATION)).toBe(true);
  });
});
