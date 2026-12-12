import { Gift } from "lucide-react-native";

/** Holiday mark for the month pulse map — kept separate so HMR can't leave a stale Sparkles binding. */
export function HolidayPulseIcon({
  size,
  color,
  strokeWidth = 2.5,
}: {
  size: number;
  color: string;
  strokeWidth?: number;
}) {
  return <Gift size={size} color={color} strokeWidth={strokeWidth} />;
}
