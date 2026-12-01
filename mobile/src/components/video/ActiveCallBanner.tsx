import React, { useEffect, useMemo, useState } from "react";
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { Video } from "lucide-react-native";

export type ActiveCallBannerProps = {
  participantCount: number;
  startedAt: string | number;
  onJoin: () => void;
  testID?: string;
};

/** Keep the bar readable on Duo / tablet — same idea as MeetingBanner. */
const BANNER_MAX_WIDTH = 460;
const JOIN_BLUE = "#4361EE";

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function LiveDot() {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    scale.value = withRepeat(
      withSequence(
        withTiming(1.7, { duration: 750 }),
        withTiming(1, { duration: 750 }),
      ),
      -1,
      false,
    );
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.15, { duration: 750 }),
        withTiming(1, { duration: 750 }),
      ),
      -1,
      false,
    );
  }, [opacity, scale]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <View style={styles.dotWrap}>
      <Animated.View style={[styles.dotRing, ringStyle]} />
      <View style={styles.dotCore} />
    </View>
  );
}

/** Compact in-chat strip when a conversation already has a live call. */
export function ActiveCallBanner({
  participantCount,
  startedAt,
  onJoin,
  testID = "active-call-banner",
}: ActiveCallBannerProps) {
  const { width } = useWindowDimensions();
  const startMs = useMemo(() => {
    if (typeof startedAt === "number") return startedAt;
    const parsed = Date.parse(startedAt);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }, [startedAt]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const onCallLabel =
    participantCount <= 1
      ? "1 on the call"
      : `${participantCount} on the call`;

  return (
    <View style={styles.outer} testID={testID}>
      <View
        style={[
          styles.bar,
          width > BANNER_MAX_WIDTH + 48
            ? { maxWidth: BANNER_MAX_WIDTH, alignSelf: "center", width: "100%" }
            : null,
        ]}
      >
        <View style={styles.brandCol}>
          <Image
            source={require("@/assets/alenio-icon.png")}
            style={styles.brandMark}
          />
        </View>

        <View style={styles.copyCol}>
          <View style={styles.titleRow}>
            <LiveDot />
            <Text style={styles.title} numberOfLines={1}>
              Live video call
            </Text>
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {onCallLabel}
            <Text style={styles.metaSep}> · </Text>
            <Text style={styles.duration}>{formatElapsed(now - startMs)}</Text>
          </Text>
        </View>

        <TouchableOpacity
          onPress={onJoin}
          testID={`${testID}-join`}
          accessibilityRole="button"
          accessibilityLabel="Join call"
          activeOpacity={0.85}
          hitSlop={6}
          style={styles.joinBtn}
        >
          <Video size={14} color="#FFFFFF" strokeWidth={2.4} />
          <Text style={styles.joinText}>Join</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  brandCol: {
    width: 28,
    height: 28,
    borderRadius: 7,
    overflow: "hidden",
    backgroundColor: "#EEF2FF",
    flexShrink: 0,
  },
  brandMark: {
    width: 28,
    height: 28,
    borderRadius: 7,
  },
  copyCol: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: -0.2,
    color: "#0F172A",
  },
  meta: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "500",
    color: "#64748B",
  },
  metaSep: {
    color: "#94A3B8",
    fontWeight: "500",
  },
  duration: {
    fontVariant: ["tabular-nums"],
    fontWeight: "600",
    color: "#475569",
  },
  joinBtn: {
    flexGrow: 0,
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: JOIN_BLUE,
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 34,
    minWidth: 72,
  },
  joinText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: -0.1,
  },
  dotWrap: {
    width: 8,
    height: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  dotRing: {
    position: "absolute",
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(34, 197, 94, 0.35)",
  },
  dotCore: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "#16A34A",
  },
});
