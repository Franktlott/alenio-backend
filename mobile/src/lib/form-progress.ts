import type { FormAnswers, FormProgress } from "./forms";

/** A checklist in progress, journaled on the device so a resume works offline and before the server saves. */
export type LocalFormProgress = { versionId: string; answers: FormAnswers; updatedAt: string };

export const progressKey = (userId: string, teamId: string, formId: string, scope = "") =>
  `forms-progress:v1:${encodeURIComponent(userId)}:${encodeURIComponent(teamId)}:${encodeURIComponent(formId)}:${encodeURIComponent(scope)}`;

export function readLocalProgress(raw: string | null): LocalFormProgress | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LocalFormProgress> | null;
    if (!value || typeof value.versionId !== "string" || typeof value.updatedAt !== "string"
      || !value.answers || typeof value.answers !== "object" || Array.isArray(value.answers)) return null;
    return { versionId: value.versionId, answers: value.answers, updatedAt: value.updatedAt };
  } catch {
    return null;
  }
}

/**
 * The newest saved progress that still matches the published version. Progress
 * recorded against an older version is ignored so answers never apply to a
 * checklist that has changed underneath them.
 */
export function pickProgress(
  local: LocalFormProgress | null,
  server: FormProgress | null | undefined,
  versionId: string,
): LocalFormProgress | null {
  const candidates = [local, server ?? null].filter(
    (item): item is LocalFormProgress | FormProgress => !!item && item.versionId === versionId && Object.keys(item.answers).length > 0,
  );
  if (!candidates.length) return null;
  const newest = candidates.reduce((a, b) => (Date.parse(b.updatedAt) > Date.parse(a.updatedAt) ? b : a));
  return { versionId: newest.versionId, answers: newest.answers, updatedAt: newest.updatedAt };
}
