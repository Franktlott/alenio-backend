/** Same scoop math as mobile `ProfileHeaderCurve` / `AlenioDefaultProfileHeader`. */

export const CONNECTION_COVER_HEIGHT = 78;
export const CONNECTION_CURVE_DEPTH = 12;

export const PROFILE_HERO_HEIGHT = 280;
/** Slight scoop under the avatar — straight elsewhere. */
export const PROFILE_HERO_CURVE_DEPTH = 26;

export type HeaderFocusPoint = { x: number; y: number };

/** Center when a header was saved before focus existed. */
export function resolveHeaderFocus(
  x?: number | null,
  y?: number | null,
): HeaderFocusPoint {
  return {
    x: typeof x === "number" && Number.isFinite(x) ? clamp01(x) : 0.5,
    y: typeof y === "number" && Number.isFinite(y) ? clamp01(y) : 0.5,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** CSS object-position from a 0–1 hotspot. */
export function headerObjectPosition(
  focusX?: number | null,
  focusY?: number | null,
): string {
  const point = resolveHeaderFocus(focusX, focusY);
  return `${point.x * 100}% ${point.y * 100}%`;
}

/**
 * Purple banner silhouette: flat sides, soft scoop under `mid`.
 */
export function profileBannerPath(
  width: number,
  height: number,
  depth: number,
  midRatio = 0.5,
  spanRatio = 0.4,
): string {
  const yFlat = height;
  const yDip = Math.max(0, height - depth);
  const mid = width * midRatio;
  const half = (width * spanRatio) / 2;
  const left = Math.max(0, mid - half);
  const right = Math.min(width, mid + half);
  return [
    `M0 0`,
    `L ${width} 0`,
    `L ${width} ${yFlat}`,
    `L ${right} ${yFlat}`,
    `C ${mid + half * 0.4} ${yFlat} ${mid + half * 0.25} ${yDip} ${mid} ${yDip}`,
    `C ${mid - half * 0.25} ${yDip} ${mid - half * 0.4} ${yFlat} ${left} ${yFlat}`,
    `L 0 ${yFlat}`,
    `Z`,
  ].join(" ");
}
