export type TaskAttachmentType = "image" | "pdf";

export type TaskAttachment = {
  url: string;
  type: TaskAttachmentType;
  name?: string;
  mimeType?: string;
  sizeBytes?: number;
};

export const TASK_ATTACHMENT_INVALID = "TASK_ATTACHMENT_INVALID";
export const MAX_TASK_IMAGES = 3;

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeType(
  rawType: unknown,
  mimeType?: string,
): TaskAttachmentType | null {
  if (rawType === "image" || rawType === "pdf") return rawType;
  if (typeof mimeType === "string") {
    if (mimeType === "application/pdf") return "pdf";
    if (mimeType.startsWith("image/")) return "image";
  }
  return null;
}

export function parseTaskAttachments(value: unknown): TaskAttachment[] {
  if (!Array.isArray(value)) return [];
  const out: TaskAttachment[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const url = typeof row.url === "string" ? row.url.trim() : "";
    if (!url || !isHttpUrl(url)) continue;
    const mimeType =
      typeof row.mimeType === "string" ? row.mimeType.trim() : undefined;
    const type = normalizeType(row.type, mimeType);
    if (!type) continue;
    const name =
      typeof row.name === "string" && row.name.trim().length > 0
        ? row.name.trim()
        : undefined;
    const sizeRaw = row.sizeBytes;
    const sizeBytes =
      typeof sizeRaw === "number" && Number.isFinite(sizeRaw) && sizeRaw >= 0
        ? sizeRaw
        : undefined;
    out.push({
      url,
      type,
      ...(name ? { name } : {}),
      ...(mimeType ? { mimeType } : {}),
      ...(sizeBytes != null ? { sizeBytes } : {}),
    });
  }
  return out;
}

/**
 * Accepts either `attachments` or a legacy single `attachmentUrl`.
 * Rules: up to 3 images, or exactly one PDF — never mixed.
 */
export function resolveTaskAttachments(input: {
  attachments?: unknown;
  attachmentUrl?: unknown;
}):
  | { ok: true; attachments: TaskAttachment[]; attachmentUrl: string | null }
  | { ok: false; message: string } {
  const fromList = parseTaskAttachments(input.attachments);
  const legacyUrl =
    typeof input.attachmentUrl === "string" ? input.attachmentUrl.trim() : "";

  let attachments = fromList;
  if (attachments.length === 0 && legacyUrl && isHttpUrl(legacyUrl)) {
    attachments = [{ url: legacyUrl, type: "image" }];
  }

  if (attachments.length === 0) {
    return { ok: true, attachments: [], attachmentUrl: null };
  }

  const hasPdf = attachments.some((item) => item.type === "pdf");
  const hasImage = attachments.some((item) => item.type === "image");
  if (hasPdf && hasImage) {
    return {
      ok: false,
      message: "Attach either photos or one PDF — not both",
    };
  }
  if (hasPdf && attachments.length > 1) {
    return { ok: false, message: "Only one PDF can be attached to a task" };
  }
  if (hasImage && attachments.length > MAX_TASK_IMAGES) {
    return {
      ok: false,
      message: `Attach up to ${MAX_TASK_IMAGES} photos per task`,
    };
  }

  return {
    ok: true,
    attachments,
    attachmentUrl: attachments[0]?.url ?? null,
  };
}

/** Prefer stored JSON; fall back to legacy attachmentUrl for older rows. */
export function taskAttachmentsFromRow(task: {
  attachments?: unknown;
  attachmentUrl?: string | null;
}): TaskAttachment[] {
  const parsed = parseTaskAttachments(task.attachments);
  if (parsed.length > 0) return parsed;
  const legacy = task.attachmentUrl?.trim();
  if (legacy && isHttpUrl(legacy)) {
    return [{ url: legacy, type: "image" }];
  }
  return [];
}

/** All storage URLs tied to a task — used when deleting the task or sweeping retention. */
export function taskAttachmentUrlsFromRow(task: {
  attachments?: unknown;
  attachmentUrl?: string | null;
}): string[] {
  const urls = taskAttachmentsFromRow(task).map((item) => item.url);
  return [...new Set(urls)];
}
