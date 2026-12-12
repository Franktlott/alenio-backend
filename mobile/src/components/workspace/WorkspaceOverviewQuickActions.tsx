import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Megaphone, Users } from "lucide-react-native";
import { ScheduleKindIcon } from "@/components/schedule/ScheduleKindIcon";

type ActionKey = "task" | "checkIn" | "event" | "post";

type Action = {
  key: ActionKey;
  label: string;
  icon: ReactNode;
  onPress: () => void;
  disabled?: boolean;
};

type Props = {
  onCreateTask: () => void;
  onCreateCheckIn: () => void;
  onScheduleEvent: () => void;
  onPostUpdate: () => void;
  canCreateTask?: boolean;
  canCreateCheckIn?: boolean;
  canScheduleEvent?: boolean;
  canPostUpdate?: boolean;
  showTask?: boolean;
  showCheckIn?: boolean;
  showEvent?: boolean;
  showPost?: boolean;
};

const ICON = "#7C3AED";
const LABEL = "#111827";
const CHIP = "#EDE9FE";

/**
 * Overview quick actions — only surfaces the current user can use.
 */
export function WorkspaceOverviewQuickActions({
  onCreateTask,
  onCreateCheckIn,
  onScheduleEvent,
  onPostUpdate,
  canCreateTask = true,
  canCreateCheckIn = true,
  canScheduleEvent = true,
  canPostUpdate = true,
  showTask = true,
  showCheckIn = true,
  showEvent = true,
  showPost = true,
}: Props) {
  const actions: Action[] = [];
  if (showTask) {
    actions.push({
      key: "task",
      label: "New task",
      icon: <ScheduleKindIcon kind="task" size={18} color="#475569" />,
      onPress: onCreateTask,
      disabled: !canCreateTask,
    });
  }
  if (showCheckIn) {
    actions.push({
      key: "checkIn",
      label: "Check-in",
      icon: <Users size={18} color={ICON} strokeWidth={2.2} />,
      onPress: onCreateCheckIn,
      disabled: !canCreateCheckIn,
    });
  }
  if (showEvent) {
    actions.push({
      key: "event",
      label: "Event",
      icon: <ScheduleKindIcon kind="event" size={18} color="#4F5FC7" />,
      onPress: onScheduleEvent,
      disabled: !canScheduleEvent,
    });
  }
  if (showPost) {
    actions.push({
      key: "post",
      label: "Update",
      icon: <Megaphone size={18} color={ICON} strokeWidth={2.2} />,
      onPress: onPostUpdate,
      disabled: !canPostUpdate,
    });
  }

  if (actions.length === 0) return null;

  return (
    <View style={styles.wrap} testID="workspace-overview-quick-actions">
      <Text style={styles.heading}>Quick Actions</Text>
      <View style={styles.row}>
        {actions.map(({ key, label, icon, onPress, disabled }) => (
          <Pressable
            key={key}
            onPress={onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: !!disabled }}
            testID={`workspace-overview-action-${key}`}
            style={({ pressed }) => [
              styles.tile,
              disabled ? styles.tileDisabled : null,
              pressed && !disabled ? styles.tilePressed : null,
            ]}
          >
            <View style={styles.iconChip}>{icon}</View>
            <Text style={styles.label} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: "100%",
    paddingTop: 4,
    paddingBottom: 2,
  },
  heading: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
    letterSpacing: -0.2,
    color: LABEL,
    marginBottom: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  tile: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    alignItems: "center",
    gap: 8,
  },
  tilePressed: {
    opacity: 0.85,
  },
  tileDisabled: {
    opacity: 0.4,
  },
  iconChip: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: CHIP,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "700",
    color: LABEL,
    textAlign: "center",
  },
});
