/** Welcome cover creatives are shown in a landscape 16:9 feed frame. */

export const WELCOME_MEDIA_ASPECT = 16 / 9;
export const WELCOME_MEDIA_MIN_WIDTH = 1200;
export const WELCOME_MEDIA_MAX_BYTES = 6 * 1024 * 1024;
/** Allow slight deviation from 16:9 so exports aren't rejected for rounding. */
const ASPECT_TOLERANCE = 0.12;

export type WelcomeMediaCheck = {
  ok: true;
  width: number;
  height: number;
} | {
  ok: false;
  message: string;
};

function readImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      URL.revokeObjectURL(url);
      resolve({ width, height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn’t read that image. Try a JPG or PNG."));
    };
    img.src = url;
  });
}

/**
 * Enforce landscape cover specs so the feed doesn’t crop icons / copy off the
 * sides of a tall or ultra-wide creative.
 */
export async function validateWelcomeCoverFile(file: File): Promise<WelcomeMediaCheck> {
  if (file.size > WELCOME_MEDIA_MAX_BYTES) {
    return {
      ok: false,
      message: "Keep cover media under 6 MB so it loads quickly on mobile.",
    };
  }

  if (file.type.startsWith("video/")) {
    // Video is allowed; clients letterbox it into 16:9. Size is the hard gate.
    return { ok: true, width: 0, height: 0 };
  }

  if (!file.type.startsWith("image/")) {
    return {
      ok: false,
      message: "Use a JPG, PNG, or WebP image — or an MP4/MOV video.",
    };
  }

  try {
    const { width, height } = await readImageSize(file);
    if (width < WELCOME_MEDIA_MIN_WIDTH) {
      return {
        ok: false,
        message: `Image is too small (${width}×${height}). Use at least ${WELCOME_MEDIA_MIN_WIDTH}px wide — 1600×900 works well.`,
      };
    }
    const ratio = width / Math.max(height, 1);
    if (Math.abs(ratio - WELCOME_MEDIA_ASPECT) > ASPECT_TOLERANCE) {
      return {
        ok: false,
        message: `Use a 16:9 landscape image (about 1600×900). This file is ${width}×${height}, so the feed would crop it.`,
      };
    }
    return { ok: true, width, height };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Couldn’t read that image. Try a JPG or PNG.",
    };
  }
}
