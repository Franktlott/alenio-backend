/** Same landscape split rule the Workspace screens use. */
export function fitsFormPhoneSplit(width: number, height: number) {
  return width >= 700 && width / Math.max(1, height) >= 1.1;
}

/**
 * Whether Forms should use the library + details split.
 * Duo / foldables often report a “phone” width with a status column; still prefer
 * the master-detail layout whenever there is room for two panes.
 */
export function usesFormLibrarySplit(
  width: number,
  height: number,
  options?: { duo?: boolean; openingDetails?: boolean },
) {
  if (options?.openingDetails && width >= 500) return true;
  if (options?.duo && width >= 480) return true;
  return width >= 700 || fitsFormPhoneSplit(width, height);
}

/** The sideways inner display can report a shorter window once system chrome is reserved. */
export function isSpannedFormWindow(width: number, height: number, posture: string, sideStatus: boolean) {
  if (!fitsFormPhoneSplit(width, height) || posture === "closed") return false;
  if (posture === "fullyOpen" || posture === "partiallyOpen" || sideStatus) return true;
  return width >= 760 && width <= 980 && height >= 520 && height <= 760;
}

/** Reserve half the gap on each side of the hinge, in the measured row's coordinate space. */
export function formHingeSplit(rowX: number, rowWidth: number, hingeX: number, gap: number) {
  const library = Math.floor(hingeX - rowX - gap / 2);
  const details = rowWidth - gap - library;
  return library >= 230 && details >= 248 ? { library, details } : undefined;
}

// A 393-point phone viewport plus an 8-point bezel on each side. The shared
// form lays out at phone size first, then the whole device is scaled to fit.
export const FORM_PHONE_BEZEL = 8;
export const FORM_PHONE_WIDTH = 393 + FORM_PHONE_BEZEL * 2;
export const FORM_PHONE_HEIGHT = Math.round(FORM_PHONE_WIDTH * 19.5 / 9);

export function formPhoneLayout(windowWidth: number, availableHeight: number, maxPaneWidth = Infinity) {
  const paneWidth = Math.max(0, Math.min(windowWidth >= 1000 ? 348 : windowWidth >= 850 ? 318 : 288, maxPaneWidth));
  const scale = Math.max(0, Math.min(1, (paneWidth - 8) / FORM_PHONE_WIDTH, availableHeight / FORM_PHONE_HEIGHT));
  return { paneWidth, width: FORM_PHONE_WIDTH * scale, height: FORM_PHONE_HEIGHT * scale, scale };
}
