import { useRef, useState, type ComponentProps, type ComponentType } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { ClipboardCheck, ListChecks, Newspaper, ShieldCheck, Target } from "lucide-react-native";
import Svg, { Circle } from "react-native-svg";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import { AppText, Card } from "@/components/ui";
import type { BriefingTaskProgress } from "@/lib/workspace-briefing";
import { colors, palette, tones } from "@/theme";
import { overviewType } from "./workspace-ui";

type Progress = { value: number; requirement: number | null };
type RingStatus = { label: string; tone?: "success" | "danger" };

type DevelopmentProps = {
  compact?: boolean;
  dense?: boolean;
  goals?: Progress;
  checkIns?: { value: number; requirement: number };
  checkInsRequired: boolean;
  checkInScope: "team" | "personal";
  onGoals?: () => void;
  onCheckIns: () => void;
};

type AppsProps = {
  compact?: boolean;
  dense?: boolean;
  tasks?: BriefingTaskProgress;
  onTasks?: () => void;
};

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const APP_GAP = 10;
const APP_GUTTER = 14;
const APP_COLUMNS = 3;

function PulseRing({
  id, label, Icon, color, progress, description, status, onPress, appTileWidth, compact, dense,
}: {
  id: string;
  label: string;
  Icon: ComponentType<ComponentProps<typeof CheckInIcon>>;
  color: string;
  progress?: Progress;
  description: string;
  status: RingStatus;
  onPress?: () => void;
  appTileWidth?: number;
  compact?: boolean;
  dense?: boolean;
}) {
  const { value, requirement } = progress ?? {};
  const fraction = value != null && requirement ? Math.min(1, value / requirement) : 0;
  const display = value == null ? "—" : requirement == null ? String(value) : `${value}/${requirement}`;
  const disabled = !onPress;
  const ink = disabled ? palette.inkMuted : color;
  const track = disabled ? "#E5E7EB" : id === "goals" ? palette.lilacSoft : palette.rowDivider;
  const statusTone = status.tone ? tones[status.tone] : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={`${label}: ${description}`}
      disabled={disabled}
      onPress={onPress}
      testID={`workspace-overview-${appTileWidth === undefined ? "development" : "apps"}-${id}`}
      style={[styles.tile, compact && styles.tileCompact, dense && styles.tileDense, appTileWidth === undefined ? null : { flex: 0, width: appTileWidth }]}
    >
      <View style={[styles.dial, compact && styles.dialCompact, dense && styles.dialDense]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
          <Circle cx={50} cy={50} r={RADIUS} fill="none" stroke={track} strokeWidth={9} />
          {fraction > 0 ? (
            <Circle
              cx={50}
              cy={50}
              r={RADIUS}
              fill="none"
              stroke={ink}
              strokeWidth={9}
              strokeLinecap="round"
              strokeDasharray={[CIRCUMFERENCE, CIRCUMFERENCE]}
              strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
              transform="rotate(-90 50 50)"
            />
          ) : null}
        </Svg>
        <View style={styles.dialCenter}>
          <AppText
            variant="rowTitle"
            color={disabled ? palette.inkMuted : undefined}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[overviewType.rowTitle, styles.value, dense && styles.valueDense]}
          >
            {display}
          </AppText>
        </View>
      </View>
      <View style={[styles.tileCopy, compact && styles.tileCopyCompact, dense && styles.tileCopyDense]}>
        <View style={[styles.caption, dense && styles.tileLineDense]}>
          {dense ? null : <Icon color={ink} size={13} strokeWidth={2.2} />}
          <AppText
            variant="meta"
            color={disabled ? palette.inkMuted : palette.ink}
            style={[styles.label, dense && styles.textDense]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {label}
          </AppText>
        </View>
        <View style={[styles.status, dense && styles.tileLineDense]}>
          {statusTone && !dense ? <View style={[styles.statusDot, { backgroundColor: statusTone.dot }]} /> : null}
          <AppText
            variant="meta"
            color={statusTone?.fg ?? (disabled ? palette.inkMuted : palette.inkSecondary)}
            style={[styles.statusLabel, dense && styles.textDense]}
          >
            {status.label}
          </AppText>
        </View>
      </View>
    </Pressable>
  );
}

export function WorkspaceOverviewDevelopmentMetrics({
  compact, dense, goals, checkIns, checkInsRequired, checkInScope, onGoals, onCheckIns,
}: DevelopmentProps) {
  const missingGoals = goals?.requirement != null ? Math.max(0, goals.requirement - goals.value) : undefined;
  const goalStatus: RingStatus = !goals ? { label: "No data" }
    : missingGoals == null ? { label: "No minimum" }
      : missingGoals > 0 ? { label: `${missingGoals} left`, tone: "danger" }
        : { label: "Met", tone: "success" };
  const overdueCheckIns = checkIns ? checkIns.requirement - checkIns.value : undefined;
  const checkInStatus: RingStatus = overdueCheckIns == null ? { label: checkInsRequired ? "No data" : "Not required" }
    : overdueCheckIns > 0
      ? { label: checkInScope === "team" ? `${overdueCheckIns} overdue` : "Overdue", tone: "danger" }
      : { label: "Current", tone: "success" };
  const goalDescription = goals
    ? `${goals.value} active, ${goals.requirement == null ? "no minimum required" : `${goals.requirement} required, ${missingGoals ? "below requirement" : "requirement met"}`}`
    : "Progress unavailable";
  const checkInDescription = checkIns
    ? checkInScope === "team"
      ? `${checkIns.value} of ${checkIns.requirement} members current`
      : checkIns.value > 0 ? "Your check-in is current" : "Your check-in is overdue"
    : checkInsRequired ? "No check-in progress available" : "Check-ins not required";
  return (
    <View style={[styles.rings, compact && styles.ringsCompact]}>
      <PulseRing compact={compact} dense={dense} id="goals" label="Goals" Icon={Target} color={palette.violet} progress={goals} description={goalDescription} status={goalStatus} onPress={onGoals} />
      <PulseRing compact={compact} dense={dense} id="check-ins" label="Check-ins" Icon={CheckInIcon} color={tones.success.dot} progress={checkIns} description={checkInDescription} status={checkInStatus} onPress={onCheckIns} />
    </View>
  );
}

export function WorkspaceOverviewApps({ compact, dense, tasks, onTasks }: AppsProps) {
  const [viewportWidth, setViewportWidth] = useState(0);
  const [activePage, setActivePage] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const tileWidth = viewportWidth
    ? Math.max(0, Math.floor((viewportWidth - APP_GUTTER * 2 - APP_GAP * (APP_COLUMNS - 1)) / APP_COLUMNS))
    : 96;
  const remainingTasks = tasks ? tasks.requirement - tasks.value : 0;
  const taskStatus: RingStatus = !tasks ? { label: "No total" }
      : tasks.requirement === 0 ? { label: "No tasks" }
        : tasks.overdue > 0 ? { label: `${tasks.overdue} overdue`, tone: "danger" }
          : remainingTasks > 0 ? { label: `${remainingTasks} left` }
            : { label: "Done", tone: "success" };
  const apps: ComponentProps<typeof PulseRing>[] = [];
  if (onTasks) apps.push({
    id: "tasks",
    label: "Tasks",
    Icon: ListChecks,
    color: tones.info.dot,
    progress: tasks,
    description: tasks ? `${tasks.value} of ${tasks.requirement} complete. ${taskStatus.label}` : "Task totals unavailable",
    status: taskStatus,
    onPress: onTasks,
  });
  apps.push(
    { id: "ehaccp", label: "eHACCP", Icon: ShieldCheck, color: palette.inkMuted, description: "Coming soon", status: { label: "Coming soon" } },
    { id: "briefing", label: "Briefing", Icon: Newspaper, color: palette.inkMuted, description: "Coming soon", status: { label: "Coming soon" } },
  );
  if (__DEV__) apps.push({
    id: "sample-audits",
    label: "Audits",
    Icon: ClipboardCheck,
    color: palette.inkMuted,
    description: "Sample app",
    status: { label: "Sample app" },
  });
  const pageCount = Math.ceil(apps.length / APP_COLUMNS);
  const currentPage = Math.min(activePage, pageCount - 1);
  const pages = Array.from({ length: pageCount }, (_, index) =>
    apps.slice(index * APP_COLUMNS, (index + 1) * APP_COLUMNS),
  );

  return (
    <Card padded={false} style={styles.card} testID="workspace-overview-apps">
      <AppText accessibilityRole="header" variant="sectionTitle" style={[styles.appsHeading, compact && styles.appsHeadingCompact]}>
        Operations
      </AppText>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        directionalLockEnabled
        scrollEnabled={pageCount > 1}
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          if (width === viewportWidth) return;
          setViewportWidth(width);
          setActivePage(0);
          scrollRef.current?.scrollTo({ x: 0, animated: false });
        }}
        onScroll={({ nativeEvent }) => {
          const width = nativeEvent.layoutMeasurement.width;
          if (width > 0) {
            setActivePage(Math.max(0, Math.min(pageCount - 1, Math.round(nativeEvent.contentOffset.x / width))));
          }
        }}
        scrollEventThrottle={16}
        testID="workspace-overview-apps-scroll"
      >
        {pages.map((page) => (
          <View key={page[0]?.id} style={[styles.appsPage, compact && styles.appsPageCompact, { width: viewportWidth || undefined }]}>
            {page.map((app) => <PulseRing key={app.id} {...app} compact={compact} dense={dense} appTileWidth={tileWidth} />)}
          </View>
        ))}
      </ScrollView>
      {pageCount > 1 ? (
        <View style={[styles.pageFooter, compact && styles.pageFooterCompact]} testID="workspace-overview-apps-pages">
          <View style={styles.pager}>
            {pages.map((page, index) => {
              const selected = currentPage === index;
              return (
                <Pressable
                  key={page[0]?.id}
                  style={styles.pageDotButton}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Applications page ${index + 1} of ${pageCount}`}
                  onPress={() => scrollRef.current?.scrollTo({ x: index * viewportWidth, animated: true })}
                  testID={`workspace-overview-apps-page-${index + 1}`}
                >
                  <View style={[styles.pageDot, selected && styles.pageDotActive]} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16 },
  appsHeading: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  appsHeadingCompact: { paddingTop: 8, paddingBottom: 4 },
  appsPage: {
    flexDirection: "row", gap: APP_GAP, paddingHorizontal: APP_GUTTER, paddingBottom: 8,
  },
  appsPageCompact: { paddingBottom: 4 },
  pageFooter: { alignItems: "center", paddingBottom: 8 },
  pageFooterCompact: { paddingBottom: 5 },
  pager: {
    flexDirection: "row", alignItems: "center", borderRadius: 999,
    paddingHorizontal: 4, backgroundColor: colors.surfaceTint,
  },
  pageDotButton: { width: 17, minHeight: 22, alignItems: "center", justifyContent: "center" },
  pageDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.inkMuted },
  pageDotActive: { width: 12, backgroundColor: palette.violet },
  rings: { flexDirection: "row", gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  ringsCompact: { paddingBottom: 8 },
  tile: { flex: 1, minWidth: 0, minHeight: 44, alignItems: "center", gap: 4 },
  tileCompact: { gap: 2 },
  tileDense: { flexDirection: "row", gap: 5 },
  tileCopy: { width: "100%", gap: 4 },
  tileCopyCompact: { gap: 2 },
  tileCopyDense: { flex: 1, minWidth: 0, width: "auto", gap: 0 },
  // A percentage width plus aspectRatio can reserve the full tile width as height.
  dial: { width: 64, height: 64, maxWidth: "100%", marginBottom: 4 },
  dialCompact: { width: 44, height: 44, marginBottom: 1 },
  dialDense: { width: 30, height: 30, marginBottom: 0 },
  dialCenter: { ...StyleSheet.absoluteFill, justifyContent: "center", alignItems: "center", paddingHorizontal: "16%" },
  value: { width: "100%", textAlign: "center", fontVariant: ["tabular-nums"] },
  valueDense: { fontSize: 10, lineHeight: 13 },
  caption: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3 },
  label: { flexShrink: 1, textAlign: "center" },
  status: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, width: "100%" },
  statusLabel: { flexShrink: 1, fontSize: 10, lineHeight: 13, textAlign: "center" },
  tileLineDense: { justifyContent: "flex-start" },
  textDense: { textAlign: "left" },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
});
