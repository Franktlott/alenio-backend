import { StyleSheet, useColorScheme, View } from "react-native";
import { tones } from "@/theme";
import { FormText } from "./FormCard";

export type FormStatusKind = "Published" | "Draft" | "Archived";

const palette = {
  light: {
    Published: { bg: tones.success.bg, fg: tones.success.fg, border: "#B7E8D4", dot: tones.success.dot },
    Draft: { bg: tones.warning.bg, fg: tones.warning.fg, border: "#F5D5A0", dot: tones.warning.dot },
    Archived: { bg: tones.neutral.bg, fg: tones.neutral.fg, border: "#D8D6E3", dot: tones.neutral.dot },
  },
  dark: {
    Published: { bg: "rgba(5, 150, 105, 0.18)", fg: "#6BD6AB", border: "rgba(107, 214, 171, 0.28)", dot: "#6BD6AB" },
    Draft: { bg: "rgba(217, 119, 6, 0.2)", fg: "#F0B45A", border: "rgba(240, 180, 90, 0.3)", dot: "#F0B45A" },
    Archived: { bg: "rgba(152, 162, 179, 0.16)", fg: "#C2C1D6", border: "rgba(194, 193, 214, 0.22)", dot: "#98A2B3" },
  },
} as const;

/** Soft status capsule for library rows and form details. */
export function FormStatusBadge({
  status,
  archived = false,
  size = "sm",
}: {
  status: "Draft" | "Published";
  archived?: boolean;
  size?: "sm" | "md";
}) {
  const kind: FormStatusKind = archived ? "Archived" : status;
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const tone = palette[scheme][kind];
  const compact = size === "sm";

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={kind}
      testID={`forms-status-${kind.toLowerCase()}`}
      style={[
        styles.badge,
        compact ? styles.sm : styles.md,
        { backgroundColor: tone.bg, borderColor: tone.border },
      ]}
    >
      <View style={[styles.dot, compact ? styles.dotSm : styles.dotMd, { backgroundColor: tone.dot }]} />
      <FormText color={tone.fg} style={[styles.label, compact ? styles.labelSm : styles.labelMd]}>
        {kind}
      </FormText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
  },
  sm: {
    height: 18,
    paddingHorizontal: 7,
    gap: 4,
  },
  md: {
    height: 22,
    paddingHorizontal: 9,
    gap: 5,
  },
  dot: {
    borderRadius: 99,
  },
  dotSm: {
    width: 5,
    height: 5,
  },
  dotMd: {
    width: 6,
    height: 6,
  },
  label: {
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  labelSm: {
    fontSize: 10,
    lineHeight: 12,
  },
  labelMd: {
    fontSize: 11,
    lineHeight: 13,
  },
});
