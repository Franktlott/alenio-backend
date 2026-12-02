import { describe, expect, test } from "bun:test";

// Pure mapping mirrored from workspace-chat (keep in sync if roles change).
function conversationRoleForTeamRole(
  role: string,
): "owner" | "admin" | "member" {
  if (role === "owner") return "owner";
  if (role === "team_leader" || role === "workspace_admin") return "admin";
  return "member";
}

describe("workspace chat role mapping", () => {
  test("maps workspace roles onto conversation roles", () => {
    expect(conversationRoleForTeamRole("owner")).toBe("owner");
    expect(conversationRoleForTeamRole("team_leader")).toBe("admin");
    expect(conversationRoleForTeamRole("workspace_admin")).toBe("admin");
    expect(conversationRoleForTeamRole("member")).toBe("member");
    expect(conversationRoleForTeamRole("other")).toBe("member");
  });
});
