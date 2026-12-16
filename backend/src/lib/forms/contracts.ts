import { z } from "zod";

export const FORM_FIELD_TYPES = [
  "description", "short_text", "long_text", "dropdown", "number", "yes_no",
  "date", "rating", "checkbox", "email", "phone", "amount", "slider", "scanner",
  "image_selection", "location", "signature", "file", "image", "video", "audio",
  "formula", "completion",
] as const;
export const FORM_KINDS = ["form", "checklist"] as const;

export const formStableIdSchema = z.string().max(128).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
  .refine((id) => id !== "constructor" && id !== "prototype", "Reserved ID");

/** PostgreSQL cannot store U+0000 or unpaired UTF-16 code units. */
export const isStorableFormText = (text: string) => !/[\u0000\uD800-\uDFFF]/u.test(text);
const text = (max: number) => z.string().max(max).refine(isStorableFormText, "Invalid text");
const optionLabel = text(300);
const fieldSchema = z.object({
  id: formStableIdSchema,
  type: z.enum(FORM_FIELD_TYPES),
  label: text(300),
  helpText: text(10_000),
  required: z.boolean(),
  options: z.array(optionLabel).max(100).optional(),
  max: z.number().optional(),
  min: z.number().optional(),
  step: z.number().optional(),
  currency: text(12).optional(),
  images: z.array(z.object({ label: optionLabel, url: text(2048) })).max(100).optional(),
  calculation: z.object({
    operation: z.enum(["sum", "count_checked"]),
    fieldIds: z.array(formStableIdSchema).max(200),
  }).optional(),
  requireNoteOnNo: z.boolean().optional(),
  /** Completion items only. What extra evidence to collect, and when. */
  evidence: z.enum(["none", "note", "photo"]).optional(),
  evidenceWhen: z.enum(["checked", "unchecked"]).optional(),
  requireEvidence: z.boolean().optional(),
  /** Completion items only. Create a corrective follow-up Task when the item is submitted unchecked. */
  followUpTask: z.boolean().optional(),
});

const sectionSchema = z.object({
  id: formStableIdSchema,
  title: text(300),
  fields: z.array(fieldSchema).max(200),
});

export const formDefinitionSchema = z.object({
  title: text(300),
  description: text(10_000),
  /**
   * Deprecated. Forms and checklists are one thing; a checklist is a form with completion fields.
   * Still accepted so definitions saved earlier parse. It has no behaviour of its own, except that
   * `kind: "checklist"` without an explicit `showProgress` keeps showing completion progress.
   */
  kind: z.enum(FORM_KINDS).optional(),
  /** Show a completed/required progress indicator while filling this form. */
  showProgress: z.boolean().optional(),
  sections: z.array(sectionSchema).max(50),
}).superRefine((definition, ctx) => {
  const ids = new Set<string>();
  let fields = 0;
  const add = (id: string, path: (string | number)[]) => {
    if (ids.has(id)) ctx.addIssue({ code: "custom", path, message: "Section and field IDs must be unique" });
    ids.add(id);
  };
  definition.sections.forEach((section, i) => {
    add(section.id, ["sections", i, "id"]);
    section.fields.forEach((field, j) => add(field.id, ["sections", i, "fields", j, "id"]));
    fields += section.fields.length;
  });
  if (fields > 200) ctx.addIssue({ code: "custom", path: ["sections"], message: "A form may have at most 200 fields" });
});

export const revisionSchema = z.number().int().min(1).max(2_147_483_647);
export const formSubmissionSchema = z.object({
  versionId: formStableIdSchema,
  clientId: text(128).refine((id) => !!id.trim(), "A client ID is required"),
  answers: z.record(z.string(), z.unknown()),
  // Completes a scheduled occurrence instead of an on-demand response.
  occurrenceId: formStableIdSchema.optional(),
  // Completes a form-required Task (materialized occurrence). Mutually exclusive with occurrenceId.
  taskId: formStableIdSchema.optional(),
}).superRefine((value, ctx) => {
  if (value.occurrenceId && value.taskId) {
    ctx.addIssue({
      code: "custom",
      path: ["taskId"],
      message: "A response cannot complete both a scheduled form and a task",
    });
  }
});

/** ON_DEMAND only appears on schedules saved before a form could have many; it means "no schedule". */
export const FORM_RECURRENCES = ["ON_DEMAND", "ONCE", "DAILY", "WEEKLY", "MONTHLY"] as const;
export const FORM_SCHEDULE_REPEATS = ["ONCE", "DAILY", "WEEKLY", "MONTHLY"] as const;
export const FORM_ASSIGN_SCOPES = ["WORKSPACE", "ROLE", "USER"] as const;
export const FORM_COMPLETION_MODES = ["SHARED", "INDIVIDUAL"] as const;
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date");
export const MAX_REMINDER_MINUTES = 7 * 24 * 60;
export const formScheduleSchema = z.object({
  /** Shown in lists and the Agenda; defaults to the form name. */
  name: text(120).optional(),
  timezone: z.string().max(100).optional(),
  recurrence: z.enum(FORM_SCHEDULE_REPEATS),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  dayOfMonth: z.number().int().min(1).max(31).optional(),
  startDate: localDate.optional(),
  endDate: localDate.nullable().optional(),
  windows: z.array(z.object({
    startMinutes: z.number().int().min(0).max(1439),
    dueMinutes: z.number().int().min(1).max(2879),
    graceMinutes: z.number().int().min(0).max(1440).default(0),
  })).max(24).default([]),
  assignScope: z.enum(FORM_ASSIGN_SCOPES).default("WORKSPACE"),
  assignRole: text(100).nullable().optional(),
  assignUserIds: z.array(z.string().min(1).max(128)).max(500).optional(),
  completionMode: z.enum(FORM_COMPLETION_MODES).default("SHARED"),
  /** Remind assignees this many minutes before each item is due. Omit for no reminder. */
  reminderMinutes: z.number().int().min(5).max(MAX_REMINDER_MINUTES).nullable().optional(),
  isActive: z.boolean().default(true),
});

export type FormFieldType = typeof FORM_FIELD_TYPES[number];
export type FormField = z.infer<typeof fieldSchema>;
export type FormSection = z.infer<typeof sectionSchema>;
export type FormDefinition = z.infer<typeof formDefinitionSchema>;
export type FormSettings = { enabled: boolean; canManage: boolean };
export type FormDeletion = { deleted: true };
export type FormDraft = { id: string; revision: number; definition: FormDefinition; updatedAt: string; archivedAt: string | null };
export type FormPublished = { formId: string; versionId: string; version: number; definition: FormDefinition; publishedAt: string };
export type FormAssetRef = { assetId: string; name: string };
export type FormAssetUpload = { name: string; mimeType: string; base64: string };
export type FormAnswer = string | number | boolean | { latitude: number; longitude: number }
  | FormAssetRef | { x: number; y: number }[][];
export type FormAnswers = Record<string, FormAnswer>;
export type FormResponse = {
  id: string;
  versionId: string;
  definition: FormDefinition;
  answers: FormAnswers;
  submittedAt: string;
  submittedByName: string | null;
  /** Set when this response completed a scheduled occurrence. */
  occurrenceId: string | null;
  /** Set when this response completed a form-required Task (Task.id). */
  taskId: string | null;
};
export type FormStats = { responseCount: number; lastResponseAt: string | null };
export type FormLibrary = {
  drafts: FormDraft[]; published: FormPublished[]; stats: Record<string, FormStats>;
  /** Live schedules (running, upcoming or paused) per form. Forms without any are absent. */
  scheduleCounts: Record<string, number>;
};
export type FormProgress = { versionId: string; answers: FormAnswers; updatedAt: string };
export type FormSubmission = z.infer<typeof formSubmissionSchema>;

export type FormScheduleInput = z.infer<typeof formScheduleSchema>;
export type FormScheduleStatus = "ACTIVE" | "UPCOMING" | "PAUSED" | "COMPLETED" | "CANCELLED";
export type FormSchedule = {
  id: string;
  formId: string;
  /** Always set: falls back to the form name. */
  name: string;
  timezone: string;
  recurrence: typeof FORM_RECURRENCES[number];
  daysOfWeek: number[];
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
  windows: { startMinutes: number; dueMinutes: number; graceMinutes: number }[];
  assignScope: typeof FORM_ASSIGN_SCOPES[number];
  assignRole: string | null;
  assignUserIds: string[];
  completionMode: typeof FORM_COMPLETION_MODES[number];
  reminderMinutes: number | null;
  isActive: boolean;
  status: FormScheduleStatus;
  /** Who it is assigned to, as a label. Null when it is open to every eligible member. */
  assignedTo: string | null;
  /** The next occurrence that still needs doing, if any. */
  nextDueAt: string | null;
  /** Last 30 days: finished, missed or overdue, and the share finished once anything has come due. */
  recent: { completed: number; missed: number; overdue: number; completionPct: number | null };
};
export type FormOccurrenceStatus = "UPCOMING" | "AVAILABLE" | "COMPLETED" | "COMPLETED_LATE" | "MISSED" | "CANCELLED";
export type FormOccurrence = {
  id: string;
  formId: string;
  scheduleId: string;
  /** The form's name. */
  title: string;
  /** The schedule's own name, when it differs from the form's. */
  scheduleName: string | null;
  /** A form with completion checkboxes presents as a checklist. */
  kind: "form" | "checklist";
  /** Role or people the schedule is assigned to; null when open to every eligible member. */
  assignedTo: string | null;
  windowStart: string;
  dueAt: string;
  graceEndsAt: string;
  status: FormOccurrenceStatus;
  /** "" for a shared occurrence, the member id for an individual one. */
  assigneeUserId: string;
  completionMode: typeof FORM_COMPLETION_MODES[number];
  completedAt: string | null;
  completedByUserId: string | null;
  completedByName: string | null;
  responseId: string | null;
};

/** Execution of a scheduled form. Only occurrences count, never on-demand submissions. */
export type FormExecution = {
  /** False for an on-demand form with no scheduled history: it has no expected count, so no rate. */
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
  /** On-time completions out of everything already due; null while nothing has come due. */
  onTimePct: number | null;
  /** Completed out of everything already due (completed, overdue and missed). */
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
  /** yes_no / completion / checkbox */
  yes?: number;
  no?: number;
  /** number-like fields */
  average?: number;
  min?: number;
  max?: number;
  /** dropdown / image_selection */
  choices?: { label: string; count: number }[];
};
export type FormAnalytics = {
  totalResponses: number;
  last7Days: number;
  lastResponseAt: string | null;
  recent: { id: string; submittedAt: string; submittedByName: string | null }[];
  fields: FormFieldAnalytics[];
};
