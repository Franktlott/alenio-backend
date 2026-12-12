import { LinearGradient } from "expo-linear-gradient";
import {
  ClipboardCheck,
  Settings,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react-native";
import { ImageBackground, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui";
import type { BriefingTaskProgress } from "@/lib/workspace-briefing";

const MOUNTAIN_COVER = require("@/assets/alenio-home-hero-mountain-half.jpg");

const BACKGROUND = "#19172B";
const WHITE = "#FFFFFF";
const SECONDARY = "#E3DFF2";
const MEMBERS = "#BAA9EB";
const COMPLETED = "#34D399";
const DANGER = "#F87171";

export type WorkspaceOverviewHeroProps = {
  workspaceName: string;
  /** Workspace cover photo; null falls back to the default mountain. */
  coverImage?: string | null;
  memberCount?: number;
  tasks?: BriefingTaskProgress;
  onMembers?: () => void;
  onTasks?: () => void;
  onOverdue?: () => void;
  onOpenSettings?: () => void;
};

function Stat({
  Icon,
  iconColor,
  value,
  label,
  grow = 1,
  onPress,
  testID,
}: {
  Icon: LucideIcon;
  iconColor: string;
  value: number | undefined;
  label: string;
  grow?: number;
  onPress?: () => void;
  testID: string;
}) {
  const shown = value == null ? "\u2014" : String(value);
  return (
    <Pressable
      style={[styles.stat, { flexGrow: grow }]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${shown} ${label}`}
      testID={testID}
    >
      <Icon size={17} color={iconColor} strokeWidth={1.9} />
      <View style={styles.statCopy}>
        <AppText variant="rowTitle" color={WHITE} style={styles.statValue}>
          {shown}
        </AppText>
        <AppText
          variant="meta"
          color={SECONDARY}
          style={styles.statLabel}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
        >
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

export function WorkspaceOverviewHero({
  workspaceName,
  coverImage,
  memberCount,
  tasks,
  onMembers,
  onTasks,
  onOverdue,
  onOpenSettings,
}: WorkspaceOverviewHeroProps) {
  const overdue = tasks?.overdue;
  const source = coverImage?.trim() ? { uri: coverImage.trim() } : MOUNTAIN_COVER;

  return (
    <View style={styles.card} testID="workspace-overview-hero">
      <ImageBackground
        accessible={false}
        source={source}
        resizeMode="cover"
        style={styles.media}
      >
        {/* Keep type readable on the left while the cover stays vivid on the right. */}
        <LinearGradient
          colors={[
            "rgba(22,22,40,0.92)",
            "rgba(22,22,40,0.72)",
            "rgba(22,22,40,0.28)",
            "rgba(22,22,40,0.08)",
          ]}
          locations={[0, 0.38, 0.72, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <LinearGradient
          colors={["rgba(22,22,40,0)", "rgba(22,22,40,0.55)", "rgba(22,22,40,0.82)"]}
          locations={[0.35, 0.72, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <View style={styles.top}>
          <AppText variant="meta" color={WHITE} style={styles.eyebrow}>
            WORKSPACE PULSE
          </AppText>
          <AppText
            accessibilityRole="header"
            variant="pageTitle"
            color={WHITE}
            style={styles.title}
            numberOfLines={1}
          >
            {workspaceName.trim() || "Workspace"}
          </AppText>
          <AppText variant="supporting" color={SECONDARY} style={styles.subtitle} numberOfLines={1}>
            Team performance at a glance
          </AppText>

          {onOpenSettings ? (
            <Pressable
              onPress={onOpenSettings}
              hitSlop={8}
              style={styles.settings}
              accessibilityRole="button"
              accessibilityLabel="Workspace settings"
              testID="workspace-overview-settings"
            >
              <Settings size={15} color={WHITE} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.stats}>
          <Stat
            Icon={Users}
            iconColor={MEMBERS}
            value={memberCount}
            label="Members"
            onPress={onMembers}
            testID="workspace-overview-stat-members"
          />
          <View style={styles.divider} />
          <Stat
            Icon={ClipboardCheck}
            iconColor={COMPLETED}
            value={tasks?.value}
            label="Tasks Completed"
            grow={1.5}
            onPress={onTasks}
            testID="workspace-overview-stat-completed"
          />
          <View style={styles.divider} />
          <Stat
            Icon={TriangleAlert}
            iconColor={overdue ? DANGER : "#AAAAC1"}
            value={overdue}
            label="Overdue"
            onPress={onOverdue}
            testID="workspace-overview-stat-overdue"
          />
        </View>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: BACKGROUND,
  },
  media: {
    width: "100%",
  },
  top: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 1,
  },
  eyebrow: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "600",
    letterSpacing: 0.65,
  },
  title: {
    fontSize: 21,
    lineHeight: 25,
    fontWeight: "700",
    letterSpacing: -0.35,
    paddingRight: 40,
  },
  subtitle: {
    marginTop: 1,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "400",
    paddingRight: 40,
  },
  settings: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  stats: {
    flexDirection: "row",
    alignItems: "stretch",
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.18)",
    backgroundColor: "rgba(18,18,34,0.28)",
  },
  stat: {
    flexBasis: 0,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 4,
  },
  statCopy: {
    flexShrink: 1,
    minWidth: 0,
  },
  statValue: {
    fontSize: 16,
    lineHeight: 19,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  statLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "400",
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.28)",
    marginVertical: 3,
  },
});
