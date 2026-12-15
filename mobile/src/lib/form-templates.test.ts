import { expect, test } from "bun:test";
import { FORM_TEMPLATES } from "./form-templates";
import { completionProgress, hasCompletionFields } from "./form-answers";

test("every starter template builds a fresh, well-formed definition", () => {
  expect(new Set(FORM_TEMPLATES.map((template) => template.id)).size).toBe(FORM_TEMPLATES.length);
  for (const template of FORM_TEMPLATES) {
    const first = template.build();
    const second = template.build();
    const fields = first.sections.flatMap((section) => section.fields);
    expect(first.title).toBe(template.title);
    expect(fields.length).toBeGreaterThan(0);
    // Each copy gets its own IDs so two drafts never share fields.
    const ids = [...first.sections.map((section) => section.id), ...fields.map((field) => field.id)];
    expect(new Set(ids).size).toBe(ids.length);
    expect(second.sections[0]!.fields[0]!.id).not.toBe(fields[0]!.id);
    for (const field of fields) {
      expect(field.label.trim()).not.toBe("");
      if (field.type === "dropdown") expect(field.options?.length).toBeGreaterThan(1);
    }
  }
});

test("routine templates mix completion items with other fields and show progress", () => {
  const opening = FORM_TEMPLATES.find((template) => template.id === "opening-procedures")!.build();
  const types = new Set(opening.sections.flatMap((section) => section.fields).map((field) => field.type));
  expect(hasCompletionFields(opening)).toBe(true);
  expect(["yes_no", "image", "long_text"].every((type) => types.has(type as never))).toBe(true);
  expect(opening.showProgress).toBe(true);
  expect(completionProgress(opening, {})).toMatchObject({ done: 0, total: 5 });
  const incident = FORM_TEMPLATES.find((template) => template.id === "incident-report")!.build();
  expect(hasCompletionFields(incident)).toBe(false);
  expect(incident.showProgress).toBeUndefined();
});
