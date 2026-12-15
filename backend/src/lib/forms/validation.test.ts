import { describe, expect, test } from "bun:test";
import { formDefinitionSchema, type FormDefinition, type FormField, type FormFieldType } from "./contracts";
import {
  attachmentMimeMatches, MAX_FORM_ASSET_BYTES, parseAssetUpload, validateAnswers, validatePublishable,
} from "./validation";

const field = (type: FormFieldType, props: Partial<FormField> = {}): FormField => ({
  id: type, type, label: type, helpText: "", required: false, ...props,
});
const form = (...fields: FormField[]): FormDefinition => ({
  title: "Test Form", description: "", sections: [{ id: "group", title: "", fields }],
});

describe("Forms validation", () => {
  test("allows incomplete drafts but not for publishing, and reserves unique stable IDs", () => {
    const incomplete = form(field("dropdown", { label: "", options: [""] }));
    expect(formDefinitionSchema.safeParse(incomplete).success).toBe(true);
    expect(() => validatePublishable(incomplete)).toThrow("needs a label");
    expect(formDefinitionSchema.safeParse(form(field("number", { id: "group" }))).success).toBe(false);
    expect(formDefinitionSchema.safeParse(form(field("number", { id: "note:note" }))).success).toBe(false);
    expect(formDefinitionSchema.safeParse(form(field("number"), field("number"))).success).toBe(false);
    expect(formDefinitionSchema.safeParse({ ...incomplete, title: "\u0000" }).success).toBe(false);
    expect(formDefinitionSchema.safeParse({ ...incomplete, title: "\uD800" }).success).toBe(false);
    expect(formDefinitionSchema.safeParse({ ...incomplete, title: "Café 📝" }).success).toBe(true);
    expect(() => validatePublishable(form(field("dropdown", { options: ["One", " One "] })))).toThrow("unique options");
    expect(() => validatePublishable(form(field("image_selection", { images: [{ label: "Picture", url: "not a URL" }] })))).toThrow("image URLs");
    expect(() => validatePublishable(form(field("slider", { min: 5, max: 1 })))).toThrow("invalid range");
  });

  test("uses typed labels, notes, and false/zero as valid required answers", () => {
    const definition = form(
      field("number", { required: true }), field("yes_no", { required: true, requireNoteOnNo: true }),
      field("checkbox", { required: true }), field("short_text", { required: true }),
      field("dropdown", { options: ["First"] }), field("image_selection", {
        images: [{ label: "Beach", url: "https://example.com/beach.png" }],
      }),
    );
    const answers = { number: 0, yes_no: false, checkbox: false, short_text: "Text", dropdown: "First", image_selection: "Beach" };
    expect(() => validateAnswers(definition, answers)).toThrow("A note is required");
    expect(() => validateAnswers(definition, { ...answers, "yes_no:note": " \n " })).toThrow("A note is required");
    expect(() => validateAnswers(definition, { ...answers, yes_no: true, number: "0" })).toThrow("Invalid answer");
    expect(() => validateAnswers(definition, { ...answers, yes_no: true, short_text: " " })).toThrow("is required");
    expect(() => validateAnswers(definition, { ...answers, yes_no: true, dropdown: "Other" })).toThrow("Invalid answer");
    expect(() => validateAnswers(definition, { ...answers, yes_no: true, image_selection: "https://example.com/beach.png" })).toThrow("Invalid answer");
    expect(() => validateAnswers(definition, { ...answers, "nonexistent:note": "Other" })).toThrow("Unknown answer field");
    expect(validateAnswers(definition, { ...answers, "yes_no:note": "  Reason\n" }).answers)
      .toEqual({ ...answers, "yes_no:note": "Reason" });
  });

  test("publishes only HTTPS image choices and validates stepped ratings from their minimum", () => {
    const image = field("image_selection", { images: [{ label: "Picture", url: "http://example.com/photo.png" }] });
    const rating = field("rating", { min: 2, max: 9, step: 3 });
    expect(() => validatePublishable(form(image, rating))).toThrow("HTTPS image URLs");
    image.images![0]!.url = "https://example.com/photo.png";
    expect(() => validatePublishable(form(image, rating))).not.toThrow();
    expect(validateAnswers(form(rating), { rating: 8 }).answers).toEqual({ rating: 8 });
    expect(() => validateAnswers(form(rating), { rating: 9 })).toThrow('Invalid answer for "rating"');
  });

  test("validates dates, contact data, numeric ranges, geo coordinates and normalized strokes", () => {
    const definition = form(
      field("date"), field("email"), field("phone"), field("location"), field("signature"),
      field("slider", { min: 1, max: 5, step: 0.5 }), field("rating"), field("amount", { currency: "USD" }),
      field("scanner"), field("long_text"),
    );
    const valid = {
      date: "2024-02-29", email: "jane@example.com", phone: "+1 (555) 121-9999",
      location: { latitude: 90, longitude: -180 }, signature: [[{ x: 0, y: 0 }, { x: 1, y: 1 }]],
      slider: 2.5, rating: 4, amount: 0.25, scanner: "000123", long_text: "Paragraph",
    };
    expect(validateAnswers(definition, valid).answers).toEqual(valid);
    for (const [key, value] of Object.entries({
      date: "2025-02-29", email: "invalid", phone: "911a", location: { latitude: 91, longitude: 0 },
      signature: [[{ x: 1.1, y: 0 }]], slider: 2.3, rating: 6, amount: "0.25",
    })) {
      expect(() => validateAnswers(definition, { ...valid, [key]: value })).toThrow(`Invalid answer for "${key}"`);
    }
  });

  test("validates formula dependencies and recomputes nested sums and checked counts", () => {
    const definition = form(
      field("number"), field("amount"), field("checkbox"), field("yes_no"),
      field("formula", { id: "grand-total", calculation: { operation: "sum", fieldIds: ["total", "count"] } }),
      field("formula", { id: "total", calculation: { operation: "sum", fieldIds: ["number", "amount"] } }),
      field("formula", { id: "count", calculation: { operation: "count_checked", fieldIds: ["checkbox", "yes_no"] } }),
    );
    validatePublishable(definition);
    expect(validateAnswers(definition, { number: 10, checkbox: true, yes_no: false, total: "forged", count: {} }).answers)
      .toEqual({ number: 10, checkbox: true, yes_no: false, total: 10, count: 1, "grand-total": 11 });
    definition.sections[0]!.fields[4]!.calculation!.fieldIds = ["grand-total"];
    expect(() => validatePublishable(definition)).toThrow("circular");
    definition.sections[0]!.fields[4]!.calculation!.fieldIds = ["unresolved-id"];
    expect(() => validatePublishable(definition)).toThrow("missing calculation field");
    definition.sections[0]!.fields[4]!.calculation!.fieldIds = ["checkbox"];
    expect(() => validatePublishable(definition)).toThrow("only sum numeric fields");
  });

  test("bounds upload bytes and restricts MIME by field", () => {
    const image = parseAssetUpload({ name: "Photo.jpg", mimeType: " IMAGE/JPEG ", base64: "aGk=" });
    expect(image.bytes.toString()).toBe("hi");
    expect(attachmentMimeMatches("image", image.mimeType)).toBe(true);
    expect(attachmentMimeMatches("video", image.mimeType)).toBe(false);
    expect(attachmentMimeMatches("file", "application/pdf")).toBe(true);
    expect(attachmentMimeMatches("audio", "audio/mp4")).toBe(true);
    expect(parseAssetUpload({ name: "document.html", mimeType: "text/html", base64: "aGk=" }).mimeType)
      .toBe("application/octet-stream");
    expect(() => parseAssetUpload({ name: "../private", mimeType: "image/jpeg", base64: "aGk=" })).toThrow("Invalid attachment");
    expect(() => parseAssetUpload({ name: "Photo.jpg", mimeType: "image/jpeg", base64: "aGl=" })).toThrow("valid base64");
    const base64 = Buffer.alloc(MAX_FORM_ASSET_BYTES).toString("base64");
    expect(parseAssetUpload({ name: "exact", mimeType: "video/mp4", base64 }).bytes.length).toBe(MAX_FORM_ASSET_BYTES);
    const tooBig = Buffer.alloc(MAX_FORM_ASSET_BYTES + 1).toString("base64");
    expect(() => parseAssetUpload({ name: "too-big", mimeType: "video/mp4", base64: tooBig })).toThrow("limited to 10 MB");
  });

  test("completion fields: any form may mix them, they gate submit, collect evidence and allow partial progress", () => {
    expect(formDefinitionSchema.parse(form(field("short_text"))).kind).toBeUndefined();
    const checklist = (...fields: FormField[]): FormDefinition => form(...fields);
    // A legacy definition still parses, and a form without completion fields publishes fine.
    expect(formDefinitionSchema.parse({ ...form(field("short_text")), kind: "checklist", showProgress: true }).showProgress).toBe(true);
    expect(() => validatePublishable(checklist(field("short_text")))).not.toThrow();
    const clean = field("completion", { id: "clean", label: "Clean counters", required: true });
    const cups = field("completion", { id: "cups", label: "Restock cups" });
    const def = checklist(clean, cups);
    expect(() => validatePublishable(def)).not.toThrow();
    expect(() => validateAnswers(def, {})).toThrow("is required");
    expect(() => validateAnswers(def, { clean: false })).toThrow("must be completed");
    expect(validateAnswers(def, { clean: true }).answers).toEqual({ clean: true });
    expect(validateAnswers(def, { clean: true, cups: false }).answers).toEqual({ clean: true, cups: false });
    expect(() => validateAnswers(def, { clean: "yes" })).toThrow("Invalid answer");
    // Autosaved progress only type-checks answers; required items can wait for submit.
    expect(validateAnswers(def, { cups: true }, { partial: true }).answers).toEqual({ cups: true });
    expect(() => validateAnswers(def, { cups: "x" }, { partial: true })).toThrow("Invalid answer");
    expect(() => validateAnswers(def, { missing: true }, { partial: true })).toThrow("Unknown answer");

    const proof = field("completion", { id: "proof", label: "Fridge", evidence: "photo", requireEvidence: true });
    const withProof = checklist(proof, field("completion", { id: "why", label: "Mop", evidence: "note", evidenceWhen: "unchecked", requireEvidence: true }));
    expect(() => validatePublishable(withProof)).not.toThrow();
    expect(() => validateAnswers(withProof, { proof: true, why: true })).toThrow("photo is required");
    expect(() => validateAnswers(withProof, { proof: true, why: false })).toThrow("photo is required");
  });
});
