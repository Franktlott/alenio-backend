import type { FormAnswer, FormAnswers, FormDefinition, FormField } from "./forms";

export function noteKey(fieldId: string): string {
  return `${fieldId}:note`;
}

/** Answer key for a completion item's note or photo evidence. */
export function evidenceKey(field: FormField): string {
  return `${field.id}:${field.evidence === "photo" ? "photo" : "note"}`;
}

/** Evidence is asked for only when the item's condition is met (checked by default). */
export function evidenceApplies(field: FormField, answers: FormAnswers): boolean {
  if (field.type !== "completion" || !field.evidence || field.evidence === "none") return false;
  const done = answers[field.id] === true;
  return (field.evidenceWhen ?? "checked") === "checked" ? done : !done;
}

const allFields = (definition: FormDefinition) => definition.sections.flatMap((section) => section.fields);

/** A checklist is any form with Completion Checkbox fields; there is no separate type. */
export const hasCompletionFields = (definition: FormDefinition) => allFields(definition).some((field) => field.type === "completion");

/**
 * Whether the progress indicator shows. An explicit setting wins; definitions saved while checklists
 * were a template type (and never touched since) keep their indicator.
 */
export const showsProgress = (definition: FormDefinition) =>
  (definition.showProgress ?? definition.kind === "checklist") && completionProgress(definition, {}).total > 0;

export type CompletionProgress = {
  done: number;
  total: number;
  percent: number;
  /** True when the total counts required fields; false when no field is required and every item counts. */
  required: boolean;
  /** "items" when everything counted is a Completion Checkbox, otherwise "fields". */
  noun: "items" | "fields";
};

/**
 * Real completion, not sections viewed: required fields that are done (a Completion Checkbox is
 * done when checked, any other field when answered). When nothing is required, every Completion
 * Checkbox counts instead so an all-optional routine still shows progress.
 */
export function completionProgress(definition: FormDefinition, answers: FormAnswers, includeOptional = false): CompletionProgress {
  const countable = allFields(definition).filter((field) => field.type !== "description" && field.type !== "formula");
  const required = countable.filter((field) => field.required);
  const counted = required.length ? required : includeOptional ? countable : countable.filter((field) => field.type === "completion");
  const isDone = (field: FormField) => {
    const value = answers[field.id];
    return field.type === "completion" ? value === true : value !== undefined && !(typeof value === "string" && !value.trim());
  };
  const done = counted.filter(isDone).length;
  return {
    done,
    total: counted.length,
    percent: counted.length ? Math.round((done / counted.length) * 100) : 0,
    required: required.length > 0,
    noun: counted.every((field) => field.type === "completion") ? "items" : "fields",
  };
}

/** Writes the effective progress setting and drops the legacy kind, so saving never changes behaviour. */
export function normalizeDefinition(definition: FormDefinition): FormDefinition {
  const { kind: _legacy, ...rest } = definition;
  const showProgress = definition.showProgress ?? (definition.kind === "checklist" ? true : undefined);
  return showProgress === undefined ? rest : { ...rest, showProgress };
}

/**
 * Why a submit is not allowed yet, shared by Fill and the preview. The server
 * enforces the same rules; this only avoids a round trip.
 */
export function missingRequired(definition: FormDefinition, answers: FormAnswers): string | undefined {
  for (const field of definition.sections.flatMap((section) => section.fields)) {
    if (field.type === "description" || field.type === "formula") continue;
    const value = answers[field.id];
    if (field.type === "completion") {
      if (field.required && value !== true) return `Complete “${field.label || "Untitled item"}”`;
      if (field.requireEvidence && evidenceApplies(field, answers) && !answers[evidenceKey(field)]) {
        return `${field.evidence === "photo" ? "Add a photo" : "Add a note"} for “${field.label || "Untitled item"}”`;
      }
      continue;
    }
    if (field.required && (value === undefined || (typeof value === "string" && !value.trim()))) {
      return `Answer “${field.label || "Untitled question"}”`;
    }
  }
  return undefined;
}

/**
 * Sets or clears one answer. A Yes/No note only belongs to a "No" answer, but a
 * completion item keeps its evidence when it is toggled.
 */
export function applyAnswer(definition: FormDefinition, current: FormAnswers, field: string, value: FormAnswer | undefined): FormAnswers {
  const completion = definition.sections.some((section) => section.fields.some((item) => item.id === field && item.type === "completion"));
  const next = { ...current };
  if (value === undefined) delete next[field];
  else next[field] = value;
  if (value !== false && !completion) delete next[`${field}:note`];
  return next;
}

export function calculateFormValue(field: FormField, answers: FormAnswers): number {
  const calculation = field.calculation;
  if (!calculation) return 0;
  return calculation.fieldIds.reduce((total, id) => {
    const value = answers[id];
    if (calculation.operation === "count_checked") return total + (value === true ? 1 : 0);
    return total + (typeof value === "number" && Number.isFinite(value) ? value : 0);
  }, 0);
}

export function calculateFormValues(definition: FormDefinition, answers: FormAnswers): FormAnswers {
  const formulas = new Map(definition.sections.flatMap((section) => section.fields)
    .filter((field) => field.type === "formula").map((field) => [field.id, field]));
  const values: FormAnswers = { ...answers };
  const visiting = new Set<string>();
  const calculated = new Set<string>();
  function evaluate(field: FormField) {
    // An unfinished draft can contain a cycle; preview must still be usable.
    if (calculated.has(field.id) || visiting.has(field.id)) return;
    visiting.add(field.id);
    for (const id of field.calculation?.fieldIds ?? []) {
      const dependency = formulas.get(id);
      if (dependency) evaluate(dependency);
    }
    const value = calculateFormValue(field, values);
    if (Number.isFinite(value)) values[field.id] = value;
    visiting.delete(field.id);
    calculated.add(field.id);
  }
  formulas.forEach(evaluate);
  return values;
}

export function formatFormAnswer(value: FormAnswers[string] | undefined): string {
  if (value === undefined) return "No answer";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return "Signature captured";
  if (typeof value === "object") {
    if ("assetId" in value) return value.name;
    return `${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)}`;
  }
  return String(value);
}

export function answerNumber(text: string): number | undefined {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text.trim())) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

export function ratingChoices(min: number, max: number, step: number): number[] | null {
  if (![min, max, step].every(Number.isSafeInteger) || min < 1 || max < min || step < 1) return null;
  const count = Math.floor((max - min) / step) + 1;
  if (count > 20) return null;
  return Array.from({ length: count }, (_, index) => min + index * step);
}
