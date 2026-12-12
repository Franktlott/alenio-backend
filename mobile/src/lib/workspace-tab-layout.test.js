import { describe, expect, test } from "bun:test";
import { workspaceTabLayout } from "./workspace-tab-layout";

describe("workspace tab layout", () => {
  test("keeps all four labels in one row at compact widths", () => {
    expect(workspaceTabLayout(350, 1, false)).toBe("labels");
  });

  test("keeps icons on a wide track, including when badges are present", () => {
    expect(workspaceTabLayout(520, 1, true)).toBe("icons");
  });

  test("keeps phone tabs text-only even when there is room for icons", () => {
    expect(workspaceTabLayout(520, 1, true, false)).toBe("labels");
    expect(workspaceTabLayout(350, 1.5, false, false)).toBe("two-row");
  });

  test("wraps the whole control when available width or text size requires it", () => {
    expect(workspaceTabLayout(270, 1, false)).toBe("two-row");
    expect(workspaceTabLayout(350, 1.5, false)).toBe("two-row");
    expect(workspaceTabLayout(350, 1, true)).toBe("two-row");
  });
});
