import { randomUUID } from "node:crypto";
import { formDefinitionSchema, type FormDefinition, type FormField } from "./forms/contracts";
import { validatePublishable } from "./forms/validation";

/**
 * Seneca drafts a checklist for a manager to review. A checklist is just a form with Completion Checkbox
 * fields, so the proposal carries a normal form definition. Nothing is created until the manager confirms
 * in the app, and then it is only a draft: Seneca never publishes or schedules.
 */
export type SenecaBuildFormDraft = {
  title?: unknown;
  description?: unknown;
  showProgress?: unknown;
  items?: unknown;
};

export type SenecaBuildFormItem = {
  label: string;
  instructions: string;
  required: boolean;
  evidence: "none" | "note" | "photo";
};

export type SenecaBuildFormProposal = {
  title: string;
  description: string;
  showProgress: boolean;
  items: SenecaBuildFormItem[];
  definition: FormDefinition;
};

const MAX_ITEMS = 40;
const BUILD_VERBS = /\b(create|build|make|draft|write|design|set ?up|put together|generate|come up with|need|want)\b/;
const FORM_NOUNS = /\b(check ?list|check-list|form|routine|procedure|procedures|sop|walk-?through list)\b/;
/** A checklist/form request that is not about a person's task or a check-in meeting. */
const NOT_A_FORM_REQUEST = /\b(task|todo|to-do|check-?in|1:1|one[- ]on[- ]one|recogni[sz]e|recognition)\b/;

export function isBuildFormQuestion(question: string): boolean {
  const q = question.toLowerCase();
  if (!BUILD_VERBS.test(q) || !FORM_NOUNS.test(q)) return false;
  // "create a task from this checklist" is a task request, not a request to build a checklist.
  return !NOT_A_FORM_REQUEST.test(q.replace(/check ?list/g, "list"));
}

const DRAFT_MARKER = /draft (check ?list|form)/i;

export function conversationHasBuildFormTopic(
  messages: Array<{ role: string; content: string }>,
  question: string,
): boolean {
  if (isBuildFormQuestion(question)) return true;
  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
  if (!lastAssistant || !DRAFT_MARKER.test(lastAssistant.content)) return false;
  // Only a refinement of the draft just shown keeps this a checklist conversation.
  return /\b(add|remove|drop|include|change|rename|also|instead|shorter|longer|reorder|require|photo|note|progress)\b/i
    .test(question);
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000\uD800-\uDFFF]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
}

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function newId(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function normalizeItems(raw: unknown): SenecaBuildFormItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: SenecaBuildFormItem[] = [];
  for (const entry of raw) {
    const source = typeof entry === "string" ? { label: entry } : (entry as Record<string, unknown> | null);
    if (!source || typeof source !== "object") continue;
    const label = titleCase(cleanText(source.label, 300).replace(/[.]+$/, ""));
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    const evidence = source.evidence === "photo" || source.evidence === "note" ? source.evidence : "none";
    items.push({
      label,
      instructions: cleanText(source.instructions, 1000),
      required: source.required !== false,
      evidence,
    });
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

function toField(item: SenecaBuildFormItem): FormField {
  return {
    id: newId("item"),
    type: "completion",
    label: item.label,
    helpText: item.instructions,
    required: item.required,
    ...(item.evidence !== "none" && { evidence: item.evidence, evidenceWhen: "checked" as const, requireEvidence: false }),
  };
}

/** Turns the model's draft into a validated proposal, or null when it has nothing usable. */
export function finalizeBuildFormProposal(
  draft: SenecaBuildFormDraft | null | undefined,
): SenecaBuildFormProposal | null {
  if (!draft || typeof draft !== "object") return null;
  const items = normalizeItems(draft.items);
  if (items.length === 0) return null;
  const title = titleCase(cleanText(draft.title, 300)) || "Checklist";
  const description = cleanText(draft.description, 2000);
  const showProgress = draft.showProgress !== false;
  const definition: FormDefinition = {
    title,
    description,
    showProgress,
    // Named sections keep the editor chrome (Save draft / section list) coherent
    // after Seneca creates the draft — empty titles look like a broken form.
    sections: [{ id: newId("group"), title, fields: items.map(toField) }],
  };
  const parsed = formDefinitionSchema.safeParse(definition);
  if (!parsed.success) return null;
  try {
    validatePublishable(parsed.data);
  } catch {
    return null;
  }
  return { title, description, showProgress, items, definition: parsed.data };
}

export function buildBuildFormConfirmationMessage(proposal: SenecaBuildFormProposal): string {
  const count = proposal.items.length;
  return [
    `Here's a draft checklist, "${proposal.title}", with ${count} ${count === 1 ? "item" : "items"}.`,
    "Nothing is created until you tap Create draft. You can edit it, then choose when it runs from the Schedule tab.",
  ].join(" ");
}

export const BUILD_FORM_PROMPT_RULES = `- If the user asks you to build or draft a checklist, routine, procedure or form, return buildForm: { title, description, showProgress, items: [{ label, instructions, required, evidence }] }. Each item is one responsibility someone confirms is done, written as a short action ("Wipe down prep surfaces"). Use 5 to 15 items unless the user asks otherwise. evidence is "none", "note" or "photo"; use "photo" only where proof matters (for example food safety). Do not invent schedules, assignees or deadlines: those are chosen in the app.`;
