import { describe, expect, test } from "bun:test";
import { isWorkspaceEngagementExempt } from "./workspace-read-only";

describe("isWorkspaceEngagementExempt", () => {
  test("allows react and comment mutations", () => {
    expect(
      isWorkspaceEngagementExempt("/api/teams/t1/activity/a1/react"),
    ).toBe(true);
    expect(
      isWorkspaceEngagementExempt("/api/teams/t1/activity/a1/comments"),
    ).toBe(true);
    expect(
      isWorkspaceEngagementExempt(
        "/api/teams/t1/activity/a1/comments/c1/react",
      ),
    ).toBe(true);
    expect(
      isWorkspaceEngagementExempt("/api/teams/t1/activity/a1/comments/c1"),
    ).toBe(true);
    expect(
      isWorkspaceEngagementExempt("/web/api/teams/t1/activity/a1/react"),
    ).toBe(true);
  });

  test("keeps create/edit/delete of posts locked", () => {
    expect(isWorkspaceEngagementExempt("/api/teams/t1/activity/posts")).toBe(
      false,
    );
    expect(isWorkspaceEngagementExempt("/api/teams/t1/activity/a1")).toBe(
      false,
    );
    expect(
      isWorkspaceEngagementExempt("/api/teams/t1/activity/a1/hide"),
    ).toBe(false);
    expect(isWorkspaceEngagementExempt("/api/teams/t1/tasks")).toBe(false);
  });
});
