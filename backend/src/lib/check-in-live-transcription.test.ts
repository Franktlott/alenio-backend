import { describe, expect, test } from "bun:test";

import {
  appendTranscriptionDelta,
  pcm16Base64Rms,
  shouldForceLiveCommit,
} from "./check-in-live-transcription";

describe("appendTranscriptionDelta", () => {
  test("keeps leading spaces that separate words", () => {
    expect(appendTranscriptionDelta("And", " she")).toBe("And she");
    expect(
      appendTranscriptionDelta("And she", " used to reside"),
    ).toBe("And she used to reside");
  });

  test("inserts a space when deltas arrive as bare words", () => {
    expect(appendTranscriptionDelta("And", "she")).toBe("And she");
    expect(
      appendTranscriptionDelta("And she used to reside", "therein"),
    ).toBe("And she used to reside therein");
  });
});

describe("pcm16Base64Rms", () => {
  test("returns 0 for silence", () => {
    const samples = 100;
    const bytes = new Uint8Array(samples * 2);
    const binary = String.fromCharCode(...bytes);
    expect(pcm16Base64Rms(btoa(binary))).toBe(0);
  });

  test("returns a higher value for a loud square wave", () => {
    const samples = 200;
    const bytes = new Uint8Array(samples * 2);
    for (let i = 0; i < samples; i += 1) {
      const value = i % 2 === 0 ? 20000 : -20000;
      bytes[i * 2] = value & 0xff;
      bytes[i * 2 + 1] = (value >> 8) & 0xff;
    }
    const binary = String.fromCharCode(...bytes);
    expect(pcm16Base64Rms(btoa(binary))).toBeGreaterThan(0.4);
  });
});

describe("shouldForceLiveCommit", () => {
  const base = {
    hasUncommittedAudio: true,
    heardSpeechInBuffer: true,
    silenceStartedAt: null as number | null,
    utteranceStartedAt: 1_000,
    bufferStartedAt: 1_000,
    lastProviderEventAt: 1_000,
    now: 1_500,
  };

  test("waits for a minimum buffer before committing", () => {
    expect(shouldForceLiveCommit({ ...base, now: 1_200 })).toBe(false);
  });

  test("commits after sustained silence", () => {
    expect(
      shouldForceLiveCommit({
        ...base,
        silenceStartedAt: 1_000,
        now: 1_900,
      }),
    ).toBe(true);
  });

  test("commits when an utterance runs too long", () => {
    expect(
      shouldForceLiveCommit({
        ...base,
        utteranceStartedAt: 1_000,
        now: 9_500,
      }),
    ).toBe(true);
  });

  test("commits when the provider stalls mid-speech", () => {
    expect(
      shouldForceLiveCommit({
        ...base,
        lastProviderEventAt: 1_000,
        now: 6_500,
      }),
    ).toBe(true);
  });

  test("does not commit without speech in the buffer", () => {
    expect(
      shouldForceLiveCommit({
        ...base,
        heardSpeechInBuffer: false,
        now: 10_000,
      }),
    ).toBe(false);
  });
});
