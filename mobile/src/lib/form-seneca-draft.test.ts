// @ts-expect-error Bun supplies this module at test runtime, outside Expo's types.
import { expect, test } from "bun:test";
import { definitionFromDraft, draftIssue, ideaPrompt, toDraftItems } from "./form-seneca-draft";

const items = toDraftItems([
  { label: "Unlock the front door", instructions: "", required: true, evidence: "none" },
  { label: "  Check fridge temperatures ", instructions: "Record any above 41F", evidence: "photo", required: false },
  { label: "   ", instructions: "", required: true, evidence: "none" },
]);

test("reviewed items become completion fields of one ordinary form", () => {
  const definition = definitionFromDraft({ title: "  Opening ", description: " Ready for the day ", showProgress: true, items });
  const fields = definition.sections[0]!.fields;
  expect(definition).toMatchObject({ title: "Opening", description: "Ready for the day", showProgress: true });
  expect(definition.sections[0]!.title).toBe("Opening");
  expect("kind" in definition).toBe(false);
  expect(fields.map((field) => [field.type, field.label, field.required])).toEqual([
    ["completion", "Unlock the front door", true],
    ["completion", "Check fridge temperatures", false],
  ]);
  expect(fields[1]).toMatchObject({ helpText: "Record any above 41F", evidence: "photo", evidenceWhen: "checked", requireEvidence: false });
  expect(fields[0]).not.toHaveProperty("evidence");
  expect(new Set(fields.map((field) => field.id)).size).toBe(2);
});

test("a draft needs a title and at least one real item", () => {
  expect(draftIssue({ title: "Opening", items })).toBeNull();
  expect(draftIssue({ title: "  ", items })).toMatch(/title/);
  expect(draftIssue({ title: "Opening", items: items.slice(2) })).toMatch(/item/);
  expect(ideaPrompt("Closing procedures")).toBe("Closing procedures checklist for my team");
});
