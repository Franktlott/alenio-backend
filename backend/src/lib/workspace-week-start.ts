export type WorkspaceWeekStartsOn = 0 | 1;

export const DEFAULT_WORKSPACE_WEEK_STARTS_ON: WorkspaceWeekStartsOn = 0;

export function canChangeWorkspaceWeekStartsOn(role?: string | null): boolean {
  return role === "owner";
}

export function validateWorkspaceWeekStartsOn(
  raw: unknown,
): { ok: true; value: WorkspaceWeekStartsOn } | { ok: false; message: string } {
  if (raw === 0 || raw === 1) return { ok: true, value: raw };
  if (raw === "0" || raw === "1") {
    return { ok: true, value: Number(raw) as WorkspaceWeekStartsOn };
  }
  return { ok: false, message: "weekStartsOn must be 0 (Sunday) or 1 (Monday)" };
}

export function resolveWorkspaceWeekStartsOn(
  raw: number | null | undefined,
): WorkspaceWeekStartsOn {
  if (raw === 0 || raw === 1) return raw;
  return DEFAULT_WORKSPACE_WEEK_STARTS_ON;
}
