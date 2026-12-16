import { formId } from "./form-ids";
import type { FormDefinition, FormField } from "./forms";

/** One responsibility in a Seneca checklist draft while it is being reviewed. */
export type DraftItem = {
  key: string;
  label: string;
  instructions: string;
  required: boolean;
  evidence: "none" | "note" | "photo";
};

export const MAX_DRAFT_ITEMS = 40;
export const MAX_DRAFT_PROMPT = 1000;

export const DRAFT_IDEAS = [
  "Opening procedures",
  "Closing procedures",
  "Restroom cleaning",
  "Food safety walk-through",
  "Equipment check",
  "Shift handoff",
] as const;

export function toDraftItems(items: { label: string; instructions: string; required: boolean; evidence: DraftItem["evidence"] }[]): DraftItem[] {
  return items.map((item, index) => ({ ...item, key: `${index}-${item.label}` }));
}

/** The prompt sent to Seneca for a chosen idea, so one tap is enough. */
export function ideaPrompt(idea: string): string {
  return `${idea} checklist for my team`;
}

/** Turns the reviewed items into a normal form definition made of Completion Checkbox fields. */
export function definitionFromDraft(input: { title: string; description: string; showProgress: boolean; items: DraftItem[] }): FormDefinition {
  const fields: FormField[] = input.items
    .map((item) => ({ ...item, label: item.label.trim() }))
    .filter((item) => item.label)
    .slice(0, MAX_DRAFT_ITEMS)
    .map((item) => ({
      id: formId("item"),
      type: "completion" as const,
      label: item.label.slice(0, 300),
      helpText: item.instructions,
      required: item.required,
      ...(item.evidence !== "none" && { evidence: item.evidence, evidenceWhen: "checked" as const, requireEvidence: false }),
    }));
  const title = input.title.trim().slice(0, 300) || "Checklist";
  return {
    title,
    description: input.description.trim(),
    showProgress: input.showProgress,
    // Match backend Seneca drafts: a named section so the editor shows Save draft cleanly.
    sections: [{ id: formId("group"), title, fields }],
  };
}

/** A draft can be created when it has a title and at least one item with text. */
export function draftIssue(input: { title: string; items: DraftItem[] }): string | null {
  if (!input.title.trim()) return "Give the checklist a title.";
  if (!input.items.some((item) => item.label.trim())) return "Add at least one item.";
  return null;
}
