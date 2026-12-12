import { api } from "@/lib/api/api";
import type {
  WalkOccurrenceListItem,
  WalkPublishedTemplate,
  WalkRun,
  WalkRunListItem,
} from "./types";

const base = (teamId: string) => `/api/teams/${encodeURIComponent(teamId)}/walks`;

export function fetchPublishedWalks(teamId: string) {
  return api.get<WalkPublishedTemplate[]>(`${base(teamId)}/published`);
}

export function fetchAvailableOccurrences(teamId: string) {
  return api.get<WalkOccurrenceListItem[]>(`${base(teamId)}/occurrences/available`);
}

export function fetchWalkOccurrences(
  teamId: string,
  filters?: { from?: string; to?: string; status?: string; templateId?: string },
) {
  const qs = new URLSearchParams();
  if (filters?.from) qs.set("from", filters.from);
  if (filters?.to) qs.set("to", filters.to);
  if (filters?.status) qs.set("status", filters.status);
  if (filters?.templateId) qs.set("templateId", filters.templateId);
  const q = qs.toString();
  return api.get<WalkOccurrenceListItem[]>(
    `${base(teamId)}/occurrences${q ? `?${q}` : ""}`,
  );
}

export function fetchWalkRuns(teamId: string) {
  return api.get<WalkRunListItem[]>(`${base(teamId)}/runs`);
}

export function fetchWalkRun(teamId: string, runId: string) {
  return api.get<WalkRun>(`${base(teamId)}/runs/${encodeURIComponent(runId)}`);
}

export function startPublishedWalkRun(
  teamId: string,
  templateId: string,
  opts?: { isTest?: boolean; testSessionId?: string | null },
) {
  return api.post<WalkRun>(
    `${base(teamId)}/templates/${encodeURIComponent(templateId)}/runs`,
    opts ?? {},
  );
}

export function startOccurrenceRun(
  teamId: string,
  occurrenceId: string,
  opts?: { isTest?: boolean; prepareOnly?: boolean; lateEntryOverride?: boolean },
) {
  return api.post<WalkRun>(
    `${base(teamId)}/occurrences/${encodeURIComponent(occurrenceId)}/runs`,
    opts ?? {},
  );
}

export function submitWalkItemResponse(
  teamId: string,
  runId: string,
  itemId: string,
  body: {
    response: unknown;
    notes?: string | null;
    photoUrls?: string[] | null;
    skipFailureProcedure?: boolean;
    adminOverride?: boolean;
    adminOverrideReason?: string | null;
    lateEntryOverride?: boolean;
  },
) {
  return api.patch<WalkRun>(
    `${base(teamId)}/runs/${encodeURIComponent(runId)}/items/${encodeURIComponent(itemId)}`,
    body,
  );
}

export function completeWalkRun(
  teamId: string,
  runId: string,
  opts?: { lateEntryOverride?: boolean },
) {
  return api.post<WalkRun>(
    `${base(teamId)}/runs/${encodeURIComponent(runId)}/complete`,
    opts ?? {},
  );
}
