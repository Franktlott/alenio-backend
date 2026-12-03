/** Body text for chat list / reply previews when content is empty. */
export function messageMediaPreviewLabel(
  mediaType?: string | null,
): string {
  if (mediaType === "video") return "Video";
  if (mediaType === "image") return "Photo";
  if (mediaType === "call") return "Video call";
  if (mediaType === "system") return "Workspace update";
  return "Attachment";
}

export function messageBodyPreview(message: {
  content?: string | null;
  mediaType?: string | null;
}): string {
  const text = message.content?.trim();
  if (text) return text;
  return messageMediaPreviewLabel(message.mediaType);
}
