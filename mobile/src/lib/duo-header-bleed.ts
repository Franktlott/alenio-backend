import { useSyncExternalStore } from "react";

/**
 * Full purple band height (Home hero or tab band) — Duo status column match.
 */
let bleedHeight = 0;
/**
 * App chrome only (logo / bell / avatar row). Labeled iPad rail must clear
 * this — not the tall Home hero — or the white rail drops halfway down.
 */
let chromeBleedHeight = 0;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function setDuoHeaderBleedHeight(height: number): void {
  const next = Math.max(0, Math.round(height));
  if (Math.abs(bleedHeight - next) < 1) return;
  bleedHeight = next;
  emit();
}

export function setChromeHeaderBleedHeight(height: number): void {
  const next = Math.max(0, Math.round(height));
  if (Math.abs(chromeBleedHeight - next) < 1) return;
  chromeBleedHeight = next;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getBleedSnapshot(): number {
  return bleedHeight;
}

function getChromeSnapshot(): number {
  return chromeBleedHeight;
}

export function useDuoHeaderBleedHeight(): number {
  return useSyncExternalStore(subscribe, getBleedSnapshot, getBleedSnapshot);
}

export function useChromeHeaderBleedHeight(): number {
  return useSyncExternalStore(subscribe, getChromeSnapshot, getChromeSnapshot);
}
