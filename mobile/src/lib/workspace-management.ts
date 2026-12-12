import type { TeamRole } from "@/lib/types";

export function canManageWorkspace(role?: TeamRole | string | null) {
  return role === "owner" || role === "team_leader";
}

export function canOpenWorkspaceTitleMenu({
  enabled,
}: {
  enabled: boolean;
  teamCount: number;
  activeRole?: TeamRole | string | null;
}) {
  // Zero workspaces still open the sheet so Create / Join stay one tap away.
  return enabled;
}

export function workspaceManagementCapabilities(
  role?: TeamRole | string | null,
) {
  const owner = role === "owner";
  const leader = owner || role === "team_leader";
  return {
    canEditDetails: leader,
    canManageMembers: leader,
    canManagePermissions: leader,
    canManageStandards: owner,
    canDelete: owner,
    canLeave: Boolean(role) && !owner,
  };
}
