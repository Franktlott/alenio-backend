import React, { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useAdaptiveLayout } from "@/lib/adaptive-layout";
import {
  requestCheckInPillCommand,
  useCheckInRecordingStore,
} from "@/lib/state/check-in-recording-store";
import { useTabBarClearance } from "@/lib/tab-bar";

function formatElapsed(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.max(0, sec) % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function LiveDot({ paused }: { paused: boolean }) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (paused) {
      scale.value = 1;
      opacity.value = 1;
      return;
    }
    scale.value = withRepeat(
      withSequence(
        withTiming(1.7, { duration: 700 }),
        withTiming(1, { duration: 700 }),
      ),
      -1,
      false,
    );
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.15, { duration: 700 }),
        withTiming(1, { duration: 700 }),
      ),
      -1,
      false,
    );
  }, [paused, opacity, scale]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <View style={styles.dotWrap}>
      {!paused ? (
        <Animated.View style={[styles.dotRing, ringStyle]} />
      ) : null}
      <View style={[styles.dot, paused ? styles.dotPaused : null]} />
    </View>
  );
}

const WAVE_BASE = [8, 14, 22, 12, 18, 10, 16, 11];

function LevelWave({ level, active }: { level: number; active: boolean }) {
  const amp = active ? 0.35 + Math.min(1, Math.max(0, level)) * 1.1 : 0.28;
  return (
    <View style={styles.waveRow} accessibilityElementsHidden>
      {WAVE_BASE.map((height, index) => (
        <View
          key={`w-${index}`}
          style={[
            styles.waveBar,
            {
              height: Math.max(5, Math.round(height * amp)),
              opacity: active ? 0.55 + Math.min(1, level) * 0.45 : 0.35,
            },
          ]}
        />
      ))}
    </View>
  );
}

/**
 * Floating control while a check-in keeps recording and the leader browses
 * Alenio. Mounted from CheckInRecordingHost in the app shell.
 */
export function CheckInRecordingPill() {
  const { sceneInsetLeft, sceneInsetRight } = useAdaptiveLayout();
  /** Clears the bottom tab bar on phone; side-rail layouts only need safe air. */
  const bottomClearance = useTabBarClearance(10);
  const active = useCheckInRecordingStore((s) => s.active);
  const expanded = useCheckInRecordingStore((s) => s.expanded);
  const session = useCheckInRecordingStore((s) => s.session);
  const step = useCheckInRecordingStore((s) => s.step);
  const paused = useCheckInRecordingStore((s) => s.paused);
  const elapsedSec = useCheckInRecordingStore((s) => s.elapsedSec);
  const level = useCheckInRecordingStore((s) => s.level);
  const silenceHint = useCheckInRecordingStore((s) => s.silenceHint);
  const dismissSilenceNudge = useCheckInRecordingStore(
    (s) => s.dismissSilenceNudge,
  );
  const expand = useCheckInRecordingStore((s) => s.expand);

  const firstName = useMemo(() => {
    const name = session?.memberName?.trim() || "teammate";
    return name.split(/\s+/)[0] || name;
  }, [session?.memberName]);

  if (!active || expanded || !session) return null;
  if (step !== "recording" && step !== "processing") return null;

  const ending = step === "processing";
  const live = !paused && !ending && silenceHint === "none";
  const showSoft = !ending && !paused && silenceHint === "soft";
  const showStrong = !ending && !paused && silenceHint === "strong";

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.host,
        {
          left: sceneInsetLeft + 12,
          right: sceneInsetRight + 12,
          bottom: bottomClearance,
        },
      ]}
    >
      <View style={styles.stack}>
        <View style={styles.pill} testID="check-in-recording-pill">
          <Pressable
            onPress={expand}
            style={styles.main}
            accessibilityRole="button"
            accessibilityLabel={
              ending
                ? "Return to ending check-in"
                : `Return to check-in with ${firstName}`
            }
          >
            <LiveDot paused={paused || ending || silenceHint !== "none"} />
            <View style={styles.meta}>
              <Text style={styles.title} numberOfLines={1}>
                {ending ? "Ending check-in" : `Check-in with ${firstName}`}
              </Text>
              <View style={styles.subtitleRow}>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {ending
                    ? "Saving · almost done"
                    : paused
                      ? `Paused · ${formatElapsed(elapsedSec)}`
                      : showSoft
                        ? "Still listening — no sound yet"
                        : showStrong
                          ? "Mic still on?"
                          : `Recording · ${formatElapsed(elapsedSec)}`}
                </Text>
                {!ending ? (
                  <LevelWave level={level} active={live} />
                ) : null}
              </View>
            </View>
          </Pressable>

          {ending ? (
            <View style={styles.workingChip}>
              <Text style={styles.workingLabel}>Working…</Text>
            </View>
          ) : (
            <View style={styles.actions}>
              <Pressable
                onPress={() =>
                  requestCheckInPillCommand(paused ? "resume" : "pause")
                }
                style={paused ? styles.resumeBtn : styles.pauseBtn}
                accessibilityRole="button"
                accessibilityLabel={
                  paused ? "Resume recording" : "Pause recording"
                }
              >
                <Text style={paused ? styles.resumeLabel : styles.pauseLabel}>
                  {paused ? "Resume" : "Pause"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => requestCheckInPillCommand("end")}
                style={styles.endBtn}
                accessibilityRole="button"
                accessibilityLabel="End check-in"
              >
                <Text style={styles.endLabel}>End</Text>
              </Pressable>
            </View>
          )}
        </View>

        {showSoft ? (
          <Text style={styles.softHint} testID="check-in-silence-soft">
            Still listening — we haven’t heard anything.
          </Text>
        ) : null}

        {showStrong ? (
          <View style={styles.strongCard} testID="check-in-silence-strong">
            <Text style={styles.strongText}>
              Mic still on? We haven’t heard anything for a while.
            </Text>
            <View style={styles.strongActions}>
              <Pressable
                onPress={dismissSilenceNudge}
                style={styles.keepBtn}
                accessibilityRole="button"
                accessibilityLabel="Keep recording"
              >
                <Text style={styles.keepLabel}>Keep recording</Text>
              </Pressable>
              <Pressable
                onPress={() => requestCheckInPillCommand("pause")}
                style={styles.strongPauseBtn}
                accessibilityRole="button"
                accessibilityLabel="Pause recording"
              >
                <Text style={styles.strongPauseLabel}>Pause</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    zIndex: 9998,
    elevation: 9998,
    alignItems: "center",
  },
  stack: {
    width: "100%",
    maxWidth: 420,
    gap: 8,
  },
  pill: {
    width: "100%",
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E6E1F5",
    paddingVertical: 10,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  main: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dotWrap: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  dotRing: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "rgba(220,38,38,0.28)",
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#DC2626",
  },
  dotPaused: {
    backgroundColor: "#94A3B8",
  },
  meta: { flex: 1, minWidth: 0 },
  title: {
    fontSize: 13,
    fontWeight: "800",
    color: "#17142B",
    letterSpacing: -0.1,
  },
  subtitleRow: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  subtitle: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: "600",
    color: "#667085",
  },
  waveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    height: 22,
  },
  waveBar: {
    width: 3,
    borderRadius: 999,
    backgroundColor: "#5B3FF0",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pauseBtn: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#EEE9FF",
    alignItems: "center",
    justifyContent: "center",
  },
  pauseLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#5B3FF0",
  },
  resumeBtn: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#5B3FF0",
    alignItems: "center",
    justifyContent: "center",
  },
  resumeLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  endBtn: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#DC2626",
    alignItems: "center",
    justifyContent: "center",
  },
  endLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  workingChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
  },
  workingLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#94A3B8",
  },
  softHint: {
    paddingHorizontal: 6,
    fontSize: 12,
    fontWeight: "600",
    color: "#667085",
    textAlign: "center",
  },
  strongCard: {
    borderRadius: 16,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  strongText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#92400E",
    lineHeight: 17,
    textAlign: "center",
  },
  strongActions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  keepBtn: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  keepLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#5B3FF0",
  },
  strongPauseBtn: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#EEE9FF",
    alignItems: "center",
    justifyContent: "center",
  },
  strongPauseLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#5B3FF0",
  },
});
