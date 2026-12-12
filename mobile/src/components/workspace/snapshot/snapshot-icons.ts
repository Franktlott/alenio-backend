import type { ComponentType } from "react";
import {
  Activity as ActivityIcon,
  CheckCircle2,
  ClipboardList,
  Flame,
  ListChecks,
  MapPinned,
  Megaphone,
  Target,
  Thermometer,
  Trophy,
  Users,
} from "lucide-react-native";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import type { SnapshotIconKey } from "@/components/workspace/snapshot/snapshot-types";

type SnapshotIcon = ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
}>;

export const SNAPSHOT_ICONS: Record<SnapshotIconKey, SnapshotIcon> = {
  tasks: ClipboardList,
  completed: CheckCircle2,
  team: Users,
  members: Users,
  streak: Flame,
  checkins: CheckInIcon,
  health: ActivityIcon,
  recognition: Trophy,
  goals: Target,
  briefings: Megaphone,
  temps: Thermometer,
  checklists: ListChecks,
  walks: MapPinned,
};
