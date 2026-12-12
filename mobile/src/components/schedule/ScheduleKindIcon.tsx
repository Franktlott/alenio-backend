import { View } from "react-native";
import {
  Bell,
  Building2,
  CalendarDays,
  Gift,
  Star,
  Video,
} from "lucide-react-native";
import { FontAwesome6 } from "@expo/vector-icons";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import type { HomeTodayItemType } from "@/lib/types";

const ICONS = {
  reminder: Bell,
  event: CalendarDays,
  meeting: Video,
  holiday: Gift,
  external: CalendarDays,
} as const;

const GRAY = "#98A2B3";
const STAR_GOLD = "#E8B923";

/**
 * Assigned-task mark: same running figure, small gold star in the lead hand.
 * No extra chrome — just the glyph + star.
 */
export function AssignedTaskKindIcon({
  size = 14,
  color = GRAY,
}: {
  size?: number;
  color?: string;
}) {
  const starSize = Math.max(7, Math.round(size * 0.42));
  return (
    <View
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <FontAwesome6 name="person-running" size={size} color={color} />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: size * 0.02,
          right: -size * 0.06,
        }}
      >
        <Star
          size={starSize}
          color={STAR_GOLD}
          fill={STAR_GOLD}
          strokeWidth={0}
        />
      </View>
    </View>
  );
}

export function ScheduleKindIcon({
  kind,
  size = 14,
  color = GRAY,
}: {
  kind: HomeTodayItemType;
  size?: number;
  color?: string;
}) {
  // Assigned tasks: runner with gold star. Reminders: bell.
  // Workspace/anyone tasks use Building2 at the call site.
  if (kind === "task") {
    return <AssignedTaskKindIcon size={size} color={color} />;
  }
  if (kind === "check_in") {
    return <CheckInIcon size={size} color={color} strokeWidth={2.1} />;
  }
  const Icon = ICONS[kind] ?? CalendarDays;
  return <Icon size={size} color={color} strokeWidth={2.1} />;
}

/** Anyone-in-workspace / location tasks. */
export function WorkspaceTaskKindIcon({
  size = 14,
  color = GRAY,
}: {
  size?: number;
  color?: string;
}) {
  return <Building2 size={size} color={color} strokeWidth={2.1} />;
}
