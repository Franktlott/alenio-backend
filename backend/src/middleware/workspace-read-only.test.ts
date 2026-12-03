import { describe, expect, test } from "bun:test";
import {
  isWorkspaceEngagementExempt,
  isWorkspaceIdentityPatchExempt,
} from "./workspace-read-only";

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

describe("isWorkspaceIdentityPatchExempt", () => {
  test("allows team-root PATCH only", () => {
    expect(isWorkspaceIdentityPatchExempt("PATCH", "/api/teams/t1")).toBe(true);
    expect(isWorkspaceIdentityPatchExempt("PATCH", "/api/teams/t1/")).toBe(
      true,
    );
    expect(
      isWorkspaceIdentityPatchExempt("PATCH", "/web/api/teams/t1"),
    ).toBe(true);
    expect(
      isWorkspaceIdentityPatchExempt("PATCH", "/api/teams/t1/members/u1/role"),
    ).toBe(false);
    expect(isWorkspaceIdentityPatchExempt("POST", "/api/teams/t1")).toBe(
      false,
    );
  });
});
