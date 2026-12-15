import type { FormDefinition } from "./forms";

// Small helpers for the Forms library detail panel (kept dependency free so they are easy to test).

export function countFields(definition: FormDefinition) {
  return definition.sections.reduce((total: number, section) => total + section.fields.length, 0);
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Today", "Yesterday", or a medium date. */
export function dayLabel(iso: string, now = new Date()) {
  const date = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

/** "Today at 2:37 PM", "Yesterday at 6:21 PM", or "Nov 10, 2026 at 9:00 AM". */
export function whenLabel(iso: string, now = new Date()) {
  const time = new Date(iso).toLocaleTimeString(undefined, { timeStyle: "short" });
  return `${dayLabel(iso, now)} at ${time}`;
}

export function submissionCounts(responses: readonly { submittedAt: string }[], now = new Date()) {
  const today = startOfDay(now);
  const weekStart = today - 6 * 86400000;
  let day = 0;
  let week = 0;
  for (const response of responses) {
    const at = new Date(response.submittedAt).getTime();
    if (at >= today) day += 1;
    if (at >= weekStart) week += 1;
  }
  return { today: day, week, total: responses.length };
}

export function initials(name: string | null | undefined) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}
