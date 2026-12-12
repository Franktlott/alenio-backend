import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useWindowDimensions } from "react-native";
import {
  CheckSquare,
  ChevronRight,
  ShieldCheck,
  Sparkles,
  Users,
  UserCheck,
  type LucideIcon,
} from "lucide-react-native";
import { useAdaptiveLayout } from "@/lib/adaptive-layout";

export type OverviewKpiKey =
  | "tasks"
  | "checkIns"
  | "development"
  | "ehaccp"
  | "team";

type Kpi = {
  key: OverviewKpiKey;
  label: string;
  value: string;
  detail: string;
  Icon: LucideIcon;
  iconColor: string;
  chipBg: string;
  enabled?: boolean;
  onPress?: () => void;
};

type Props = {
  openTasks: number;
  dueToday: number;
  upcomingCheckIns: number;
  activeGoals: number;
  memberCount: number;
  /** When set, eHACCP is live and activated. */
  ehaccpPercent?: number | null;
  onPressTasks: () => void;
  onPressCheckIns: () => void;
  onPressDevelopment: () => void;
  onPressTeam: () => void;
  onPressEhaccp?: () => void;
  showTasks?: boolean;
  showCheckIns?: boolean;
  showDevelopment?: boolean;
  showEhaccp?: boolean;
  showTeam?: boolean;
};

/**
 * Workspace Pulse — operational metric cards gated by activated apps.
 */
export function WorkspaceOverviewKpiStrip({
  openTasks,
  dueToday,
  upcomingCheckIns,
  activeGoals,
  memberCount,
  ehaccpPercent = null,
  onPressTasks,
  onPressCheckIns,
  onPressDevelopment,
  onPressTeam,
  onPressEhaccp,
  showTasks = true,
  showCheckIns = true,
  showDevelopment = true,
  showEhaccp = false,
  showTeam = true,
}: Props) {
  const adaptive = useAdaptiveLayout();
  const { width } = useWindowDimensions();
  const twoCol = !adaptive.isSplit && width < 700;

  const items: Kpi[] = [];
  if (showTasks) {
    items.push({
      key: "tasks",
      label: "Tasks",
      value: String(openTasks),
      detail: dueToday === 1 ? "1 due today" : `${dueToday} due today`,
      Icon: CheckSquare,
      iconColor: "#6D28D9",
      chipBg: "#F3E8FF",
      onPress: onPressTasks,
    });
  }
  if (showCheckIns) {
    items.push({
      key: "checkIns",
      label: "Check-ins",
      value: String(upcomingCheckIns),
      detail: "Upcoming",
      Icon: UserCheck,
      iconColor: "#5B21B6",
      chipBg: "#EDE9FE",
      onPress: onPressCheckIns,
    });
  }
  if (showDevelopment) {
    items.push({
      key: "development",
      label: "Development",
      value: String(activeGoals),
      detail: activeGoals === 1 ? "Active goal" : "Active goals",
      Icon: Sparkles,
      iconColor: "#6D28D9",
      chipBg: "#F3E8FF",
      onPress: onPressDevelopment,
    });
  }
  if (showEhaccp) {
    items.push({
      key: "ehaccp",
      label: "eHACCP",
      value:
        ehaccpPercent == null
          ? "—"
          : `${Math.max(0, Math.min(100, Math.round(ehaccpPercent)))}%`,
      detail: "This week",
      Icon: ShieldCheck,
      iconColor: "#059669",
      chipBg: "#D1FAE5",
      enabled: ehaccpPercent != null && !!onPressEhaccp,
      onPress: onPressEhaccp,
    });
  }
  if (showTeam) {
    items.push({
      key: "team",
      label: "Team",
      value: String(memberCount),
      detail: memberCount === 1 ? "Member" : "Members",
      Icon: Users,
      iconColor: "#6D28D9",
      chipBg: "#F3E8FF",
      onPress: onPressTeam,
    });
  }

  if (items.length === 0) return null;

  return (
    <View style={styles.wrap} testID="workspace-overview-kpi-strip">
      <Text style={styles.heading}>Workspace Pulse · Today</Text>
      <View style={[styles.row, twoCol ? styles.rowWrap : null]}>
        {items.map((item) => {
          const enabled = item.enabled !== false && !!item.onPress;
          return (
            <TouchableOpacity
              key={item.key}
              activeOpacity={enabled ? 0.85 : 1}
              disabled={!enabled}
              onPress={enabled ? item.onPress : undefined}
              accessibilityRole="button"
              accessibilityState={{ disabled: !enabled }}
              accessibilityLabel={`${item.label}: ${item.value} ${item.detail}`}
              testID={`workspace-overview-kpi-${item.key}`}
              style={[
                styles.card,
                twoCol ? styles.cardHalf : styles.cardFlex,
                !enabled ? styles.cardMuted : null,
              ]}
            >
              <View style={[styles.chip, { backgroundColor: item.chipBg }]}>
                <item.Icon size={16} color={item.iconColor} strokeWidth={2.3} />
              </View>
              <View style={styles.copy}>
                <Text style={styles.label} numberOfLines={1}>
                  {item.label}
                </Text>
                <Text style={styles.value} numberOfLines={1}>
                  {item.value}
                </Text>
                <Text style={styles.detail} numberOfLines={1}>
                  {item.detail}
                </Text>
              </View>
              <ChevronRight
                size={14}
                color={enabled ? "#D1D5DB" : "#E5E7EB"}
                strokeWidth={2.2}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: "100%",
    gap: 8,
  },
  heading: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "700",
    color: "#4B5563",
  },
  row: {
    width: "100%",
    flexDirection: "row",
    gap: 10,
  },
  rowWrap: {
    flexWrap: "wrap",
  },
  card: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 6,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E8EAF0",
  },
  cardFlex: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
  },
  cardHalf: {
    width: "48%",
    flexGrow: 1,
  },
  cardMuted: {
    opacity: 0.9,
  },
  chip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: {
    marginLeft: 8,
    marginRight: 4,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
  },
  label: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "700",
    color: "#111827",
  },
  value: {
    marginTop: 1,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "800",
    color: "#111827",
  },
  detail: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "500",
    color: "#6B7280",
  },
});
