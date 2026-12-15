import { api } from "./api/api";

export const FORM_FIELD_LABELS = {
  description: "Description",
  short_text: "Short answer",
  long_text: "Long answer",
  dropdown: "Dropdown",
  number: "Number",
  yes_no: "Yes / No",
  date: "Date",
  rating: "Rating",
  checkbox: "Checklist item",
  email: "Email",
  phone: "Phone",
  amount: "Amount",
  slider: "Number slider",
  scanner: "Barcode scanner",
  image_selection: "Image selection",
  location: "Location",
  signature: "Signature",
  file: "File upload",
  image: "Image upload",
  video: "Video upload",
  audio: "Audio recording",
  formula: "Calculation",
  completion: "Completion Checkbox",
} as const;

export type FormFieldType = keyof typeof FORM_FIELD_LABELS;
export type FormField = {
  id: string;
  type: FormFieldType;
  label: string;
  helpText: string;
  required: boolean;
  options?: string[];
  max?: number;
  min?: number;
  step?: number;
  currency?: string;
  images?: { label: string; url: string }[];
  calculation?: { operation: "sum" | "count_checked"; fieldIds: string[] };
  requireNoteOnNo?: boolean;
  /** Completion items: extra evidence to collect, and when it applies. */
  evidence?: "none" | "note" | "photo";
  evidenceWhen?: "checked" | "unchecked";
  requireEvidence?: boolean;
  /** Completion items: create a corrective Task when the item is submitted unchecked. */
  followUpTask?: boolean;
};
export type FormSection = { id: string; title: string; fields: FormField[] };
/**
 * A checklist is just a form with Completion Checkbox fields. `kind` is a deprecated leftover on
 * definitions saved while checklists were a separate template type; it has no behaviour of its own.
 */
export type FormDefinition = {
  title: string;
  description: string;
  /** Show a progress indicator (completed of required) while filling. */
  showProgress?: boolean;
  /** @deprecated Only read so earlier checklists keep their progress indicator. */
  kind?: "form" | "checklist";
  sections: FormSection[];
};
export type FormAnswer =
  | string | number | boolean
  | { latitude: number; longitude: number }
  | { assetId: string; name: string }
  | { x: number; y: number }[][];
export type FormAnswers = Record<string, FormAnswer>;
export type FormSettings = { enabled: boolean; canManage: boolean };
export type FormDraft = { id: string; revision: number; definition: FormDefinition; updatedAt: string; archivedAt?: string | null };
export type FormPublished = { formId: string; versionId: string; version: number; definition: FormDefinition; publishedAt: string };
export type FormResponse = {
  id: string;
  versionId: string;
  definition: FormDefinition;
  answers: FormAnswers;
  submittedAt: string;
  submittedByName: string | null;
  occurrenceId?: string | null;
};
export type FormStats = { responseCount: number; lastResponseAt: string | null };
export type FormLibrary = {
  drafts: FormDraft[];
  published: FormPublished[];
  stats?: Record<string, FormStats>;
  /** How each scheduled form runs. A form with no entry is on demand. */
  schedules?: Record<string, FormScheduleSummary>;
};
export type FormProgress = { versionId: string; answers: FormAnswers; updatedAt: string };

export { formId } from "./form-ids";
import { formId } from "./form-ids";
import type { SenecaBuildFormProposal } from "./seneca-api";

/** A blank form. What it is (survey, checklist, report) is decided by the fields added to it. */
export function starterForm(): FormDefinition {
  return {
    title: "Untitled form",
    description: "",
    sections: [{ id: formId("group"), title: "", fields: [] }],
  };
}

export type FormRecurrence = "ON_DEMAND" | "ONCE" | "DAILY" | "WEEKLY" | "MONTHLY";
export type FormAssignScope = "WORKSPACE" | "ROLE" | "USER";
export type FormCompletionMode = "SHARED" | "INDIVIDUAL";
export type FormScheduleWindow = { startMinutes: number; dueMinutes: number; graceMinutes: number };
export type FormSchedule = {
  formId: string;
  timezone: string;
  recurrence: FormRecurrence;
  daysOfWeek: number[];
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
  windows: FormScheduleWindow[];
  assignScope: FormAssignScope;
  assignRole: string | null;
  assignUserIds: string[];
  completionMode: FormCompletionMode;
  isActive: boolean;
};
export type FormScheduleInput = Omit<FormSchedule, "formId" | "timezone" | "startDate" | "endDate" | "dayOfMonth" | "assignRole"> & {
  /** Omitted so the schedule follows the workspace time zone. */
  timezone?: string;
  startDate?: string;
  endDate?: string | null;
  dayOfMonth?: number;
  assignRole?: string | null;
};
export type FormScheduleSummary = Pick<FormSchedule, "timezone" | "recurrence" | "daysOfWeek" | "dayOfMonth" | "startDate" | "endDate" | "windows">;

/** Execution of a scheduled form. Counts occurrences only, never on-demand submissions. */
export type FormExecution = {
  applicable: boolean;
  from: string;
  to: string;
  scheduled: number;
  upcoming: number;
  open: number;
  overdue: number;
  completed: number;
  completedLate: number;
  missed: number;
  onTimePct: number | null;
  completionPct: number | null;
  outstandingFollowUps: number;
  history: {
    id: string; windowStart: string; dueAt: string; status: FormOccurrenceStatus; assigneeUserId: string;
    completedAt: string | null; completedByName: string | null; responseId: string | null;
  }[];
};
export type FormFieldAnalytics = {
  fieldId: string;
  label: string;
  type: FormFieldType;
  answered: number;
  yes?: number;
  no?: number;
  average?: number;
  min?: number;
  max?: number;
  choices?: { label: string; count: number }[];
};
export type FormAnalytics = {
  totalResponses: number;
  last7Days: number;
  lastResponseAt: string | null;
  recent: { id: string; submittedAt: string; submittedByName: string | null }[];
  fields: FormFieldAnalytics[];
};
export type FormOccurrenceStatus = "UPCOMING" | "AVAILABLE" | "COMPLETED" | "COMPLETED_LATE" | "MISSED" | "CANCELLED";
export type FormOccurrence = {
  id: string;
  formId: string;
  title: string;
  windowStart: string;
  dueAt: string;
  graceEndsAt: string;
  status: FormOccurrenceStatus;
  assigneeUserId: string;
  completionMode: FormCompletionMode;
  completedAt: string | null;
  completedByUserId: string | null;
  completedByName: string | null;
  responseId: string | null;
};

export const formsKey = (userId: string | undefined, teamId: string | undefined) =>
  ["workspace-forms", userId ?? null, teamId ?? null] as const;

export const formSettingsKey = (userId: string | undefined, teamId: string | undefined) =>
  ["workspace-forms-settings", userId ?? null, teamId ?? null] as const;

const base = (teamId: string) => `/api/teams/${encodeURIComponent(teamId)}/forms`;
const item = (teamId: string, id: string) => `${base(teamId)}/${encodeURIComponent(id)}`;

export const formsApi = {
  settings: (teamId: string) => api.get<FormSettings>(`${base(teamId)}/settings`),
  setEnabled: (teamId: string, enabled: boolean) => api.put<FormSettings>(`${base(teamId)}/settings`, { enabled }),
  library: (teamId: string) => api.get<FormLibrary>(base(teamId)),
  create: (teamId: string, definition: FormDefinition) => api.post<FormDraft>(base(teamId), { definition }),
  /** Seneca drafts a checklist from a description. Nothing is saved until the draft is created. */
  senecaDraft: (teamId: string, prompt: string) => api.post<SenecaBuildFormProposal>(`${base(teamId)}/seneca-draft`, { prompt }),
  delete: (teamId: string, id: string) => api.delete<{ deleted: true }>(item(teamId, id)),
  draft: (teamId: string, id: string) => api.get<FormDraft>(`${item(teamId, id)}/draft`),
  save: (teamId: string, id: string, revision: number, definition: FormDefinition) =>
    api.put<FormDraft>(`${item(teamId, id)}/draft`, { revision, definition }),
  publish: (teamId: string, id: string, revision: number) =>
    api.post<FormPublished>(`${item(teamId, id)}/publish`, { revision }),
  published: (teamId: string, id: string) => api.get<FormPublished>(`${item(teamId, id)}/published`),
  respond: (teamId: string, id: string, versionId: string, clientId: string, answers: FormAnswers, occurrenceId?: string) =>
    api.post<FormResponse>(`${item(teamId, id)}/responses`, { versionId, clientId, answers, ...(occurrenceId ? { occurrenceId } : {}) }),
  schedule: (teamId: string, id: string) => api.get<FormSchedule | null>(`${item(teamId, id)}/schedule`),
  saveSchedule: (teamId: string, id: string, input: FormScheduleInput) =>
    api.put<FormSchedule>(`${item(teamId, id)}/schedule`, input),
  occurrences: (teamId: string, from: Date, to: Date, formId?: string) => {
    const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), ...(formId ? { formId } : {}) });
    return api.get<FormOccurrence[]>(`${base(teamId)}/occurrences?${params}`);
  },
  analytics: (teamId: string, id: string) => api.get<FormAnalytics>(`${item(teamId, id)}/analytics`),
  execution: (teamId: string, id: string, from?: Date, to?: Date) => {
    const params = new URLSearchParams({ ...(from ? { from: from.toISOString() } : {}), ...(to ? { to: to.toISOString() } : {}) });
    return api.get<FormExecution>(`${item(teamId, id)}/execution${params.size ? `?${params}` : ""}`);
  },
  exportCsv: (teamId: string, id: string) => api.get<{ filename: string; csv: string }>(`${item(teamId, id)}/export`),
  responses: (teamId: string, id: string) => api.get<FormResponse[]>(`${item(teamId, id)}/responses`),
  response: (teamId: string, id: string, responseId: string) =>
    api.get<FormResponse>(`${item(teamId, id)}/responses/${encodeURIComponent(responseId)}`),
  archive: (teamId: string, id: string, archived: boolean) =>
    api.put<FormDraft>(`${item(teamId, id)}/archive`, { archived }),
  progress: (teamId: string, id: string, scope = "") =>
    api.get<FormProgress | null>(`${item(teamId, id)}/progress${scope ? `?scope=${encodeURIComponent(scope)}` : ""}`),
  saveProgress: (teamId: string, id: string, versionId: string, answers: FormAnswers, scope = "") =>
    api.put<FormProgress>(`${item(teamId, id)}/progress`, { versionId, answers, ...(scope ? { scope } : {}) }),
  clearProgress: (teamId: string, id: string, scope = "") =>
    api.delete<{ deleted: true }>(`${item(teamId, id)}/progress${scope ? `?scope=${encodeURIComponent(scope)}` : ""}`),
  deleteResponse: (teamId: string, id: string, responseId: string) =>
    api.delete<{ deleted: true }>(`${item(teamId, id)}/responses/${encodeURIComponent(responseId)}`),
};
