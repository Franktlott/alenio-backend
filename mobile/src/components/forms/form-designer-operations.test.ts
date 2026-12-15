// @ts-expect-error Bun supplies this module at test runtime, outside Expo's types.
import { expect, test } from "bun:test";
import { calculateFormValues } from "../../lib/form-answers";
import type { FormField, FormSection } from "../../lib/forms";
import {
  duplicateField, duplicateSection, MAX_FORM_FIELDS, MAX_FORM_SECTIONS, moveItem, removeFormulaSources,
} from "./form-designer-operations";

function field(id: string, type: FormField["type"] = "number", options: Partial<FormField> = {}): FormField {
  return { id, type, label: id, helpText: "", required: false, ...options };
}

function sum(id: string, ...fieldIds: string[]) {
  return field(id, "formula", { calculation: { operation: "sum", fieldIds } });
}

function section(id: string, ...fields: FormField[]): FormSection {
  return { id, title: id, fields };
}

test("clones forward and chained references once, preserving external and original references", () => {
  const totals = section("totals", sum("total", "subtotal", "outside"), sum("subtotal", "price"), field("price"));
  const other = section("other", field("outside"), sum("grand", "total", "outside"));
  const original = [totals, other];
  const next = duplicateSection(original, "totals", (prefix) => prefix === "section" ? "copy" : "field");
  const [retained, copy, external] = next;
  expect(retained).toBe(totals);
  expect(external).toBe(other);
  expect(copy.id).toBe("copy");
  expect(copy.title).toBe(totals.title);
  const [clonedTotal, clonedSubtotal, clonedPrice] = copy.fields;
  expect(copy.fields.map((item) => item.id)).toEqual(["field", "field-1", "field-2"]);
  expect(clonedTotal.calculation?.fieldIds).toEqual([clonedSubtotal.id, "outside"]);
  expect(clonedSubtotal.calculation?.fieldIds).toEqual([clonedPrice.id]);
  expect(totals.fields[0].calculation?.fieldIds).toEqual(["subtotal", "outside"]);
  expect(other.fields[1].calculation?.fieldIds).toEqual(["total", "outside"]);

  const definition = { title: "Totals", description: "", sections: next };
  expect(calculateFormValues(definition, { price: 3, [clonedPrice.id]: 7, outside: 2 })).toMatchObject({
    total: 5, subtotal: 3, [clonedTotal.id]: 9, [clonedSubtotal.id]: 7, grand: 7,
  });

  const edited = removeFormulaSources(next, new Set([clonedPrice.id]));
  expect(edited[1].fields[1].calculation?.fieldIds).toEqual([]);
  expect(edited[1].fields[0]).toBe(clonedTotal);
  expect(edited[0]).toBe(totals);
  expect(edited[2]).toBe(other);
});

test("copies count-checked sources and type settings with independent nested values", () => {
  const noNote = field("verified", "yes_no", { required: true, requireNoteOnNo: true, helpText: "Explain exceptions" });
  const images = field("images", "image_selection", { images: [{ label: "One", url: "https://example.com/one" }] });
  const choices = field("choices", "dropdown", { options: ["A", "B"] });
  const count = field("count", "formula", { calculation: { operation: "count_checked", fieldIds: ["verified", "external"] } });
  let index = 0;
  const next = duplicateSection([section("original", noNote, images, choices, count), section("other", field("external", "checkbox"))],
    "original", (prefix) => `${prefix}-${++index}`);
  const [clonedNote, clonedImages, clonedChoices, clonedCount] = next[1].fields;
  expect(clonedNote).toEqual({ ...noNote, id: clonedNote.id });
  expect(clonedImages.images).toEqual(images.images);
  expect(clonedImages.images?.[0]).not.toBe(images.images?.[0]);
  expect(clonedChoices.options).toEqual(choices.options);
  expect(clonedChoices.options).not.toBe(choices.options);
  expect(clonedCount.calculation).toEqual({ operation: "count_checked", fieldIds: [clonedNote.id, "external"] });
});

test("single-field duplicate is adjacent, keeps its existing inputs, and never reuses IDs", () => {
  const before = [section("totals", field("price"), sum("total", "price"), sum("grand", "total"), field("total-1"))];
  const next = duplicateField(before, "totals", "total", () => "total");
  expect(next[0].fields.map((item) => item.id)).toEqual(["price", "total", "total-2", "grand", "total-1"]);
  const [original, clone, grand] = next[0].fields.slice(1, 4);
  expect(clone.calculation?.fieldIds).toEqual(["price"]);
  expect(clone.calculation?.fieldIds).not.toBe(original.calculation?.fieldIds);
  expect(grand.calculation?.fieldIds).toEqual(["total"]);
});

test("clones do not claim IDs from unresolved legacy references", () => {
  const before = [section("first", field("price"), sum("total", "missing"))];
  const next = duplicateSection(before, "first", () => "missing");
  const clone = next[1];
  expect([clone.id, ...clone.fields.map((item) => item.id)]).toEqual(["missing-1", "missing-2", "missing-3"]);
  expect(clone.fields[1].calculation?.fieldIds).toEqual(["missing"]);
});

test("reorder preserves identities, and duplication honors form limits", () => {
  const full = [section("full", ...Array.from({ length: MAX_FORM_FIELDS }, (_, index) => field(`field-${index}`))), section("empty")];
  expect(moveItem(full, 0, -1)).toBe(full);
  expect(moveItem(full, full.length, -1)).toBe(full);
  expect(moveItem(full, 1, -1)[0]).toBe(full[1]);
  expect(duplicateField(full, "full", "field-0", () => "duplicate")).toBe(full);
  expect(duplicateSection(full, "full", () => "duplicate")).toBe(full);
  expect(duplicateSection(full, "empty", () => "duplicate")[2].id).toBe("duplicate");
  const fullSections = Array.from({ length: MAX_FORM_SECTIONS }, (_, index) => section(`section-${index}`));
  expect(duplicateSection(fullSections, "section-0", () => "duplicate")).toBe(fullSections);
});
