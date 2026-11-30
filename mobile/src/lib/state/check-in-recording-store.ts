import { create } from "zustand";
import type { CheckInRecording } from "@/lib/check-in-recordings-api";

export type CheckInRecordingCommand =
  | "pause"
  | "resume"
  | "end"
  | "saveDraft";

/** Soft = quiet for a bit; strong = long quiet, offer Pause / keep going. */
export type CheckInSilenceHint = "none" | "soft" | "strong";

export type CheckInRecordingSession = {
  teamId: string;
  memberUserId: string;
  memberName: string;
  resumeRecording: Pick<
    CheckInRecording,
    "id" | "durationSec" | "transcript"
  > | null;
  onClose?: () => void;
  onWriteManually?: () => void;
  onProcessingStarted?: (recordingId: string) => void;
};

type CheckInRecordingStore = {
  active: boolean;
  expanded: boolean;
  session: CheckInRecordingSession | null;
  /** Mirrored from the live sheet for the floating pill. */
  step: "consent" | "recording" | "processing" | "error";
  paused: boolean;
  elapsedSec: number;
  /** 0–1 mic level mirrored for the floating pill waveform. */
  level: number;
  silenceHint: CheckInSilenceHint;
  /** After “Keep recording”, stay on soft until sound returns. */
  silenceNudgeDismissed: boolean;
  pendingCommand: CheckInRecordingCommand | null;
  open: (session: CheckInRecordingSession) => void;
  minimize: () => void;
  expand: () => void;
  close: () => void;
  syncLive: (partial: {
    step?: CheckInRecordingStore["step"];
    paused?: boolean;
    elapsedSec?: number;
    level?: number;
    silenceHint?: CheckInSilenceHint;
  }) => void;
  dismissSilenceNudge: () => void;
  requestCommand: (command: CheckInRecordingCommand) => void;
  clearCommand: () => void;
};

export const useCheckInRecordingStore = create<CheckInRecordingStore>(
  (set) => ({
    active: false,
    expanded: true,
    session: null,
    step: "consent",
    paused: false,
    elapsedSec: 0,
    level: 0,
    silenceHint: "none",
    silenceNudgeDismissed: false,
    pendingCommand: null,
    open: (session) =>
      set({
        active: true,
        expanded: true,
        session,
        step: session.resumeRecording ? "recording" : "consent",
        paused: false,
        elapsedSec: session.resumeRecording?.durationSec ?? 0,
        level: 0,
        silenceHint: "none",
        silenceNudgeDismissed: false,
        pendingCommand: null,
      }),
    minimize: () => set({ expanded: false }),
    expand: () => set({ expanded: true }),
    close: () =>
      set({
        active: false,
        expanded: true,
        session: null,
        step: "consent",
        paused: false,
        elapsedSec: 0,
        level: 0,
        silenceHint: "none",
        silenceNudgeDismissed: false,
        pendingCommand: null,
      }),
    syncLive: (partial) => set(partial),
    dismissSilenceNudge: () =>
      set({ silenceNudgeDismissed: true, silenceHint: "soft" }),
    requestCommand: (command) => set({ pendingCommand: command }),
    clearCommand: () => set({ pendingCommand: null }),
  }),
);

/** Pill actions: pause/resume stay minimized; end opens the full sheet to confirm. */
export function requestCheckInPillCommand(command: "pause" | "resume" | "end") {
  useCheckInRecordingStore.setState({
    pendingCommand: command,
    ...(command === "end" ? { expanded: true } : {}),
  });
}
