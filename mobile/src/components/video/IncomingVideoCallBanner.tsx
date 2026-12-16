import React, { useEffect } from "react";
import { View, Text, Pressable, StyleSheet, Image } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withRepeat,
  withSequence,
} from "react-native-reanimated";
import { Video } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIncomingVideoCallStore } from "@/lib/state/incoming-video-call-store";

const alenioIcon = require("@/assets/alenio-icon.png");

const BANNER_MAX_WIDTH = 460;
const BANNER_EDGE_GAP = 12;
/** After this, collapse to the header camcorder instead of vanishing. */
const AUTO_MINIMIZE_MS = 45_000;

function LiveDot() {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    scale.value = withRepeat(
      withSequence(
        withTiming(1.8, { duration: 700 }),
        withTiming(1, { duration: 700 }),
      ),
      -1,
      false,
    );
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.35, { duration: 700 }),
        withTiming(1, { duration: 700 }),
      ),
      -1,
      false,
    );
  }, [opacity, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return <Animated.View style={[styles.liveDot, style]} />;
}

/**
 * In-app join banner for an incoming DM/group video call while Alenio is open.
 * Dismiss collapses to a header camcorder chip instead of dropping the invite.
 */
export function IncomingVideoCallBanner() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const invite = useIncomingVideoCallStore((s) => s.invite);
  const bannerVisible = useIncomingVideoCallStore((s) => s.bannerVisible);
  const minimizeInvite = useIncomingVideoCallStore((s) => s.minimizeInvite);
  const clearInvite = useIncomingVideoCallStore((s) => s.clearInvite);

  const translateY = useSharedValue(-140);
  const opacity = useSharedValue(0);
  const joinScale = useSharedValue(1);

  const onVideoCallScreen = pathname.includes("/video-call");
  const visible = !!invite && bannerVisible && !onVideoCallScreen;

  useEffect(() => {
    if (!invite || onVideoCallScreen) {
      // On the call screen, hide the banner/chip — but keep tracking so Join
      // returns in the nav after they leave the call UI (while still live).
      if (invite && onVideoCallScreen) minimizeInvite(invite.roomId);
      return;
    }
    // Active calls stay as the nav chip only — no auto ringing banner.
    if (invite.status === "active") return;
    const minimizeTimer = setTimeout(() => {
      minimizeInvite(invite.roomId);
    }, AUTO_MINIMIZE_MS);
    const ttlMs = Math.max(
      1_000,
      (invite.expiresAt ?? invite.receivedAt + 10 * 60_000) - Date.now(),
    );
    const expireTimer = setTimeout(() => {
      clearInvite(invite.roomId);
    }, ttlMs);
    return () => {
      clearTimeout(minimizeTimer);
      clearTimeout(expireTimer);
    };
  }, [clearInvite, invite, minimizeInvite, onVideoCallScreen]);

  useEffect(() => {
    if (visible) {
      translateY.value = withSpring(0, { damping: 20, stiffness: 220 });
      opacity.value = withTiming(1, { duration: 280 });
      joinScale.value = withRepeat(
        withSequence(
          withTiming(1.05, { duration: 800 }),
          withTiming(1, { duration: 800 }),
        ),
        -1,
        false,
      );
    } else {
      translateY.value = withTiming(-140, { duration: 260 });
      opacity.value = withTiming(0, { duration: 180 });
    }
  }, [joinScale, opacity, translateY, visible]);

  const bannerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  const joinBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: joinScale.value }],
  }));

  if (!invite || !visible) return null;

  const handleJoin = () => {
    const { roomId, roomName } = invite;
    clearInvite(roomId);
    router.push({
      pathname: "/video-call",
      params: { roomId, roomName: roomName || "Video Call" },
    });
  };

  return (
    <Animated.View
      pointerEvents={visible ? "box-none" : "none"}
      style={[
        styles.wrapper,
        {
          top: insets.top + 10,
          left: insets.left + BANNER_EDGE_GAP,
          right: insets.right + BANNER_EDGE_GAP,
        },
        bannerStyle,
      ]}
      testID="incoming-video-call-banner"
    >
      <View style={styles.shell}>
        <LinearGradient
          colors={["#0F172A", "#1E1B4B"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.card}
        >
          <View style={styles.accentBar} />
          <View style={styles.iconCol}>
            <Image source={alenioIcon} style={styles.icon} />
          </View>
          <View style={styles.content}>
            <View style={styles.topRow}>
              <LiveDot />
              <Text style={styles.label}>
                {invite.callKind === "check_in" ? "Check-in started" : "Incoming call"}
              </Text>
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {invite.callerName || "Someone"}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {invite.callKind === "check_in"
                ? "Join the scheduled check-in."
                : "started a video call."}
            </Text>
          </View>
          <View style={styles.actions}>
            <Animated.View style={joinBtnStyle}>
              <Pressable
                onPress={handleJoin}
                style={styles.joinBtn}
                testID="incoming-video-call-join"
                accessibilityRole="button"
                accessibilityLabel="Join video call"
              >
                <Video size={13} color="#fff" style={{ marginRight: 5 }} />
                <Text style={styles.joinText}>Join</Text>
              </Pressable>
            </Animated.View>
            <Pressable
              onPress={() => minimizeInvite(invite.roomId)}
              style={styles.dismissBtn}
              testID="incoming-video-call-dismiss"
              accessibilityRole="button"
              accessibilityLabel="Minimize call banner"
            >
              <Text style={styles.dismissX}>✕</Text>
            </Pressable>
          </View>
        </LinearGradient>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    zIndex: 10000,
    alignItems: "center",
  },
  shell: {
    width: "100%",
    maxWidth: BANNER_MAX_WIDTH,
    borderRadius: 18,
    overflow: "hidden",
    shadowColor: "#4361EE",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 16,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    paddingRight: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  accentBar: {
    width: 3,
    alignSelf: "stretch",
    backgroundColor: "#10B981",
    borderRadius: 2,
    marginRight: 10,
  },
  iconCol: {
    marginRight: 10,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 9,
  },
  content: {
    flex: 1,
    gap: 2,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#34D399",
  },
  label: {
    fontSize: 10,
    fontWeight: "600",
    color: "rgba(255,255,255,0.5)",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.2,
  },
  meta: {
    fontSize: 11,
    color: "rgba(255,255,255,0.45)",
    fontWeight: "500",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginLeft: 10,
  },
  joinBtn: {
    backgroundColor: "#10B981",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 22,
    shadowColor: "#10B981",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.55,
    shadowRadius: 8,
    elevation: 6,
  },
  joinText: {
    color: "white",
    fontSize: 13,
    fontWeight: "700",
  },
  dismissBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  dismissX: {
    color: "rgba(255,255,255,0.4)",
    fontSize: 10,
    fontWeight: "600",
  },
});
