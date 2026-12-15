import { formId } from "./form-ids";
import type { FormDefinition, FormField } from "./forms";

export type FormTemplateIcon = "alert" | "wrench" | "sunrise" | "droplets" | "moon";

export type FormTemplate = {
  id: string;
  title: string;
  description: string;
  /** What kind of work it fits, shown under the title. */
  hint: string;
  icon: FormTemplateIcon;
  build: () => FormDefinition;
};

type FieldInput = Partial<FormField> & Pick<FormField, "type" | "label">;
const field = (input: FieldInput): FormField => ({ id: formId(), helpText: "", required: false, ...input });
const item = (label: string, extra: Partial<FormField> = {}) => field({ type: "completion", label, required: true, ...extra });
const definition = (title: string, description: string, fields: FormField[], extra: Partial<FormDefinition> = {}): FormDefinition => ({
  title, description, ...extra, sections: [{ id: formId("group"), title: "", fields }],
});

/**
 * Starting points copied into a new draft. A template is only a definition: how often it runs and who
 * does it are set afterwards in the builder's Schedule tab, exactly like any other form.
 */
export const FORM_TEMPLATES: readonly FormTemplate[] = [
  {
    id: "incident-report",
    title: "Incident Report",
    description: "Record what happened, who was involved and what was done.",
    hint: "Best on demand",
    icon: "alert",
    build: () => definition("Incident Report", "Record what happened, who was involved and what was done.", [
      field({ type: "date", label: "Date of incident", required: true }),
      field({ type: "location", label: "Where did it happen?" }),
      field({ type: "dropdown", label: "Type of incident", required: true, options: ["Safety", "Customer", "Equipment", "Food safety", "Other"] }),
      field({ type: "long_text", label: "What happened?", required: true }),
      field({ type: "yes_no", label: "Was anyone injured?", required: true }),
      field({ type: "image", label: "Photo of the area" }),
      field({ type: "long_text", label: "Action taken" }),
    ]),
  },
  {
    id: "equipment-repair",
    title: "Equipment Repair Request",
    description: "Report equipment that needs attention.",
    hint: "Best on demand",
    icon: "wrench",
    build: () => definition("Equipment Repair Request", "Report equipment that needs attention.", [
      field({ type: "short_text", label: "Equipment name", required: true }),
      field({ type: "dropdown", label: "How urgent is it?", required: true, options: ["Can wait", "Soon", "Urgent", "Out of service"] }),
      field({ type: "long_text", label: "What is wrong?", required: true }),
      field({ type: "image", label: "Photo of the problem" }),
    ]),
  },
  {
    id: "opening-procedures",
    title: "Opening Procedures",
    description: "Get the store ready for the day.",
    hint: "Best recurring, daily",
    icon: "sunrise",
    build: () => definition("Opening Procedures", "Get the store ready for the day.", [
      item("Turn on equipment"),
      item("Restock supplies"),
      item("Clean countertops"),
      item("Prepare register area"),
      field({ type: "yes_no", label: "Is all equipment operational?", required: true, requireNoteOnNo: true }),
      field({ type: "image", label: "Capture station readiness" }),
      field({ type: "long_text", label: "Additional observations" }),
    ], { showProgress: true }),
  },
  {
    id: "restroom-cleaning",
    title: "Restroom Cleaning",
    description: "Keep restrooms clean and stocked.",
    hint: "Best recurring, several times a day",
    icon: "droplets",
    build: () => definition("Restroom Cleaning", "Keep restrooms clean and stocked.", [
      item("Wipe sinks and counters"),
      item("Clean toilets and urinals"),
      item("Sweep and mop the floor"),
      item("Restock soap and paper"),
      item("Empty waste containers"),
      field({ type: "long_text", label: "Notes" }),
    ], { showProgress: true }),
  },
  {
    id: "closing-procedures",
    title: "Closing Procedures",
    description: "Secure the store at the end of the day.",
    hint: "Best recurring, daily",
    icon: "moon",
    build: () => definition("Closing Procedures", "Secure the store at the end of the day.", [
      item("Clean and sanitize work areas"),
      item("Empty waste containers"),
      item("Turn off equipment"),
      item("Count and secure the till", { evidence: "note", requireEvidence: false }),
      item("Lock doors and set the alarm", { followUpTask: true }),
      field({ type: "long_text", label: "Anything the next shift should know?" }),
    ], { showProgress: true }),
  },
];

export function templateById(id: string): FormTemplate | undefined {
  return FORM_TEMPLATES.find((template) => template.id === id);
}
