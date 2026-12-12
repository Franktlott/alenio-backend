import { LinearGradient } from "expo-linear-gradient";
import { CalendarDays, ChevronRight, TriangleAlert } from "lucide-react-native";
import { useState } from "react";
import { ImageBackground, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { AppText } from "@/components/ui";
import type { BriefingTaskProgress } from "@/lib/workspace-briefing";

const MOUNTAIN_COVER = require("@/assets/alenio-home-hero-mountain-half.jpg");
const COVER_BACKGROUND = "#251641";
const WHITE = "#FFFFFF";
const SECONDARY = "#E2DAF4";
const RADIUS = 11;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type Progress = { value: number; requirement: number };

type Props = {
  workspaceName: string;
  date: Date;
  tasks?: BriefingTaskProgress;
  checkIns?: Progress;
  onTasks?: () => void;
  onDevelopment: () => void;
  onOverdue?: () => void;
  onOpenSettings?: () => void;
};

function Metric({
  label,
  caption,
  progress,
  count,
  onPress,
  fixed,
}: {
  label: string;
  caption: string;
  progress?: Progress;
  count?: number;
  onPress?: () => void;
  fixed?: boolean;
}) {
  const percent = progress
    ? Math.round(progress.requirement > 0
      ? Math.max(0, Math.min(1, progress.value / progress.requirement)) * 100
      : 0)
    : undefined;
  const value = count ?? (percent == null ? "—" : `${percent}%`);

  return (
    <Pressable
      style={[styles.metric, fixed ? styles.metricFixed : null]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${label}, ${value}, ${caption}`}
    >
      <AppText variant="meta" color={WHITE} style={styles.metricLabel}>{label}</AppText>
      <View style={styles.metricValueRow}>
        {label === "Needs Attention" ? (
          <View style={styles.alert}>
            <TriangleAlert size={13} color="#701632" />
          </View>
        ) : (
          <Svg width={25} height={25} viewBox="0 0 26 26">
            <Circle cx={13} cy={13} r={RADIUS} stroke="#706487" strokeWidth={3} fill="none" />
            {percent != null && percent > 0 ? (
              <Circle
                cx={13}
                cy={13}
                r={RADIUS}
                stroke="#74E2F2"
                strokeWidth={3}
                strokeLinecap="round"
                strokeDasharray={[CIRCUMFERENCE, CIRCUMFERENCE]}
                strokeDashoffset={CIRCUMFERENCE * (1 - percent / 100)}
                transform="rotate(-90 13 13)"
                fill="none"
              />
            ) : null}
          </Svg>
        )}
        <AppText variant="rowTitle" color={WHITE} style={styles.metricValue}>{value}</AppText>
      </View>
      <AppText variant="meta" color={SECONDARY} style={styles.metricCaption}>{caption}</AppText>
    </Pressable>
  );
}

export function WorkspaceOverviewCover({
  workspaceName,
  date,
  tasks,
  checkIns,
  onTasks,
  onDevelopment,
  onOverdue,
  onOpenSettings,
}: Props) {
  const [width, setWidth] = useState(0);
  const wide = width >= 520;
  const onTime = tasks?.onTime.requirement ? tasks.onTime : undefined;
  const overdueCount = tasks?.overdue ?? 0;
  const showNeedsAttention = overdueCount > 0;
  const dateLabel = date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  return (
    <View
      style={[styles.cover, wide && styles.coverWide]}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      testID="workspace-overview-cover"
    >
      <View style={[styles.identity, wide && styles.identityWide]}>
        <ImageBackground
          accessible={false}
          source={MOUNTAIN_COVER}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        >
          <LinearGradient
            colors={[COVER_BACKGROUND, "rgba(37,22,65,0.78)", "rgba(37,22,65,0.08)", "rgba(37,22,65,0.08)", COVER_BACKGROUND]}
            locations={[0, 0.32, 0.63, 0.78, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={["rgba(37,22,65,0)", COVER_BACKGROUND]}
            locations={[0.7, 1]}
            style={StyleSheet.absoluteFill}
          />
        </ImageBackground>
        <AppText variant="meta" color={SECONDARY} style={styles.eyebrow}>WORKSPACE OVERVIEW</AppText>
        <AppText accessibilityRole="header" variant="pageTitle" color={WHITE} style={styles.coverTitle} numberOfLines={1}>
          {workspaceName.trim() || "Workspace"}
        </AppText>
        <View style={styles.dateRow}>
          <CalendarDays size={13} color={SECONDARY} />
          <AppText variant="supporting" color={WHITE} style={styles.date}>{dateLabel}</AppText>
        </View>
        {onOpenSettings ? (
          <Pressable
            onPress={onOpenSettings}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Workspace settings"
            style={styles.settingsLink}
            testID="workspace-overview-settings"
          >
            <AppText variant="meta" color={SECONDARY} style={styles.settingsText}>
              Workspace settings
            </AppText>
            <ChevronRight size={13} color={SECONDARY} strokeWidth={2.4} />
          </Pressable>
        ) : null}
      </View>
      <View
        style={[
          styles.metrics,
          wide && styles.metricsWide,
          !showNeedsAttention && styles.metricsShifted,
        ]}
      >
        <Metric
          label="On-Time Completion"
          progress={onTime}
          caption={onTime ? `${onTime.value} of ${onTime.requirement} on time today` : tasks ? "No dated completions today" : "No data"}
          onPress={onTasks}
          fixed={!showNeedsAttention}
        />
        <View style={styles.divider} />
        <Metric
          label="Development"
          progress={checkIns}
          caption={checkIns ? `${checkIns.value} of ${checkIns.requirement} check-ins current` : "No check-in data"}
          onPress={onDevelopment}
          fixed={!showNeedsAttention}
        />
        {showNeedsAttention ? (
          <>
            <View style={styles.divider} />
            <Metric
              label="Needs Attention"
              count={overdueCount}
              caption="Overdue items"
              onPress={onOverdue}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { width: "100%", borderRadius: 16, overflow: "hidden", backgroundColor: COVER_BACKGROUND },
  coverWide: { flexDirection: "row", minHeight: 96 },
  identity: { justifyContent: "center", paddingHorizontal: 18, paddingVertical: 12, overflow: "hidden" },
  identityWide: { flex: 1.16, minWidth: 0 },
  eyebrow: { fontSize: 10, lineHeight: 13, fontWeight: "800", letterSpacing: 0.45 },
  coverTitle: { fontSize: 25, lineHeight: 29, fontWeight: "800", marginVertical: 2 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  date: { fontSize: 11, fontWeight: "700" },
  settingsLink: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 2,
  },
  settingsText: { fontSize: 11, fontWeight: "700" },
  metrics: { flexDirection: "row", alignItems: "stretch", paddingVertical: 10 },
  metricsWide: { flex: 1, minWidth: 260 },
  /** Keep the two remaining metrics at their normal width and tuck them right. */
  metricsShifted: { justifyContent: "flex-end" },
  metric: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, gap: 3 },
  metricFixed: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", width: 108 },
  metricLabel: { textAlign: "center", fontSize: 10, fontWeight: "700" },
  metricValueRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  metricValue: { fontSize: 17, lineHeight: 21, fontWeight: "800", fontVariant: ["tabular-nums"] },
  metricCaption: { textAlign: "center", fontSize: 9, lineHeight: 12 },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: "#6A587D", marginVertical: 2 },
  alert: { width: 23, height: 23, borderRadius: 12, backgroundColor: "#F28AA1", alignItems: "center", justifyContent: "center" },
});
