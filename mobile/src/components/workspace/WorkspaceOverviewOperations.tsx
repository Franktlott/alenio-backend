import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  useColorScheme,
  View,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronRight, FileText, Layers, Sparkles } from "lucide-react-native";
import Svg, { Circle } from "react-native-svg";
import { AppText } from "@/components/ui";
import {
  buildOperationsToolPresentations,
  chunkOperationsTools,
  operationsGridColumns,
  type OperationsToolActivation,
  type OperationsToolMetric,
  type OperationsToolMetricTone,
  type OperationsToolPresentation,
  type OperationsToolId,
} from "@/lib/workspace-overview-operations";
import { colors, elevation, tones } from "@/theme";
import { workspaceColors, workspaceColorsFor } from "./workspace-colors";
import { overviewChrome, overviewType } from "./workspace-ui";

const RING_SIZE = 52;
const RING_STROKE = 4;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = RING_CENTER - RING_STROKE / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

type ToneColors = {
  arc: string;
  track: string;
  value: string;
};

function toneColors(tone: OperationsToolMetricTone, isDark: boolean): ToneColors {
  const theme = workspaceColorsFor(isDark);
  switch (tone) {
    case "success":
      return {
        arc: theme.success,
        track: isDark ? "#1F3A30" : "#E0EEE7",
        value: isDark ? theme.success : tones.success.fg,
      };
    case "attention":
      return {
        arc: isDark ? "#F1C47B" : colors.warning,
        track: isDark ? "#3A2E18" : "#F5EBD7",
        value: isDark ? "#F1C47B" : tones.warning.fg,
      };
    case "danger":
      return {
        arc: isDark ? theme.overdue : colors.error,
        track: isDark ? "#3A1F24" : "#F8E4E4",
        value: theme.overdue,
      };
    case "progress":
      return {
        arc: theme.accent,
        track: theme.soft,
        value: theme.ink,
      };
    case "neutral":
    default:
      return {
        arc: theme.track,
        track: theme.soft,
        value: theme.secondary,
      };
  }
}

function OperationMetric({
  tool,
  divided,
  compactLabel,
  isDark,
  onPress,
}: {
  tool: OperationsToolPresentation;
  divided: boolean;
  compactLabel: boolean;
  isDark: boolean;
  onPress?: () => void;
}) {
  const theme = workspaceColorsFor(isDark);
  const [pressed, setPressed] = useState(false);
  const tones = toneColors(tool.tone, isDark);
  const fraction = tool.ringFraction;
  const loading = tool.state === "loading";
  const formsLauncher = tool.id === "forms" && tool.state === "unavailable" && Boolean(onPress);
  const content = (
    <>
      <View style={styles.ring}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} style={StyleSheet.absoluteFill}>
          <Circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            fill="none"
            stroke={tones.track}
            strokeWidth={RING_STROKE}
          />
          {fraction != null && fraction > 0 ? (
            <Circle
              cx={RING_CENTER}
              cy={RING_CENTER}
              r={RING_RADIUS}
              fill="none"
              stroke={tones.arc}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={fraction < 1 ? [RING_LENGTH, RING_LENGTH] : undefined}
              strokeDashoffset={RING_LENGTH * (1 - fraction)}
              transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
            />
          ) : null}
        </Svg>
        {loading ? (
          <ActivityIndicator size="small" color={theme.accent} />
        ) : formsLauncher ? (
          <FileText size={20} color={theme.accent} strokeWidth={2} />
        ) : (
          <AppText
            variant="rowTitle"
            color={tones.value}
            style={styles.value}
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.2}
          >
            {tool.displayValue}
          </AppText>
        )}
      </View>
      <AppText
        variant="rowTitle"
        color={theme.ink}
        style={styles.label}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {compactLabel ? tool.shortLabel : tool.label}
      </AppText>
    </>
  );

  const a11y = formsLauncher ? `Open ${tool.accessibilityLabel}` : `${tool.accessibilityLabel}, ${tool.spokenValue}`;

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={a11y}
        onPress={onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={[
          styles.metric,
          divided && [styles.metricDivider, { borderStartColor: theme.border }],
          pressed && styles.metricPressed,
        ]}
        testID={`workspace-overview-operation-${tool.id}`}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View
      accessible
      accessibilityLabel={a11y}
      style={[styles.metric, divided && [styles.metricDivider, { borderStartColor: theme.border }]]}
      testID={`workspace-overview-operation-${tool.id}`}
    >
      {content}
    </View>
  );
}

/** NativeWind drops Pressable style callbacks — keep row styles static. */
function ManageToolsLink({ onPress, color }: { onPress: () => void; color: string }) {
  const [pressed, setPressed] = useState(false);
  const style = StyleSheet.flatten<ViewStyle>([
    styles.manage,
    pressed ? styles.managePressed : null,
  ]);
  return (
    <Pressable
      style={style}
      accessibilityRole="button"
      accessibilityLabel="Manage tools"
      hitSlop={8}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      testID="workspace-overview-operations-manage"
    >
      <AppText variant="meta" color={color} style={styles.manageLabel} numberOfLines={1}>
        Manage Tools
      </AppText>
      <View style={styles.manageChevron} pointerEvents="none">
        <ChevronRight size={14} color={color} strokeWidth={2.2} />
      </View>
    </Pressable>
  );
}

export type WorkspaceOverviewOperationsProps = {
  wide?: boolean;
  /**
   * Workspace activation / order for Manage Tools.
   * Defaults to none activated — Coming Soon until tools are released and enabled.
   */
  activations?: readonly OperationsToolActivation[];
  /** Live metrics keyed by tool; never simulated placeholders. */
  metrics?: readonly OperationsToolMetric[];
  /**
   * Workspace owners / leaders who may manage tool activation.
   * Defaults to visible for layout continuity; wire false for non-managers.
   */
  canManageTools?: boolean;
  /** Future Manage Tools surface — no backend in Stage 3. */
  onManageTools?: () => void;
  /** Opens the corresponding operational tool experience. */
  onOpenTool?: (toolId: OperationsToolId) => void;
};

export function WorkspaceOverviewOperations({
  wide = false,
  activations = [],
  metrics = [],
  canManageTools = true,
  onManageTools,
  onOpenTool,
}: WorkspaceOverviewOperationsProps) {
  const [width, setWidth] = useState(0);
  const isDark = useColorScheme() === "dark";
  const theme = workspaceColorsFor(isDark);
  const tools = useMemo(
    () => buildOperationsToolPresentations(activations, metrics),
    [activations, metrics],
  );
  const columns = operationsGridColumns(Math.max(0, width - 20), wide);
  const rows = chunkOperationsTools(tools, columns);
  const compactLabel = width > 0 && width / Math.max(columns, 1) < 88;
  const showComingSoon = tools.length === 0;

  return (
    <View
      style={[
        styles.card,
        wide && styles.cardWide,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      testID="workspace-overview-operations"
    >
      <LinearGradient
        colors={theme.header}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.header, { borderBottomColor: theme.border }]}
      >
        <View style={[styles.headerIcon, { backgroundColor: theme.control, borderColor: theme.border }]}>
          <Layers size={overviewChrome.headerGlyph} color={theme.accent} strokeWidth={2} />
        </View>
        <View style={styles.headerCopy}>
          <AppText
            variant="sectionTitle"
            accessibilityRole="header"
            color={theme.ink}
            style={styles.title}
          >
            Operations Tools
          </AppText>
          <AppText
            variant="meta"
            color={theme.secondary}
            style={styles.subtitle}
          >
            Operational performance at a glance.
          </AppText>
        </View>
        {canManageTools ? (
          <ManageToolsLink color={theme.accent} onPress={() => onManageTools?.()} />
        ) : null}
      </LinearGradient>

      {showComingSoon ? (
        <View style={styles.comingSoon} testID="workspace-overview-operations-coming-soon">
          <View style={[styles.comingSoonIcon, { backgroundColor: theme.soft, borderColor: theme.border }]}>
            <Sparkles size={15} color={theme.accent} strokeWidth={2} />
          </View>
          <View style={styles.comingSoonCopy}>
            <AppText
              variant="rowTitle"
              color={theme.ink}
              style={styles.comingSoonTitle}
            >
              No active tools
            </AppText>
            <AppText
              variant="supporting"
              color={theme.secondary}
              style={styles.comingSoonBody}
            >
              Operational tools will appear here when activated for your workspace.
            </AppText>
          </View>
        </View>
      ) : (
        <View style={[styles.grid, wide && styles.gridWide]}>
          {rows.map((row, rowIndex) => (
            <View
              key={`ops-row-${rowIndex}`}
              style={[styles.row, rowIndex > 0 && [styles.rowSpaced, { borderTopColor: theme.border }]]}
            >
              {row.map((tool, index) => (
                <OperationMetric
                  key={tool.id}
                  tool={tool}
                  divided={index > 0}
                  compactLabel={compactLabel}
                  isDark={isDark}
                  onPress={onOpenTool ? () => onOpenTool(tool.id) : undefined}
                />
              ))}
              {/* Keep even distribution when a short final row has fewer tools. */}
              {row.length < columns
                ? Array.from({ length: columns - row.length }, (_, spacer) => (
                    <View key={`spacer-${spacer}`} style={styles.metric} />
                  ))
                : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...elevation.card,
    borderRadius: overviewChrome.cardRadius,
    overflow: "hidden",
    paddingBottom: 6,
  },
  cardWide: {
    paddingBottom: 8,
  },
  header: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: overviewChrome.headerPadH,
    paddingVertical: overviewChrome.headerPadV,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  title: {
    ...overviewType.heading,
  },
  subtitle: {
    ...overviewType.meta,
  },
  manage: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    flexGrow: 0,
    flexShrink: 0,
    alignSelf: "center",
    minHeight: overviewChrome.touchMin,
    paddingStart: 4,
  },
  managePressed: {
    opacity: overviewChrome.pressedOpacity,
  },
  manageLabel: {
    flexGrow: 0,
    flexShrink: 0,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },
  manageChevron: {
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  grid: {
    paddingHorizontal: overviewChrome.headerPadH,
    paddingTop: 8,
    paddingBottom: 4,
    gap: 0,
  },
  gridWide: {
    paddingTop: 9,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  rowSpaced: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  metric: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 3,
  },
  metricDivider: {
    borderStartWidth: StyleSheet.hairlineWidth,
  },
  metricPressed: {
    opacity: overviewChrome.pressedOpacity,
  },
  ring: {
    width: RING_SIZE,
    maxWidth: "100%",
    height: RING_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  headerIcon: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: overviewChrome.cardBorderWidth,
  },
  label: {
    ...overviewType.meta,
    fontWeight: "500",
    textAlign: "center",
    maxWidth: "100%",
  },
  value: {
    ...overviewType.metric,
    fontVariant: [...overviewType.metric.fontVariant],
    maxWidth: "78%",
    textAlign: "center",
  },
  comingSoon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: overviewChrome.bodyPad,
    paddingVertical: 14,
  },
  comingSoonIcon: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: overviewChrome.cardBorderWidth,
  },
  comingSoonCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  comingSoonTitle: {
    ...overviewType.rowTitle,
    fontWeight: "600",
    letterSpacing: -0.15,
  },
  comingSoonBody: {
    ...overviewType.supporting,
  },
});
