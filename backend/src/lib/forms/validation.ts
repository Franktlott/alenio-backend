import { z } from "zod";
import { formStableIdSchema, isStorableFormText } from "./contracts";
import type {
  FormAnswer, FormAnswers, FormAssetRef, FormDefinition, FormField, FormFieldType,
} from "./contracts";

export class FormsError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 502 | 503,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const invalid = (message: string): never => {
  throw new FormsError(400, "VALIDATION_ERROR", message);
};
const numericTypes = new Set<FormFieldType>(["number", "amount", "rating", "slider"]);
const booleanTypes = new Set<FormFieldType>(["checkbox", "yes_no", "completion"]);
const email = z.email();
const date = z.iso.date();
const location = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
const point = z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
const signature = z.array(z.array(point).min(1).max(5_000)).min(1).max(100)
  .refine((strokes) => strokes.reduce((count, stroke) => count + stroke.length, 0) <= 10_000);
const assetRef = z.strictObject({
  assetId: formStableIdSchema,
  name: z.string().trim().min(1).max(255).refine(isStorableFormText),
});

function range(field: FormField) {
  const min = field.min ?? (field.type === "rating" ? 1 : field.type === "slider" ? 0 : undefined);
  const max = field.max ?? (field.type === "rating" ? 5 : field.type === "slider" ? 100 : undefined);
  return { min, max, step: field.step ?? (field.type === "slider" ? 1 : undefined) };
}

function validateFormulaGraph(fields: FormField[]) {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const visiting = new Set<string>();
  const ready = new Set<string>();
  function visit(field: FormField) {
    if (ready.has(field.id)) return;
    if (visiting.has(field.id)) invalid(`"${field.label}" has a circular calculation`);
    visiting.add(field.id);
    const calculation = field.calculation;
    if (!calculation?.fieldIds.length) return invalid(`"${field.label}" needs calculation inputs`);
    if (new Set(calculation.fieldIds).size !== calculation.fieldIds.length) {
      invalid(`"${field.label}" has duplicate calculation inputs`);
    }
    for (const id of calculation.fieldIds) {
      const input = byId.get(id);
      if (!input) return invalid(`"${field.label}" references a missing calculation field`);
      if (calculation.operation === "sum") {
        if (input.type === "formula") visit(input);
        else if (!numericTypes.has(input.type)) invalid(`"${field.label}" can only sum numeric fields`);
      } else if (!booleanTypes.has(input.type)) {
        invalid(`"${field.label}" can only count checkbox or yes/no fields`);
      }
    }
    visiting.delete(field.id);
    ready.add(field.id);
  }
  fields.filter((field) => field.type === "formula").forEach(visit);
}

function validateOptions(field: FormField, labels: string[]) {
  const normalized = labels.map((label) => label.trim());
  if (!normalized.length || normalized.some((label) => !label) ||
      new Set(normalized).size !== normalized.length) {
    invalid(`"${field.label}" needs non-empty, unique options`);
  }
}

export function validatePublishable(definition: FormDefinition) {
  if (!definition.title.trim()) invalid("Enter a form title before publishing");
  const fields = definition.sections.flatMap((section) => section.fields);
  if (!fields.some((field) => field.type !== "description" && field.type !== "formula")) {
    invalid("Add at least one answerable field before publishing");
  }
  for (const field of fields) {
    if (!field.label.trim()) invalid("Every field needs a label before publishing");
    if (field.type === "dropdown") validateOptions(field, field.options ?? []);
    if (field.type === "image_selection") {
      validateOptions(field, field.images?.map(({ label }) => label) ?? []);
      for (const image of field.images ?? []) {
        const url = URL.parse(image.url);
        if (!url || url.protocol !== "https:" || url.username || url.password) {
          invalid(`"${field.label}" needs valid HTTPS image URLs`);
        }
      }
    }
    if (numericTypes.has(field.type)) {
      const { min, max, step } = range(field);
      if ((min !== undefined && max !== undefined && min > max)
        || (field.type === "slider" && min === max)
        || (step !== undefined && (step < 0 || (step === 0 && field.type !== "slider")))
        || (field.type === "rating" && (
          !Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min! < 1 ||
          (step !== undefined && !Number.isSafeInteger(step))
        ))) invalid(`"${field.label}" has an invalid range or step`);
    }
    if (field.type === "amount" && field.currency && !/^[A-Z]{3}$/i.test(field.currency)) {
      invalid(`"${field.label}" needs a three-letter currency code`);
    }
    if (field.requireNoteOnNo && field.type !== "yes_no") {
      invalid(`"${field.label}" must be a yes/no field to require a note for No`);
    }
    if (field.type !== "completion" && field.followUpTask) {
      invalid(`"${field.label}" must be a completion item to create follow-up tasks`);
    }
    if (field.type !== "completion" && (field.evidence || field.evidenceWhen || field.requireEvidence)) {
      invalid(`"${field.label}" must be a completion item to collect evidence`);
    }
    if (field.type === "completion") {
      if (field.requireEvidence && (!field.evidence || field.evidence === "none")) {
        invalid(`"${field.label}" needs a note or photo before evidence can be required`);
      }
      if ((field.images?.length ?? 0) > 10) invalid(`"${field.label}" can have at most 10 reference images`);
      for (const image of field.images ?? []) {
        const url = URL.parse(image.url);
        if (!url || url.protocol !== "https:" || url.username || url.password) {
          invalid(`"${field.label}" needs valid HTTPS reference image URLs`);
        }
      }
    }
  }
  validateFormulaGraph(fields);
}

export function isAttachmentField(type: FormFieldType): type is "file" | "image" | "video" | "audio" {
  return type === "file" || type === "image" || type === "video" || type === "audio";
}

function validateAnswer(field: FormField, value: unknown): FormAnswer {
  const fail = () => invalid(`Invalid answer for "${field.label}"`);
  switch (field.type) {
    case "short_text":
    case "long_text":
    case "scanner":
    case "email":
    case "phone":
    case "date":
    case "dropdown":
    case "image_selection": {
      if (typeof value !== "string" || !isStorableFormText(value) ||
          value.length > (field.type === "long_text" ? 10_000 : 1_000)) return fail();
      if (field.type === "email" && !email.safeParse(value).success) return fail();
      if (field.type === "phone" && (!/^\+?[\d().\s-]+(?:\s*(?:x|ext\.?)\s*\d+)?$/i.test(value) ||
          value.replace(/\D/g, "").length < 3 || value.length > 80)) return fail();
      if (field.type === "date" && !date.safeParse(value).success) return fail();
      if (field.type === "dropdown" && !field.options?.includes(value)) return fail();
      if (field.type === "image_selection" && !field.images?.some(({ label }) => label === value)) return fail();
      return value;
    }
    case "checkbox":
    case "yes_no":
    case "completion":
      return typeof value === "boolean" ? value : fail();
    case "number":
    case "amount":
    case "rating":
    case "slider": {
      if (typeof value !== "number" || !Number.isFinite(value)) return fail();
      if (field.type === "rating" && !Number.isInteger(value)) return fail();
      const { min, max, step } = range(field);
      if ((min !== undefined && value < min) || (max !== undefined && value > max)) return fail();
      if (step !== undefined && step > 0) {
        const multiple = (value - (min ?? 0)) / step;
        if (!Number.isFinite(multiple) || Math.abs(multiple - Math.round(multiple)) > 1e-8) return fail();
      }
      return value;
    }
    case "location": {
      const parsed = location.safeParse(value);
      return parsed.success ? parsed.data : fail();
    }
    case "signature": {
      const parsed = signature.safeParse(value);
      return parsed.success ? parsed.data : fail();
    }
    case "file":
    case "image":
    case "video":
    case "audio": {
      const parsed = assetRef.safeParse(value);
      return parsed.success ? parsed.data : fail();
    }
    default:
      return fail();
  }
}

/**
 * `partial` is for autosaved progress: values are still type-checked, but
 * required fields and required evidence are only enforced on final submit.
 */
export function validateAnswers(definition: FormDefinition, input: Record<string, unknown>, options: { partial?: boolean } = {}) {
  const partial = options.partial === true;
  const fields = definition.sections.flatMap((section) => section.fields);
  const byId = new Map(fields.map((field) => [field.id, field]));
  const answers: FormAnswers = Object.create(null);
  const attachments: { fieldId: string; type: "file" | "image" | "video" | "audio"; ref: FormAssetRef }[] = [];
  for (const key of Object.keys(input)) {
    if (byId.has(key)) continue;
    if (key.endsWith(":note")) {
      const owner = byId.get(key.slice(0, -5));
      if (owner?.type === "yes_no" || (owner?.type === "completion" && owner.evidence === "note")) continue;
    }
    if (key.endsWith(":photo")) {
      const owner = byId.get(key.slice(0, -6));
      if (owner?.type === "completion" && owner.evidence === "photo") continue;
    }
    invalid(`Unknown answer field "${key.slice(0, 128)}"`);
  }
  for (const field of fields) {
    if (field.type === "formula") continue; // Never use a client-supplied calculation.
    const value = Object.hasOwn(input, field.id) ? input[field.id] : undefined;
    if (field.type === "description") {
      if (value !== undefined) invalid(`"${field.label}" does not accept answers`);
      continue;
    }
    if (value === undefined || (typeof value === "string" && !value.trim())) {
      if (field.required && !partial) invalid(`"${field.label}" is required`);
    } else {
      const answer = validateAnswer(field, value);
      answers[field.id] = answer;
      if (isAttachmentField(field.type)) {
        attachments.push({ fieldId: field.id, type: field.type, ref: answer as FormAssetRef });
      }
    }
    if (field.type === "completion") {
      const done = answers[field.id] === true;
      // A required completion item is only satisfied once it is checked.
      if (field.required && !done && !partial) invalid(`"${field.label}" must be completed`);
      const wanted = field.evidence && field.evidence !== "none" &&
        ((field.evidenceWhen ?? "checked") === "checked" ? done : !done);
      const key = `${field.id}:${field.evidence === "photo" ? "photo" : "note"}`;
      const extra = Object.hasOwn(input, key) ? input[key] : undefined;
      if (wanted && extra !== undefined && !(typeof extra === "string" && !extra.trim())) {
        if (field.evidence === "photo") {
          const parsed = assetRef.safeParse(extra);
          if (!parsed.success) invalid(`Invalid photo for "${field.label}"`);
          answers[key] = parsed.data!;
          attachments.push({ fieldId: key, type: "image", ref: parsed.data! });
        } else {
          if (typeof extra !== "string" || extra.length > 10_000 || !isStorableFormText(extra)) {
            invalid(`Invalid note for "${field.label}"`);
          }
          answers[key] = (extra as string).trim();
        }
      } else if (wanted && field.requireEvidence && !partial) {
        invalid(`${field.evidence === "photo" ? "A photo" : "A note"} is required for "${field.label}"`);
      }
    }
    if (field.type === "yes_no") {
      const key = `${field.id}:note`;
      const note = Object.hasOwn(input, key) ? input[key] : undefined;
      if (note !== undefined) {
        if (typeof note !== "string" || note.length > 10_000 || !isStorableFormText(note)) {
          return invalid(`Invalid note for "${field.label}"`);
        }
        if (note.trim()) answers[key] = note.trim();
      }
      if (field.requireNoteOnNo && answers[field.id] === false && !Object.hasOwn(answers, key)) {
        invalid(`A note is required when answering No to "${field.label}"`);
      }
    }
  }
  function evaluate(field: FormField): number {
    const calculated = answers[field.id];
    if (typeof calculated === "number") return calculated;
    const config = field.calculation!;
    const result = config.fieldIds.reduce((total, id) => {
      const dependency = byId.get(id)!;
      const value = dependency.type === "formula" ? evaluate(dependency) : answers[id];
      return total + (config.operation === "sum" ? (typeof value === "number" ? value : 0) : (value === true ? 1 : 0));
    }, 0);
    if (!Number.isFinite(result)) invalid(`"${field.label}" calculated a number outside the supported range`);
    answers[field.id] = result;
    return result;
  }
  fields.filter((field) => field.type === "formula").forEach(evaluate);
  return { answers, attachments };
}

export const MAX_FORM_ASSET_BYTES = 10 * 1024 * 1024;
const MAX_BASE64_LENGTH = Math.ceil(MAX_FORM_ASSET_BYTES / 3) * 4;
export const MAX_FORM_ASSET_BODY = MAX_BASE64_LENGTH + 4096;
const uploadSchema = z.object({
  name: z.string().trim().min(1).max(255).regex(/^[^/\\\x00-\x1f\x7f]+$/).refine(isStorableFormText),
  mimeType: z.string().trim().toLowerCase().max(127).regex(/^[a-z0-9][a-z0-9.+_-]*\/[a-z0-9][a-z0-9.+_-]*$/),
  base64: z.string().min(4),
});

export function parseAssetUpload(input: unknown) {
  const result = uploadSchema.safeParse(input);
  if (!result.success) return invalid("Invalid attachment name, MIME type, or data");
  const { name, mimeType, base64 } = result.data;
  if (base64.length > MAX_BASE64_LENGTH) {
    throw new FormsError(413, "PAYLOAD_TOO_LARGE", "Attachments are limited to 10 MB");
  }
  if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    return invalid("Attachment data must be base64");
  }
  const bytes = Buffer.from(base64, "base64");
  if (bytes.byteLength > MAX_FORM_ASSET_BYTES) {
    throw new FormsError(413, "PAYLOAD_TOO_LARGE", "Attachments are limited to 10 MB");
  }
  if (!bytes.byteLength || bytes.toString("base64") !== base64) return invalid("Attachment data must be valid base64");
  // Generic file fields can keep these bytes, but don't give clients a MIME
  // that could create an active document when copied into a browser Blob.
  const activeWebMime = /(?:\/|\+)(?:html|xhtml|xml|javascript|ecmascript)(?:\+xml)?$/;
  return { name, mimeType: activeWebMime.test(mimeType) ? "application/octet-stream" : mimeType, bytes };
}

const mediaMimes = {
  image: new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif", "image/bmp", "image/tiff"]),
  video: new Set(["video/mp4", "video/quicktime", "video/webm", "video/mpeg", "video/3gpp", "video/3gpp2", "video/x-m4v"]),
  audio: new Set(["audio/mpeg", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav",
    "audio/webm", "audio/ogg", "audio/flac", "audio/amr", "audio/3gpp", "audio/3gpp2", "audio/caf", "audio/x-caf"]),
};

export function attachmentMimeMatches(type: "file" | "image" | "video" | "audio", mimeType: string): boolean {
  return type === "file" || mediaMimes[type].has(mimeType);
}
