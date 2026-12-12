import { Fragment } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import {
  CheckSquare,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react-native";

type Props = {
  tasksPercent: number;
  developmentPercent: number;
  /** null = eHACCP placeholder (no destination yet). */
  ehaccpPercent: number | null;
  onPressTasks: () => void;
  onPressDevelopment: () => void;
  showTasks?: boolean;
  showDevelopment?: boolean;
  showEhaccp?: boolean;
};

const PURPLE = "#6D28D9";
const GREEN = "#22C55E";
const TRACK = "#E8E8EE";
const RING_SIZE = 86;
const RING_STROKE = 7;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function ProgressRing({
  percent,
  label,
  accentColor,
  Icon,
  onPress,
  disabled,
  placeholder,
  testID,
}: {
  percent: number | null;
  label: string;
  accentColor: string;
  Icon: LucideIcon;
  onPress?: () => void;
  disabled?: boolean;
  placeholder?: boolean;
  testID: string;
}) {
  const clamped =
    percent == null ? 0 : Math.max(0, Math.min(100, Math.round(percent)));
  const dashOffset = RING_CIRCUMFERENCE * (1 - clamped / 100);
  const value = placeholder || percent == null ? "—" : `${clamped}%`;

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={`${label} ${value}`}
      testID={testID}
      style={({ pressed }) => [
        styles.ringColumn,
        pressed && !disabled ? styles.pressed : null,
      ]}
    >
      <View style={styles.ringTrack}>
        <Svg width={RING_SIZE} height={RING_SIZE} style={styles.ringSvg}>
          <Circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            stroke={TRACK}
            strokeWidth={RING_STROKE}
            fill="none"
          />
          {!placeholder && percent != null ? (
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke={accentColor}
              strokeWidth={RING_STROKE}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
            />
          ) : null}
        </Svg>
        <View style={styles.ringCenter}>
          <Icon
            size={12}
            color={placeholder ? "#94A3B8" : accentColor}
            strokeWidth={2.4}
          />
          <Text style={[styles.ringValue, placeholder ? styles.muted : null]}>
            {value}
          </Text>
          <Text style={styles.ringLabel}>{label}</Text>
        </View>
      </View>
    </Pressable>
  );
}

/**
 * “My Team at a Glance” — Tasks, Development, and an eHACCP placeholder ring.
 */
export function WorkspaceOverviewGlance({
  tasksPercent,
  developmentPercent,
  ehaccpPercent,
  onPressTasks,
  onPressDevelopment,
  showTasks = true,
  showDevelopment = true,
  showEhaccp = true,
}: Props) {
  const rings = [
    showTasks ? (
      <ProgressRing
        key="tasks"
        percent={tasksPercent}
        label="Tasks"
        accentColor={GREEN}
        Icon={CheckSquare}
        onPress={onPressTasks}
        testID="workspace-overview-glance-tasks"
      />
    ) : null,
    showDevelopment ? (
      <ProgressRing
        key="development"
        percent={developmentPercent}
        label="Development"
        accentColor={PURPLE}
        Icon={Sparkles}
        onPress={onPressDevelopment}
        testID="workspace-overview-glance-development"
      />
    ) : null,
    showEhaccp ? (
      <ProgressRing
        key="ehaccp"
        percent={ehaccpPercent}
        label="eHACCP"
        accentColor={GREEN}
        Icon={ShieldCheck}
        disabled
        placeholder={ehaccpPercent == null}
        testID="workspace-overview-glance-ehaccp"
      />
    ) : null,
  ].filter(Boolean);

  if (rings.length === 0) return null;

  return (
    <View style={styles.card} testID="workspace-overview-glance">
      <Text style={styles.title}>My Team at a Glance</Text>
      <View style={styles.body}>
        {rings.map((ring, index) => (
          <Fragment key={index}>
            {index > 0 ? <View style={styles.divider} /> : null}
            {ring}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E8EAF0",
    backgroundColor: "#FFFFFF",
    padding: 12,
    shadowColor: "#1E1B4B",
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  title: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: "800",
    letterSpacing: -0.2,
    color: "#111827",
  },
  body: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  ringColumn: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.72,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: "stretch",
    backgroundColor: "#E5E7EB",
    marginHorizontal: 2,
  },
  ringTrack: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  ringSvg: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  ringCenter: {
    alignItems: "center",
    justifyContent: "center",
    gap: 0,
  },
  ringValue: {
    fontSize: 15,
    lineHeight: 17,
    fontWeight: "800",
    color: "#111827",
  },
  muted: {
    color: "#94A3B8",
  },
  ringLabel: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: "600",
    color: "#6B7280",
  },
});
