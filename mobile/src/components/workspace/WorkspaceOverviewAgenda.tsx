import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useColorScheme,
  View,
  type RefreshControlProps,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { CalendarDays, ChevronLeft, ChevronRight, FileText, ListChecks, Plus } from "lucide-react-native";
import Svg, { Circle } from "react-native-svg";
import { WorkspaceTaskKindIcon } from "@/components/schedule/ScheduleKindIcon";
import { AppText } from "@/components/ui";
import { datedItemLocalIso, holidayLocalIso } from "@/lib/calendar-month-view";
import { formatEventTimeRange } from "@/lib/format-event-time";
import { isNotOpenYet, opensLabel } from "@/lib/form-schedule";
import type { FormOccurrence } from "@/lib/forms";
import type { Task } from "@/lib/types";
import {
  operationsAgendaCarryOverOverdue,
  operationsAgendaExecution,
  operationsWeekStart,
  workspaceAgendaWeek,
  type OperationsAgendaItem,
} from "@/lib/workspace-overview-agenda";
import { resolveWorkspaceWeekStartsOn } from "@/lib/workspace-week-start";
import { elevation } from "@/theme";
import { workspaceColors, workspaceSelection, type WorkspaceColors } from "./workspace-colors";
import { overviewChrome, overviewType } from "./workspace-ui";
import { toLocalIso } from "./workspace-utils";

const dayLabel = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
});
const shortWeekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const fullWeekday = new Intl.DateTimeFormat("en-US", { weekday: "long" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

const EXECUTION_R = 15;
const EXECUTION_RING_LENGTH = 2 * Math.PI * EXECUTION_R;

export type WorkspaceOverviewAgendaProps = {
  tasks: Task[];
  date: Date;
  status: "loading" | "error" | "ready";
  fill?: boolean;
  refreshControl?: ReactElement<RefreshControlProps>;
  onOpenTask: (task: Task) => void;
  /** Scheduled forms and checklists for the visible weeks; each occurrence is one execution item. */
  formOccurrences?: FormOccurrence[];
  /** Opens the real completion screen for a scheduled occurrence. */
  onOpenOccurrence?: (occurrence: FormOccurrence) => void;
  /** Create a workspace operational task for the selected day. */
  onCreateTask?: (iso: string) => void;
  canCreateTask?: boolean;
  /** Fired when the visible week changes so completed tasks can reload. */
  onWeekChange?: (weekStart: Date) => void;
  /** 0 = Sunday, 1 = Monday. Defaults to Sunday. */
  weekStartsOn?: number | null;
};

export function WorkspaceOverviewAgenda({
  tasks,
  date,
  status,
  fill = false,
  refreshControl,
  onOpenTask,
  formOccurrences,
  onOpenOccurrence,
  onCreateTask,
  canCreateTask = false,
  onWeekChange,
  weekStartsOn,
}: WorkspaceOverviewAgendaProps) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const theme = workspaceColors[scheme];
  const styles = agendaStyles[scheme];
  const todayIso = toLocalIso(date);
  const weekStartDay = resolveWorkspaceWeekStartsOn(weekStartsOn);
  const scrollRef = useRef<ScrollView>(null);
  const [picked, setPicked] = useState<{ todayIso: string; iso: string }>();
  const [pressedTaskId, setPressedTaskId] = useState<string | null>(null);
  const activeIso = picked?.todayIso === todayIso ? picked.iso : todayIso;
  const weekOf = useMemo(() => new Date(`${activeIso}T12:00:00`), [activeIso]);
  const week = useMemo(
    () => workspaceAgendaWeek(tasks, date, weekOf, weekStartDay, formOccurrences),
    [tasks, date, weekOf, weekStartDay, formOccurrences],
  );
  const active =
    week.find((day) => day.iso === activeIso) ??
    week[Math.min(Math.max((weekOf.getDay() - weekStartDay + 7) % 7, 0), 6)]!;
  const viewingToday = active.iso === todayIso;
  const weekStartIso = week[0]
    ? holidayLocalIso(week[0].date)
    : toLocalIso(operationsWeekStart(date, weekStartDay));

  const dayItems = useMemo(
    () => [...active.overdue, ...active.inProgress, ...active.upcoming, ...active.completed],
    [active],
  );
  const carryOverOverdue = useMemo(
    () => (viewingToday ? operationsAgendaCarryOverOverdue(tasks, date, todayIso, formOccurrences) : []),
    [viewingToday, tasks, date, todayIso, formOccurrences],
  );
  const previousOverdue = useMemo(() => {
    if (!carryOverOverdue.length) return [] as OperationsAgendaItem[];
    const dayIds = new Set(dayItems.map((item) => item.id));
    return carryOverOverdue.filter((item) => !dayIds.has(item.id));
  }, [carryOverOverdue, dayItems]);

  // Execution uses scheduled-for-day only — previous-day overdue never inflate % .
  const execution = operationsAgendaExecution(active.completed.length, active.count);

  useEffect(() => {
    onWeekChange?.(operationsWeekStart(weekOf, weekStartDay));
  }, [onWeekChange, weekOf, weekStartDay, weekStartIso]);

  const selectDay = (iso: string) => {
    if (iso !== activeIso) scrollRef.current?.scrollTo({ y: 0, animated: false });
    setPicked({ todayIso, iso });
  };

  const shiftWeek = (direction: -1 | 1) => {
    const next = new Date(weekOf.getFullYear(), weekOf.getMonth(), weekOf.getDate() + direction * 7, 12);
    selectDay(toLocalIso(next));
  };

  const goToday = () => selectDay(todayIso);

  const emptyTitle = viewingToday
    ? "Nothing scheduled today"
    : `Nothing scheduled for ${fullWeekday.format(active.date)}`;
  const emptyBody = viewingToday
    ? "No operational activities are scheduled for this day."
    : `No operational activities are scheduled for ${fullWeekday.format(active.date)}.`;

  const renderRow = (item: OperationsAgendaItem, index: number) => {
    const done = item.status === "Done";
    const overdue = item.status === "Overdue";
    const dueIso = datedItemLocalIso(item.at);
    const time = item.timed ? formatEventTimeRange(item.at) : null;
    const dueDay = dueIso !== active.iso ? shortDate.format(new Date(`${dueIso}T12:00:00`)) : null;
    const deadline = [dueDay, time].filter(Boolean).join(" · ") || (done ? null : "No set time");
    const { completed, total } = item.progress;
    const progress = !done && !overdue && completed > 0 ? `${completed} of ${total} steps` : null;
    const scheduled = item.source === "workspace_task" ? null : item.occurrence;
    const kindLabel = scheduled
      ? [
        scheduled.kind === "checklist" ? "Checklist" : "Form",
        scheduled.scheduleName,
        scheduled.assignedTo ?? (scheduled.completionMode === "INDIVIDUAL" ? "Each person" : "Anyone"),
      ].filter(Boolean).join(" · ")
      : "Workspace task · Anyone";
    const doneLabel = scheduled?.status === "COMPLETED_LATE" ? "Done late" : "Done";
    const Icon = scheduled ? (scheduled.kind === "checklist" ? ListChecks : FileText) : null;
    // Work that hasn't opened yet is dimmed and says when it opens; nothing else calls attention to it.
    const notOpen = Boolean(scheduled && !done && isNotOpenYet(scheduled.windowStart));
    const opens = notOpen && scheduled ? opensLabel(scheduled.windowStart).replace(" today at ", " ").replace(" at ", " ") : null;
    return (
      <Pressable
        key={item.id}
        // Keep layout in a static style; NativeWind interop can drop callback styles.
        style={[styles.row, index > 0 && styles.rowDivider, pressedTaskId === item.id && styles.rowPressed, notOpen && styles.rowNotOpen]}
        accessibilityRole="button"
        accessibilityLabel={[item.title, kindLabel, opens ?? deadline, progress, item.status]
          .filter(Boolean)
          .join(", ")}
        onPressIn={() => setPressedTaskId(item.id)}
        onPressOut={() => setPressedTaskId(null)}
        onPress={() => (item.source === "workspace_task" ? onOpenTask(item.task) : onOpenOccurrence?.(item.occurrence))}
        testID={`workspace-agenda-task-${item.id}`}
      >
        <View style={styles.iconTile}>
          {Icon ? <Icon size={16} color={done ? theme.secondary : theme.accent} /> : <WorkspaceTaskKindIcon size={16} color={done ? theme.secondary : theme.accent} />}
        </View>
        <View style={styles.copy}>
          <AppText
            variant="rowTitle"
            color={done ? theme.secondary : theme.ink}
            style={styles.taskTitle}
            numberOfLines={2}
          >
            {item.title}
          </AppText>
          <AppText variant="meta" color={theme.secondary} style={styles.meta} numberOfLines={1}>
            {kindLabel}
          </AppText>
          {progress ? (
            <View style={styles.progress}>
              <AppText variant="meta" color={theme.secondary}>
                {progress}
              </AppText>
              <View style={styles.track}>
                <View style={[styles.trackFill, { width: `${(completed / total) * 100}%` }]} />
              </View>
            </View>
          ) : null}
        </View>
        {deadline || done || opens ? (
          <AppText variant="meta" color={overdue ? theme.overdue : theme.secondary} style={styles.deadline}>
            {done ? doneLabel : (opens ?? deadline)}
          </AppText>
        ) : null}
        <ChevronRight size={14} color={theme.secondary} />
      </Pressable>
    );
  };

  const ringStroke =
    execution.state === "complete"
      ? theme.success
      : execution.state === "partial"
        ? theme.accent
        : theme.track;
  const ringTrack = execution.state === "zero" ? theme.zeroTrack : theme.track;
  const ringLabel =
    execution.state === "empty" ? "—" : `${execution.percent}%`;
  const ringA11y =
    execution.state === "empty"
      ? "Daily execution, nothing scheduled"
      : `Daily execution, ${execution.completed} of ${execution.total} complete, ${execution.percent} percent`;

  const heading = (
    <View style={styles.headerSurface}>
      <LinearGradient
        colors={theme.header}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.header}
      >
        <View style={styles.headerTitle}>
          <View style={styles.headerIcon}>
            <CalendarDays size={overviewChrome.headerGlyph} color={theme.accent} />
          </View>
          <View style={styles.titleBlock}>
            <AppText
              variant="sectionTitle"
              accessibilityRole="header"
              color={theme.ink}
              style={styles.title}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              maxFontSizeMultiplier={1.15}
            >
              Workspace Agenda
            </AppText>
            <AppText variant="meta" color={theme.secondary} style={styles.meta} numberOfLines={1}>
              {dayLabel.format(active.date)}
            </AppText>
          </View>
        </View>

        <View style={styles.headerActions}>
          {status === "ready" ? (
            <View
              style={styles.execution}
              accessible
              accessibilityRole="progressbar"
              accessibilityValue={
                execution.percent == null
                  ? undefined
                  : { min: 0, max: 100, now: execution.percent }
              }
              accessibilityLabel={ringA11y}
              testID="workspace-agenda-daily-execution"
            >
              <View style={styles.executionRing}>
                <Svg width="100%" height="100%" viewBox="0 0 36 36" style={StyleSheet.absoluteFill}>
                  <Circle
                    cx={18}
                    cy={18}
                    r={EXECUTION_R}
                    fill="none"
                    stroke={ringTrack}
                    strokeWidth={3.5}
                  />
                  {execution.state === "partial" || execution.state === "complete" ? (
                    <Circle
                      cx={18}
                      cy={18}
                      r={EXECUTION_R}
                      fill="none"
                      stroke={ringStroke}
                      strokeWidth={3.5}
                      strokeLinecap="round"
                      strokeDasharray={
                        execution.state === "partial"
                          ? [EXECUTION_RING_LENGTH, EXECUTION_RING_LENGTH]
                          : undefined
                      }
                      strokeDashoffset={
                        execution.state === "partial"
                          ? EXECUTION_RING_LENGTH * (1 - execution.ratio)
                          : undefined
                      }
                      transform="rotate(-90 18 18)"
                    />
                  ) : null}
                </Svg>
                <AppText
                  variant="rowTitle"
                  color={execution.state === "complete" ? theme.successInk : theme.ink}
                  style={styles.executionPercent}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.2}
                >
                  {ringLabel}
                </AppText>
              </View>
              {execution.state !== "empty" ? (
                <AppText
                  variant="meta"
                  color={theme.secondary}
                  style={styles.executionCount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.3}
                >
                  {execution.completed}/{execution.total}
                </AppText>
              ) : null}
            </View>
          ) : null}

          {!viewingToday ? (
            <Pressable
              style={styles.todayBtn}
              onPress={goToday}
              accessibilityRole="button"
              accessibilityLabel="Go to today"
              testID="workspace-agenda-today"
            >
              <AppText
                variant="rowTitle"
                color={theme.accent}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                Today
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </LinearGradient>

      <View style={styles.weekRow}>
        <Pressable
          style={styles.navBtn}
          onPress={() => shiftWeek(-1)}
          accessibilityRole="button"
          accessibilityLabel="Previous week"
          testID="workspace-agenda-prev-week"
        >
          <ChevronLeft size={16} color={theme.plum} />
        </Pressable>
        <View style={styles.week}>
          {week.map((day) => {
            const selected = active.iso === day.iso;
            const hasItems = status === "ready" && day.count > 0;
            return (
              <Pressable
                key={day.iso}
                style={[styles.day, selected && styles.selectedDay]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${dayLabel.format(day.date)}${day.iso === todayIso ? ", today" : ""}${hasItems ? ", has operational tasks" : ""}`}
                onPress={() => selectDay(day.iso)}
                testID={`workspace-agenda-day-${day.iso}`}
              >
                {selected ? (
                  <LinearGradient
                    colors={workspaceSelection.gradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  />
                ) : null}
                <AppText
                  variant="meta"
                  style={styles.weekday}
                  color={selected ? workspaceSelection.secondary : theme.secondary}
                >
                  {shortWeekday.format(day.date)}
                </AppText>
                <AppText
                  variant="rowTitle"
                  style={styles.dayNumber}
                  color={selected ? workspaceSelection.ink : theme.ink}
                >
                  {day.date.getDate()}
                </AppText>
                <View
                  style={[styles.dot, hasItems && (selected ? styles.selectedDot : styles.activeDot)]}
                />
              </Pressable>
            );
          })}
        </View>
        <Pressable
          style={styles.navBtn}
          onPress={() => shiftWeek(1)}
          accessibilityRole="button"
          accessibilityLabel="Next week"
          testID="workspace-agenda-next-week"
        >
          <ChevronRight size={16} color={theme.plum} />
        </Pressable>
      </View>
    </View>
  );

  const showCreate = Boolean(canCreateTask && onCreateTask);

  const taskList = (
    <View style={styles.body}>
      {status !== "ready" ? (
        <View style={styles.state} accessibilityLiveRegion="polite" testID={`workspace-agenda-${status}`}>
          {status === "loading" ? <ActivityIndicator size="small" color={theme.accent} /> : null}
          <AppText variant="supporting" style={styles.copy} color={theme.secondary}>
            {status === "loading"
              ? "Loading workspace tasks…"
              : "Couldn’t load the agenda. Pull to refresh."}
          </AppText>
        </View>
      ) : (
        <View testID={previousOverdue.length || dayItems.length ? "workspace-agenda-task-list" : undefined}>
          {previousOverdue.length > 0 ? (
            <>
              <AppText
                variant="meta"
                color={theme.plum}
                style={styles.sectionLabel}
                accessibilityRole="header"
              >
                Overdue
              </AppText>
              {previousOverdue.map((item, index) => renderRow(item, index))}
            </>
          ) : null}
          {dayItems.length > 0 ? (
            <>
              {previousOverdue.length > 0 ? (
                <AppText
                  variant="meta"
                  color={theme.secondary}
                  style={[styles.sectionLabel, styles.sectionLabelSpaced]}
                  accessibilityRole="header"
                >
                  Scheduled
                </AppText>
              ) : null}
              {dayItems.map((item, index) => renderRow(item, index))}
            </>
          ) : (
            <View
              style={[styles.empty, previousOverdue.length > 0 && styles.emptyAfterOverdue]}
              testID="workspace-agenda-empty"
            >
              <View style={styles.emptyIcon}>
                <CalendarDays size={16} color={theme.plum} />
              </View>
              <View style={styles.emptyCopy}>
                <AppText variant="rowTitle" color={theme.ink} style={styles.emptyTitle}>
                  {emptyTitle}
                </AppText>
                <AppText variant="supporting" color={theme.secondary} style={styles.emptyBody}>
                  {emptyBody}
                </AppText>
              </View>
              {showCreate ? (
                <Pressable
                  style={styles.createBtn}
                  onPress={() => onCreateTask?.(active.iso)}
                  accessibilityRole="button"
                  accessibilityLabel="Create task"
                  testID="workspace-agenda-create-task"
                >
                  <Plus size={13} color={theme.accent} strokeWidth={2.6} />
                  <AppText variant="meta" color={theme.accent} style={styles.createLabel}>
                    Create Task
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
      )}
    </View>
  );

  return (
    <View style={[styles.card, fill && styles.fill]} testID="workspace-overview-agenda">
      {heading}
      {fill ? (
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          refreshControl={refreshControl}
          testID="workspace-agenda-scroll"
        >
          {taskList}
        </ScrollView>
      ) : (
        taskList
      )}
    </View>
  );
}

const createStyles = (theme: WorkspaceColors) => StyleSheet.create({
  card: {
    ...elevation.card,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderRadius: overviewChrome.cardRadius,
    overflow: "hidden",
  },
  fill: { flex: 1, minHeight: 0 },
  scroll: { flex: 1, minHeight: 0 },
  headerSurface: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: overviewChrome.headerPadH,
    paddingVertical: overviewChrome.headerPadV,
  },
  headerTitle: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: 8,
  },
  headerIcon: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.control,
    borderWidth: overviewChrome.cardBorderWidth,
    borderColor: theme.border,
  },
  titleBlock: { flex: 1, minWidth: 0, gap: 0 },
  title: { ...overviewType.heading, fontSize: 16 },
  meta: { ...overviewType.meta },
  copy: { flex: 1, minWidth: 0 },
  todayBtn: {
    minWidth: 52,
    minHeight: overviewChrome.touchMin,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: theme.control,
    borderWidth: overviewChrome.cardBorderWidth,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
  },
  weekRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: overviewChrome.headerPadH,
    paddingVertical: 4,
    backgroundColor: theme.neutral,
  },
  navBtn: {
    width: overviewChrome.touchMin,
    height: overviewChrome.touchMin,
    borderRadius: 10,
    backgroundColor: theme.control,
    alignItems: "center",
    justifyContent: "center",
  },
  week: { flex: 1, minWidth: 0, flexDirection: "row", gap: 2 },
  day: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingVertical: 4,
  },
  selectedDay: { backgroundColor: workspaceSelection.gradient[1], overflow: "hidden" },
  weekday: { fontSize: 10, lineHeight: 14, fontWeight: "400" },
  dayNumber: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 2 },
  activeDot: { backgroundColor: theme.plum },
  selectedDot: { backgroundColor: workspaceSelection.dot },
  body: { padding: overviewChrome.bodyPad, gap: 5 },
  execution: { flexDirection: "row", alignItems: "center", gap: 5 },
  executionRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.control,
    alignItems: "center",
    justifyContent: "center",
  },
  executionCount: {
    fontWeight: overviewChrome.metricWeight,
    fontVariant: ["tabular-nums"],
    fontSize: 11,
    lineHeight: 14,
    minWidth: 28,
  },
  executionPercent: {
    maxWidth: 28,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: overviewChrome.metricWeight,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
  },
  sectionLabel: {
    fontWeight: "600",
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.2,
    marginBottom: 2,
    textTransform: "uppercase",
  },
  sectionLabelSpaced: { marginTop: 10 },
  empty: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  emptyAfterOverdue: {
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.divider,
  },
  emptyIcon: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
    backgroundColor: theme.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCopy: { alignItems: "center", gap: 3, maxWidth: 280 },
  emptyTitle: { ...overviewType.rowTitle, fontWeight: "600", textAlign: "center" },
  emptyBody: { ...overviewType.supporting, textAlign: "center" },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
    minHeight: overviewChrome.touchMin,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.soft,
    borderWidth: overviewChrome.cardBorderWidth,
    borderColor: theme.border,
  },
  createLabel: { fontWeight: "600", fontSize: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 44,
    paddingVertical: 6,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.divider,
  },
  rowPressed: { opacity: overviewChrome.pressedOpacity },
  rowNotOpen: { opacity: 0.6 },
  iconTile: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
    backgroundColor: theme.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  taskTitle: { ...overviewType.rowTitle },
  deadline: {
    textAlign: "right",
    maxWidth: "30%",
    fontVariant: ["tabular-nums"],
    fontWeight: "500",
  },
  progress: { gap: 3, paddingTop: 2, paddingBottom: 3 },
  track: {
    maxWidth: 160,
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.track,
    overflow: "hidden",
  },
  trackFill: { height: "100%", borderRadius: 2, backgroundColor: theme.accent },
  state: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12 },
});

const agendaStyles = {
  light: createStyles(workspaceColors.light),
  dark: createStyles(workspaceColors.dark),
};
