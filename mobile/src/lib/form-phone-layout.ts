/** Same landscape split rule the Workspace screens use. */
export function fitsFormPhoneSplit(width: number, height: number) {
  return width >= 700 && width / Math.max(1, height) >= 1.1;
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
