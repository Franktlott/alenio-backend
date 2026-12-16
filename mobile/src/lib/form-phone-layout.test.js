import { expect, test } from "bun:test";
import { FORM_PHONE_BEZEL, FORM_PHONE_HEIGHT, FORM_PHONE_WIDTH, fitsFormPhoneSplit, formHingeSplit, formPhoneLayout, isSpannedFormWindow } from "./form-phone-layout";

test("uses the existing split on Duo landscape but not on narrow phones or portrait", () => {
  expect(fitsFormPhoneSplit(800, 560)).toBe(true);
  expect(fitsFormPhoneSplit(1180, 820)).toBe(true);
  expect(fitsFormPhoneSplit(390, 844)).toBe(false);
  expect(fitsFormPhoneSplit(820, 1180)).toBe(false);
  expect(fitsFormPhoneSplit(699, 390)).toBe(false);
});

test("detects the sideways inner window even when the status column is not reported", () => {
  expect(isSpannedFormWindow(800, 560, "unknown", false)).toBe(true);
  expect(isSpannedFormWindow(700, 520, "fullyOpen", false)).toBe(true);
  expect(isSpannedFormWindow(800, 560, "closed", true)).toBe(false);
  expect(isSpannedFormWindow(1180, 820, "unknown", false)).toBe(false);
});

test("centers the gap on the hinge instead of splitting by ratio in an inset scene", () => {
  const panes = formHingeSplit(32, 720, 414, 12);
  expect(panes).toEqual({ library: 376, details: 332 });
  expect(32 + panes.library + 6).toBe(414);
  expect(formHingeSplit(32, 560, 414, 12)).toBeUndefined();
});

test("keeps the tall phone frame in the measured pane", () => {
  const frame = formPhoneLayout(1180, 680);
  expect(frame.paneWidth).toBe(348);
  expect(frame.height).toBeLessThanOrEqual(680);
  expect(frame.width / frame.height).toBeCloseTo(9 / 19.5, 2);
  expect(frame.width / frame.scale - 2 * FORM_PHONE_BEZEL).toBeCloseTo(393);
  expect(frame.height / frame.scale).toBeCloseTo(FORM_PHONE_HEIGHT);
});

test("short panes shrink the whole phone without squashing it or resizing the editor", () => {
  const closed = formPhoneLayout(800, 360);
  const open = formPhoneLayout(800, 190);
  expect(closed.height).toBeCloseTo(360);
  expect(open.height).toBeCloseTo(190);
  expect(open.paneWidth).toBe(closed.paneWidth);
  expect(open.scale).toBeLessThan(closed.scale);
  expect(open.width / open.height).toBeCloseTo(closed.width / closed.height);
  expect(open.width / open.scale).toBeCloseTo(FORM_PHONE_WIDTH);
  expect(formPhoneLayout(800, 0).height).toBe(0);
  expect(formPhoneLayout(800, 300, 4).width).toBe(0);
});

test("a taller library card allows a bigger device while shrinking the form UI uniformly", () => {
  const previousSlot = formPhoneLayout(1180, 380, 263);
  const frame = formPhoneLayout(1180, 560, 263);
  expect(frame.paneWidth).toBe(263);
  expect(frame.width).toBeCloseTo(255);
  expect(frame.width).toBeGreaterThan(previousSlot.width);
  expect(frame.scale).toBeLessThan(1);
  expect(frame.width / frame.height).toBeCloseTo(9 / 19.5, 2);
});
