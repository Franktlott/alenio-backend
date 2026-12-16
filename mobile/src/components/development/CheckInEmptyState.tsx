import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { CalendarDays, Mic } from "lucide-react-native";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import { checkInEmptyCopy } from "@/components/development/check-in-empty-copy";
import { brandGradient, colors, palette } from "@/theme";

type Props = {
  memberName: string;
  memberImage?: string | null;
  /** The signed-in person is the member these check-ins belong to. */
  isSelf?: boolean;
  canCreate: boolean;
  recordingSupported: boolean;
  /** Set where the list cannot scroll, such as beside a live video call. */
  compact: boolean;
  error?: string | null;
  onStart?: () => void;
  onSchedule?: () => void;
};

function CheckInEmptyIllustration({ compact }: { compact: boolean }) {
  return (
    <View style={[styles.iconHalo, compact ? styles.iconHaloCompact : null]}>
      <CheckInIcon size={compact ? 60 : 76} color="#292848" strokeWidth={0.72} />
    </View>
  );
}

export function CheckInEmptyState({
  memberName,
  isSelf = false,
  canCreate,
  compact,
  error,
  onStart,
  onSchedule,
}: Props) {
  const [startPressed, setStartPressed] = useState(false);
  const [schedulePressed, setSchedulePressed] = useState(false);

  if (error) {
    return (
      <View style={styles.wrap} testID="check-in-empty-state-error">
        <CheckInEmptyIllustration compact={compact} />
        <Text style={styles.title}>Could not load check-ins</Text>
        <Text style={styles.body}>{error}</Text>
      </View>
    );
  }

  const copy = checkInEmptyCopy({ isSelf, canCreate, memberName });
  const showStart = Boolean(copy.startLabel && onStart);
  const showSchedule = Boolean(copy.scheduleLabel && onSchedule);

  return (
    <View
      style={[styles.wrap, compact ? styles.wrapCompact : null]}
      testID="check-in-empty-state"
    >
      <CheckInEmptyIllustration compact={compact} />
      <Text style={styles.title}>{copy.title}</Text>
      <Text style={styles.body}>{copy.body}</Text>
      {showStart || showSchedule ? (
        <View style={styles.actions}>
          {showStart ? (
            <Pressable
              onPress={onStart}
              onPressIn={() => setStartPressed(true)}
              onPressOut={() => setStartPressed(false)}
              style={[styles.ctaPressable, startPressed ? styles.ctaPressed : null]}
              accessibilityRole="button"
              accessibilityLabel={copy.startLabel ?? undefined}
              testID="check-in-empty-state-start"
            >
              <LinearGradient
                colors={[...brandGradient.colors]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.cta}
              >
                <Mic size={16} color="#FFFFFF" strokeWidth={2.2} />
                <Text style={styles.ctaText}>{copy.startLabel}</Text>
              </LinearGradient>
            </Pressable>
          ) : null}
          {showSchedule ? (
            <Pressable
              onPress={onSchedule}
              onPressIn={() => setSchedulePressed(true)}
              onPressOut={() => setSchedulePressed(false)}
              style={[
                styles.secondaryCta,
                schedulePressed ? styles.ctaPressed : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={copy.scheduleLabel ?? undefined}
              testID="check-in-empty-state-schedule"
            >
              <CalendarDays size={15} color={colors.brand} strokeWidth={2.2} />
              <Text style={styles.secondaryCtaText}>{copy.scheduleLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    alignSelf: "stretch",
    width: "100%",
    minHeight: 240,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 28,
  },
  wrapCompact: {
    minHeight: 180,
    paddingVertical: 16,
  },
  iconHalo: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F2F3F6",
    marginBottom: 22,
  },
  iconHaloCompact: {
    width: 88,
    height: 88,
    borderRadius: 44,
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "800",
    letterSpacing: -0.3,
    color: "#0F172A",
    textAlign: "center",
  },
  body: {
    marginTop: 6,
    maxWidth: 280,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    color: "#64748B",
    textAlign: "center",
  },
  actions: {
    marginTop: 20,
    width: "100%",
    maxWidth: 280,
    gap: 10,
    alignItems: "stretch",
  },
  ctaPressable: {
    borderRadius: 14,
    shadowColor: palette.violetBright,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 12,
    elevation: 5,
  },
  ctaPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  cta: {
    minHeight: 48,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
  },
  ctaText: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  secondaryCta: {
    minHeight: 46,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4E0EF",
    shadowColor: "#2A1660",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 6,
    elevation: 1,
  },
  secondaryCtaText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    color: colors.brand,
  },
});
