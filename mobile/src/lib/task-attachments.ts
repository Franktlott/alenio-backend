import type { Task, TaskAttachment } from "@/lib/types";

export const MAX_TASK_IMAGES = 3;

/** Prefer attachments JSON; fall back to legacy single photo URL. */
export function taskAttachments(task: Pick<Task, "attachments" | "attachmentUrl">): TaskAttachment[] {
  const listed = Array.isArray(task.attachments) ? task.attachments : [];
  const valid = listed.filter(
    (item) =>
      item &&
      typeof item.url === "string" &&
      item.url.length > 0 &&
      (item.type === "image" || item.type === "pdf"),
  );
  if (valid.length > 0) return valid;
  const legacy = task.attachmentUrl?.trim();
  if (legacy) return [{ url: legacy, type: "image" }];
  return [];
}
