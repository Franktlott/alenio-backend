// @ts-expect-error Bun supplies this module at test runtime, outside Expo's types.
import { expect, test } from "bun:test";
import {
  answerNumber, applyAnswer, calculateFormValue, calculateFormValues, completionProgress, hasCompletionFields, normalizeDefinition, showsProgress, evidenceApplies, evidenceKey,
  formatFormAnswer, missingRequired, noteKey, ratingChoices,
} from "./form-answers";
import { pickProgress, progressKey, readLocalProgress } from "./form-progress";
import type { FormDefinition, FormField } from "./forms";

const calculation = (operation: "sum" | "count_checked"): FormField => ({
  id: "result", type: "formula", label: "Result", helpText: "", required: false,
  calculation: { operation, fieldIds: ["first", "second", "third"] },
});

test("guided calculations ignore unanswered and irrelevant values", () => {
  expect(calculateFormValue(calculation("sum"), { first: 4.5, second: true, third: -2, result: 999 })).toBe(2.5);
  expect(calculateFormValue(calculation("count_checked"), { first: true, second: false, third: "true" })).toBe(1);
  expect(calculateFormValue(calculation("sum"), {})).toBe(0);
});

test("number entry does not turn a blank or partial value into zero", () => {
  expect(answerNumber("")).toBeUndefined();
  expect(answerNumber(" ")).toBeUndefined();
  expect(answerNumber("-")).toBeUndefined();
  expect(answerNumber("0")).toBe(0);
  expect(answerNumber("-.25")).toBe(-0.25);
  expect(answerNumber("1e22")).toBeUndefined();
});

test("rating choices respect the starting value and step, with numeric entry for large scales", () => {
  expect(ratingChoices(1, 5, 1)).toEqual([1, 2, 3, 4, 5]);
  expect(ratingChoices(2, 9, 3)).toEqual([2, 5, 8]);
  expect(ratingChoices(2, 100, 2)).toBeNull();
  expect(ratingChoices(1, 5, 0)).toBeNull();
});

test("preview resolves dependent totals without relying on question order", () => {
  const subtotal = calculation("sum");
  const total: FormField = {
    ...subtotal,
    id: "total",
    calculation: { operation: "sum", fieldIds: [subtotal.id, "extra"] },
  };
  const definition = { title: "Totals", description: "", sections: [{ id: "group", title: "", fields: [total, subtotal] }] };
  expect(calculateFormValues(definition, { first: 3, second: 2, extra: 10 })).toMatchObject({ result: 5, total: 15 });
  subtotal.calculation = { operation: "sum", fieldIds: ["total"] };
  expect(calculateFormValues(definition, {})).toMatchObject({ result: 0, total: 0 });
});

test("response review keeps false answers, filenames, and location readable", () => {
  expect(noteKey("field-123")).toBe("field-123:note");
  expect(formatFormAnswer(false)).toBe("No");
  expect(formatFormAnswer(0)).toBe("0");
  expect(formatFormAnswer({ assetId: "asset", name: "inspection.pdf" })).toBe("inspection.pdf");
  expect(formatFormAnswer({ latitude: 12, longitude: -45 })).toBe("12.00000, -45.00000");
});

const item = (id: string, extra: Partial<FormField> = {}): FormField => ({
  id, type: "completion", label: id, helpText: "", required: true, ...extra,
});
const checklist = (...fields: FormField[]): FormDefinition => ({
  title: "Opening", description: "", sections: [{ id: "s", title: "", fields }],
});

test("completion progress counts required items that are really done", () => {
  const definition = checklist(item("a"), item("b"), item("c", { required: false }), item("d"));
  expect(completionProgress(definition, {})).toEqual({ done: 0, total: 3, percent: 0, required: true, noun: "items" });
  expect(completionProgress(definition, { a: true, c: true, d: false })).toMatchObject({ done: 1, total: 3, percent: 33 });
  expect(completionProgress(checklist(item("a"), item("b"), item("c"), item("d"), item("e"), item("f")), { a: true, b: true, c: true, d: true }))
    .toMatchObject({ done: 4, total: 6, percent: 67, noun: "items" });
  expect(completionProgress(checklist(), {})).toMatchObject({ total: 0, percent: 0 });
});

test("progress mixes completion items with answered required fields and ignores other fields", () => {
  const text = (id: string, required: boolean): FormField => ({ id, type: "short_text", label: id, helpText: "", required });
  const definition = checklist(item("a"), text("t", true), text("opt", false), { id: "d", type: "description", label: "d", helpText: "", required: false });
  expect(completionProgress(definition, { a: true, opt: "x" })).toMatchObject({ done: 1, total: 2, percent: 50, required: true, noun: "fields" });
  expect(completionProgress(definition, { a: true, t: "  " })).toMatchObject({ done: 1, total: 2 });
  expect(completionProgress(definition, { a: true, t: "done" })).toMatchObject({ done: 2, percent: 100 });
  // Nothing required: every completion item counts, other fields never do.
  expect(completionProgress(checklist(item("a", { required: false }), item("b", { required: false }), text("opt", false)), { a: true }))
    .toEqual({ done: 1, total: 2, percent: 50, required: false, noun: "items" });
});

test("progress shows by setting, and earlier checklists keep it", () => {
  const withItems = checklist(item("a"));
  expect(hasCompletionFields(withItems)).toBe(true);
  expect(hasCompletionFields(checklist({ id: "t", type: "short_text", label: "t", helpText: "", required: true }))).toBe(false);
  expect(showsProgress(withItems)).toBe(false);
  expect(showsProgress({ ...withItems, showProgress: true })).toBe(true);
  expect(showsProgress({ ...withItems, kind: "checklist" })).toBe(true);
  expect(showsProgress({ ...withItems, kind: "checklist", showProgress: false })).toBe(false);
  expect(showsProgress({ ...checklist(), showProgress: true })).toBe(false);
  expect(normalizeDefinition({ ...withItems, kind: "checklist" })).toEqual({ ...withItems, showProgress: true });
  expect(normalizeDefinition({ ...withItems, kind: "form" })).toEqual(withItems);
});

test("the taking screen can count optional answers when no fields are required", () => {
  const definition = checklist(
    { id: "yes", type: "yes_no", label: "Yes or no", helpText: "", required: false },
    { id: "note", type: "short_text", label: "Note", helpText: "", required: false },
  );
  expect(completionProgress(definition, { yes: false, note: " " })).toMatchObject({ done: 0, total: 0 });
  expect(completionProgress(definition, { yes: false, note: " " }, true)).toMatchObject({ done: 1, total: 2 });
  expect(missingRequired(definition, {})).toBeUndefined();
});

test("a checklist can only be completed once required items and required evidence are done", () => {
  const definition = checklist(item("a"), item("b", { required: false }),
    item("c", { evidence: "note", requireEvidence: true }));
  expect(missingRequired(definition, {})).toBe("Complete “a”");
  expect(missingRequired(definition, { a: true, c: true })).toBe("Add a note for “c”");
  expect(missingRequired(definition, { a: true, c: true, "c:note": "done" })).toBeUndefined();
  expect(missingRequired(definition, { a: true })).toBe("Complete “c”");
});

test("evidence is asked for on the configured side of the item", () => {
  const onChecked = item("a", { evidence: "photo" });
  const onUnchecked = item("b", { evidence: "note", evidenceWhen: "unchecked" });
  expect(evidenceKey(onChecked)).toBe("a:photo");
  expect(evidenceKey(onUnchecked)).toBe("b:note");
  expect(evidenceApplies(onChecked, { a: true })).toBe(true);
  expect(evidenceApplies(onChecked, {})).toBe(false);
  expect(evidenceApplies(onUnchecked, { b: true })).toBe(false);
  expect(evidenceApplies(onUnchecked, {})).toBe(true);
  expect(evidenceApplies(item("c"), { c: true })).toBe(false);
});

test("toggling a completion item keeps its evidence while Yes/No notes still clear", () => {
  const definition = checklist(item("a", { evidence: "note" }), { id: "q", type: "yes_no", label: "q", helpText: "", required: false });
  expect(applyAnswer(definition, { a: true, "a:note": "ok" }, "a", undefined)).toEqual({ "a:note": "ok" });
  expect(applyAnswer(definition, { q: false, "q:note": "why" }, "q", true)).toEqual({ q: true });
  expect(applyAnswer(definition, { q: false, "q:note": "why" }, "q", false)).toEqual({ q: false, "q:note": "why" });
});

test("saved progress resumes from the newest copy for the current version only", () => {
  const local = { versionId: "v2", answers: { a: true }, updatedAt: "2026-12-13T10:00:00.000Z" };
  const server = { versionId: "v2", answers: { a: true, b: true }, updatedAt: "2026-12-13T10:05:00.000Z" };
  expect(pickProgress(local, server, "v2")?.answers).toEqual({ a: true, b: true });
  expect(pickProgress({ ...local, updatedAt: "2026-12-13T10:09:00.000Z" }, server, "v2")?.answers).toEqual({ a: true });
  expect(pickProgress(local, { ...server, versionId: "v1" }, "v2")?.answers).toEqual({ a: true });
  expect(pickProgress(local, null, "v3")).toBeNull();
  expect(pickProgress(null, { ...server, answers: {} }, "v2")).toBeNull();
  expect(readLocalProgress("not json")).toBeNull();
  expect(readLocalProgress(JSON.stringify(local))).toEqual(local);
  expect(progressKey("u 1", "t", "f")).toBe("forms-progress:v1:u%201:t:f:");
});
