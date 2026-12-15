/** Stable, collision-safe IDs for sections and fields. */
export function formId(prefix = "field"): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
}

