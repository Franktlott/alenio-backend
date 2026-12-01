import React, { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Video } from "lucide-react-native";

export type ActiveCallBannerProps = {
  participantCount: number;
  startedAt: string | number;
  onJoin: () => void;
  testID?: string;
};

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

/** Compact in-chat strip when a conversation already has a live call. */
export function ActiveCallBanner({
  participantCount,
  startedAt,
  onJoin,
  testID = "active-call-banner",
}: ActiveCallBannerProps) {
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

  const peopleLabel =
    participantCount <= 1
      ? "1 person"
      : `${participantCount} people`;

  return (
    <View
      testID={testID}
      style={{
        marginHorizontal: 12,
        marginTop: 8,
        marginBottom: 4,
        borderRadius: 14,
        backgroundColor: "#ECFDF5",
        borderWidth: 1,
        borderColor: "#A7F3D0",
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
      }}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 10,
          backgroundColor: "#064E3B",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Video size={17} color="#FFFFFF" strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{
            fontSize: 13,
            fontWeight: "700",
            color: "#065F46",
            letterSpacing: -0.1,
          }}
        >
          Call in progress
        </Text>
        <Text style={{ fontSize: 11, color: "#047857", marginTop: 1 }}>
          {peopleLabel} · {formatElapsed(now - startMs)}
        </Text>
      </View>
      <Pressable
        onPress={onJoin}
        testID={`${testID}-join`}
        accessibilityRole="button"
        accessibilityLabel="Join call"
        style={{
          backgroundColor: "#059669",
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 8,
        }}
      >
        <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}>
          Join Call
        </Text>
      </Pressable>
    </View>
  );
}
