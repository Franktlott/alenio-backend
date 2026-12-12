import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { colors } from "@/theme";

const WORKSPACE_INACTIVE_INK = "#697586";

export type SegmentOption<K extends string> = {
  key: K;
  label: string;
  Icon?: LucideIcon;
  /** Red count shown while the segment is not selected. */
  badge?: number;
};

/**
 * View switcher.
 * - quiet: soft gray track, white selected pill, ink label
 * - brand: floating white track, solid brand selected pill (My Network mock)
 * - workspace: flat page tabs with an underline
 */
export function SegmentedControl<K extends string>({
  options,
  value,
  onChange,
  style,
  testID,
  testIDPrefix,
  variant = "quiet",
  compact = false,
  fit,
}: {
  options: SegmentOption<K>[];
  value: K;
  onChange: (key: K) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Each segment gets `${testIDPrefix}-${key}`. */
  testIDPrefix?: string;
  variant?: "quiet" | "brand" | "workspace";
  /** Content-width tabs for use inside a horizontal ScrollView. */
  compact?: boolean;
  /** Keep tabs inside their track, with an optional two-column layout. */
  fit?: "single-row" | "two-row";
}) {
  const brand = variant === "brand";
  const workspace = variant === "workspace";
  return (
    <View
      style={[
        styles.track,
        compact ? styles.trackCompact : null,
        brand ? styles.trackBrand : null,
        workspace ? styles.trackWorkspace : null,
        fit ? styles.trackFit : null,
        fit === "two-row" ? styles.trackWrap : null,
        style,
      ]}
      testID={testID}
      accessibilityRole="tablist"
    >
      {options.map(({ key, label, Icon, badge = 0 }) => {
        const selected = value === key;
        const showBadge = badge > 0 && !selected;
        const iconInk = workspace
          ? (selected ? colors.brand : WORKSPACE_INACTIVE_INK)
          : brand
            ? (selected ? "#FFFFFF" : colors.brand)
            : (selected ? colors.textPrimary : colors.textMuted);
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            style={[
              styles.tab,
              compact ? styles.tabCompact : null,
              fit ? styles.tabFit : null,
              fit === "two-row" ? styles.tabHalf : null,
              selected && !workspace
                ? brand
                  ? styles.tabSelectedBrand
                  : styles.tabSelected
                : null,
            ]}
            testID={testIDPrefix ? `${testIDPrefix}-${key}` : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={showBadge ? `${label}, ${badge} new` : label}
          >
            {Icon ? (
              <Icon size={14} color={iconInk} strokeWidth={selected ? 2.4 : 2.1} />
            ) : null}
            <Text
              style={[
                styles.label,
                fit ? styles.labelFit : null,
                brand ? styles.labelBrand : null,
                selected
                  ? brand
                    ? styles.labelSelectedBrand
                    : styles.labelSelected
                  : null,
                workspace ? (selected ? styles.labelSelectedWorkspace : styles.labelWorkspace) : null,
              ]}
              numberOfLines={fit === "two-row" ? undefined : 1}
            >
              {label}
            </Text>
            {showBadge ? (
              <View
                style={[styles.badge, fit ? styles.badgeFit : null]}
                testID={
                  testIDPrefix ? `${testIDPrefix}-${key}-badge` : undefined
                }
              >
                <Text style={styles.badgeText}>
                  {badge > 9 ? "9+" : String(badge)}
                </Text>
              </View>
            ) : null}
            {workspace && selected ? (
              <View pointerEvents="none" style={styles.workspaceUnderline} />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 40,
    padding: 3,
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "stretch",
    overflow: "hidden",
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  trackBrand: {
    height: 48,
    padding: 4,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderColor: "rgba(15, 23, 42, 0.06)",
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  trackWorkspace: {
    backgroundColor: colors.surface,
    borderRadius: 0,
    borderColor: "transparent",
    borderBottomColor: colors.borderStrong,
  },
  trackCompact: {
    alignSelf: "flex-start",
  },
  trackFit: {
    height: "auto",
  },
  trackWrap: {
    flexWrap: "wrap",
    rowGap: 3,
  },
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 9,
    paddingHorizontal: 2,
  },
  tabCompact: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: "auto",
    minWidth: 94,
    paddingHorizontal: 10,
  },
  tabFit: {
    minWidth: 0,
    minHeight: 34,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  tabHalf: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: "50%",
  },
  tabSelected: {
    backgroundColor: colors.surface,
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  tabSelectedBrand: {
    borderRadius: 999,
    backgroundColor: colors.brand,
    shadowColor: "#4C1D95",
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  workspaceUnderline: {
    position: "absolute",
    bottom: -3,
    left: 12,
    right: 12,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.brand,
  },
  label: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "600",
    letterSpacing: -0.1,
    color: colors.textMuted,
    textAlign: "center",
  },
  labelBrand: {
    color: colors.brand,
    fontWeight: "700",
  },
  labelFit: {
    flexShrink: 1,
    minWidth: 0,
    textAlign: "center",
  },
  labelSelected: {
    fontWeight: "700",
    color: colors.textPrimary,
  },
  labelSelectedBrand: {
    fontWeight: "700",
    color: "#FFFFFF",
  },
  labelWorkspace: { color: WORKSPACE_INACTIVE_INK },
  labelSelectedWorkspace: { color: "#17152B" },
  badge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.error,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
    lineHeight: 11,
  },
  badgeFit: {
    height: "auto",
    minHeight: 16,
  },
});
