import { useState } from "react";
import type { ReactNode } from "react";
import {
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  useColorScheme,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import {
  Bell,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react-native";
import type { CalendarEvent, Task, TeamMember } from "@/lib/types";
import type { USFederalHoliday } from "@/lib/us-federal-holidays";
import { eventCalendarDayRange } from "@/lib/calendar-grid";
import { workspaceWeekdayLabels } from "@/lib/workspace-week-start";
import { isSameDay, startOfWeekSunday, toLocalIso } from "./workspace-utils";
import { overviewChrome, overviewType, WS } from "./workspace-ui";
import { calendarChrome, calendarSelectionGradient, calendarStyles } from "./calendar-chrome";
import { workspaceColors, workspaceSelection } from "./workspace-colors";
import { colors, elevation, radii, space, surfaces } from "@/theme";
import {
  datedItemLocalIso,
  holidayLocalIso,
  sundayMonthWeeks,
} from "@/lib/calendar-month-view";
import {
  CALENDAR_EVENT_COLORS,
  calendarEventSoftBackground,
  resolveCalendarEventColor,
} from "@/lib/calendar-event-colors";
import { isLocationTask, isReminderTask } from "@/lib/task-kind";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import { AssignedTaskKindIcon } from "@/components/schedule/ScheduleKindIcon";
import { HolidayPulseIcon } from "@/components/workspace/HolidayPulseIcon";

/** Same ink TaskRow uses for kind icons on the task list. */
const TASK_LIST_ICON = "#475569";

/** Pulse-map marks — typed at a glance, no cell titles. */
const PULSE_DOT = {
  holiday: CALENDAR_EVENT_COLORS.holiday,
  event: "#2563EB",
  checkIn: CALENDAR_EVENT_COLORS.checkIn,
  assigned: TASK_LIST_ICON,
  workspace: TASK_LIST_ICON,
  reminder: TASK_LIST_ICON,
} as const;

type PulseKind = keyof typeof PULSE_DOT;
const DARK_PULSE_DOT: Record<PulseKind, string> = {
  holiday: "#F49C9C",
  event: "#89B1FF",
  checkIn: "#6BD6AB",
  assigned: workspaceColors.dark.muted,
  workspace: workspaceColors.dark.muted,
  reminder: workspaceColors.dark.muted,
};
const PULSE_ICON_SIZE = 9;
/** Duo / tall month cells can spare a couple more points of clarity. */
const PULSE_ICON_SIZE_EXPANDED = 12;

type DayChip = {
  key: string;
  label: string;
  holiday: boolean;
  backgroundColor: string;
  textColor: string;
  /** Left accent rail on titled chips. */
  accentColor: string;
  dotColor: string;
  pulseKind?: PulseKind;
};

function CalendarPulseMark({
  kind,
  color,
  size = PULSE_ICON_SIZE,
}: {
  kind: PulseKind;
  color: string;
  size?: number;
}) {
  if (kind === "assigned") {
    return <AssignedTaskKindIcon size={size} color={color} />;
  }
  if (kind === "workspace") {
    return <Building2 size={size} color={color} strokeWidth={2.4} />;
  }
  if (kind === "reminder") {
    return <Bell size={size} color={color} strokeWidth={2.4} />;
  }
  if (kind === "holiday") {
    return <HolidayPulseIcon size={size} color={color} />;
  }
  if (kind === "checkIn") {
    return <CheckInIcon size={size} color={color} strokeWidth={2.4} />;
  }
  return <CalendarDays size={size} color={color} strokeWidth={2.4} />;
}

/** Stable left-to-right order so every date reads the same way. */
const PULSE_KIND_ORDER: PulseKind[] = [
  "holiday",
  "event",
  "checkIn",
  "assigned",
  "workspace",
  "reminder",
];

const PULSE_LEGEND: { kind: PulseKind; label: string }[] = [
  { kind: "event", label: "Event" },
  { kind: "checkIn", label: "Check-in" },
  { kind: "reminder", label: "Reminder" },
  { kind: "holiday", label: "Holiday" },
  { kind: "assigned", label: "Assigned task" },
  { kind: "workspace", label: "Workspace task" },
];

/**
 * One icon per activity type — the agenda header carries the real item count.
 * Order is fixed so Dec 1 and Dec 15 never shuffle marks around.
 */
function uniquePulseChips(chips: DayChip[]): DayChip[] {
  const byKind = new Map<PulseKind, DayChip>();
  for (const chip of chips) {
    if (!chip.pulseKind || byKind.has(chip.pulseKind)) continue;
    byKind.set(chip.pulseKind, chip);
  }
  return PULSE_KIND_ORDER.flatMap((kind) => {
    const chip = byKind.get(kind);
    return chip ? [chip] : [];
  });
}
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const WEEK_DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const DAY_NUMBER_SIZE = 24;
const ACTIVITY_DOT_SIZE = 4;
const ACTIVITY_SLOT = 8;
const WEEK_ROW_HEIGHT = 46;

/** Titled chips need this much room per row before dots are the better call. */
const CHIP_HEIGHT = 17;
const ROW_HEIGHT_FOR_ONE_CHIP = 54;
const ROW_HEIGHT_FOR_TWO_CHIPS = 78;
const ROW_HEIGHT_FOR_TWO_CHIPS_AND_MORE = 96;
/**
 * A phone month cell lands around 46–52pt. That still fits a short title
 * ("Standup", "1:1") the way the wider Duo and iPad cells do. Narrower than
 * this the chip collapses to a couple of letters, so the dot stays.
 */
const CELL_WIDTH_FOR_CHIPS = 44;

export type CalendarDisplayMode = "month" | "week";

type Props = {
  tasks: Task[];
  events: CalendarEvent[];
  members?: TeamMember[];
  holidays: USFederalHoliday[];
  selectedDay: string | null;
  onSelectDay: (iso: string | null) => void;
  viewYear: number;
  viewMonth: number;
  onViewMonthChange: (year: number, month: number) => void;
  onEventPress?: (event: CalendarEvent) => void;
  onTaskPress?: (task: Task) => void;
  onDisplayModeChange?: (mode: CalendarDisplayMode) => void;
  /**
   * Hands the mode to the parent, which is the only place that knows whether
   * the page has the height for a month grid and a day list at once. Left
   * unset, the card keeps its own mode.
   */
  displayMode?: CalendarDisplayMode;
  splitFooter?: boolean;
  /**
   * Let the month grid grow into the space it is given instead of holding
   * 46pt rows. Tall rows show event titles rather than activity dots.
   */
  expanded?: boolean;
  /** Overrides the page gutter when a parent already positions the card. */
  insetHorizontal?: number;
  /** Opens the create flow for events, tasks, and related items. */
  onAddPress?: () => void;
  /**
   * Agenda-only Calendar tab: week range + New/nav, no Month/Week chips or
   * day grid. Children fill the card as the scrolling schedule.
   */
  agendaOnly?: boolean;
  /**
   * Pulse month: typed activity dots only (no titles in cells), no Month/Week
   * switch. Phone uses compact rows; Duo can still expand the grid.
   */
  pulse?: boolean;
  /** 0 = Sunday, 1 = Monday. Defaults to Sunday. */
  weekStartsOn?: number | null;
  children?: ReactNode;
};

export function CalendarCard({
  tasks,
  events,
  holidays,
  selectedDay,
  onSelectDay,
  viewYear,
  viewMonth,
  onViewMonthChange,
  onDisplayModeChange,
  displayMode: controlledDisplayMode,
  splitFooter = false,
  expanded = false,
  insetHorizontal,
  onAddPress,
  agendaOnly = false,
  pulse = false,
  weekStartsOn = 0,
  children,
}: Props) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const chrome = calendarChrome(isDark);
  const pulseDot = isDark ? DARK_PULSE_DOT : PULSE_DOT;
  /**
   * Measured rather than assumed: how many titled chips fit depends on the
   * height the parent hands us, which changes with pose and device.
   */
  const [grid, setGrid] = useState({ width: 0, height: 0 });
  const gridLine = chrome.border;
  const mutedDate = chrome.muted;
  /**
   * Without the month title in the card, the toolbar is mode + New + arrows.
   * Tighten only on very narrow panes so chips and buttons stay one row.
   */
  const [headerWidth, setHeaderWidth] = useState(0);
  const compactHeader = headerWidth > 0 && headerWidth < 280;
  const [ownDisplayMode, setOwnDisplayMode] =
    useState<CalendarDisplayMode>("month");
  const displayMode: CalendarDisplayMode = pulse
    ? "month"
    : agendaOnly
      ? "week"
      : (controlledDisplayMode ?? ownDisplayMode);
  const selectDisplayMode = (mode: CalendarDisplayMode) => {
    if (controlledDisplayMode == null) setOwnDisplayMode(mode);
    onDisplayModeChange?.(mode);
  };
  const today = new Date();
  const weekStartDay = weekStartsOn === 1 ? 1 : 0;
  const dayLabels = workspaceWeekdayLabels(weekStartDay);
  const weeks = sundayMonthWeeks(viewYear, viewMonth, weekStartDay);

  const taskDays = new Map<string, Task[]>();
  for (const task of tasks) {
    if (!task.dueDate) continue;
    const iso = datedItemLocalIso(task.dueDate);
    taskDays.set(iso, [...(taskDays.get(iso) ?? []), task]);
  }

  const eventsByDay = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    const { start: evStart, end: evEnd } = eventCalendarDayRange(ev);
    const cur = new Date(evStart);
    while (cur <= evEnd) {
      const iso = toLocalIso(cur);
      eventsByDay.set(iso, [...(eventsByDay.get(iso) ?? []), ev]);
      cur.setDate(cur.getDate() + 1);
    }
  }

  const holidaysByDay = new Map<string, USFederalHoliday[]>();
  for (const holiday of holidays) {
    const iso = holidayLocalIso(holiday.date);
    holidaysByDay.set(iso, [...(holidaysByDay.get(iso) ?? []), holiday]);
  }

  const focusDay = selectedDay ? new Date(`${selectedDay}T00:00:00`) : today;
  const weekStart = startOfWeekSunday(focusDay, weekStartDay);
  const weekDays: Date[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(
      new Date(
        weekStart.getFullYear(),
        weekStart.getMonth(),
        weekStart.getDate() + i,
      ),
    );
  }
  const weekEnd = weekDays[6]!;
  const weekRangeLabel =
    weekStart.getMonth() === weekEnd.getMonth()
      ? `${SHORT_MONTH_NAMES[weekStart.getMonth()]} ${weekStart.getDate()} – ${weekEnd.getDate()}, ${weekEnd.getFullYear()}`
      : `${SHORT_MONTH_NAMES[weekStart.getMonth()]} ${weekStart.getDate()} – ${SHORT_MONTH_NAMES[weekEnd.getMonth()]} ${weekEnd.getDate()}, ${weekEnd.getFullYear()}`;

  const moveCalendar = (direction: -1 | 1) => {
    if (displayMode === "week") {
      const next = new Date(
        weekStart.getFullYear(),
        weekStart.getMonth(),
        weekStart.getDate() + direction * 7,
      );
      if (next.getFullYear() !== viewYear || next.getMonth() !== viewMonth) {
        onViewMonthChange(next.getFullYear(), next.getMonth());
      }
      onSelectDay(toLocalIso(next));
      return;
    }
    const next = new Date(viewYear, viewMonth + direction, 1);
    onViewMonthChange(next.getFullYear(), next.getMonth());
  };
  const viewingTodayPeriod =
    displayMode === "week"
      ? weekDays.some((day) => isSameDay(day, today))
      : viewYear === today.getFullYear() && viewMonth === today.getMonth();
  const goToday = () => {
    onViewMonthChange(today.getFullYear(), today.getMonth());
    onSelectDay(toLocalIso(today));
  };
  const swipeResponder = PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => {
      const horizontalDistance = Math.abs(gesture.dx);
      const verticalDistance = Math.abs(gesture.dy);
      return (
        horizontalDistance > 16 && horizontalDistance > verticalDistance * 1.35
      );
    },
    onPanResponderRelease: (_event, gesture) => {
      const horizontalSwipe =
        Math.abs(gesture.dx) > 44 || Math.abs(gesture.vx) > 0.35;
      if (!horizontalSwipe) return;
      moveCalendar(gesture.dx < 0 ? 1 : -1);
    },
    onPanResponderTerminationRequest: () => true,
    onShouldBlockNativeResponder: () => false,
  });

  const measuredRowHeight =
    expanded && grid.height > 0 && weeks.length > 0
      ? grid.height / weeks.length
      : WEEK_ROW_HEIGHT;
  /**
   * Expanded rows take an explicit slice of the measured grid instead of an
   * even `flex`, which a row can win extra height from by holding taller
   * content — a month whose first week is twice the others reads as a mistake.
   * The leftover pixels go to the earliest rows so the grid still ends flush.
   */
  const expandedRowHeight = (weekIdx: number): number | undefined => {
    if (!expanded || weeks.length === 0) return undefined;
    /** Before the first measurement, the same rows a plain month card has. */
    if (grid.height <= 0) return WEEK_ROW_HEIGHT;
    const base = Math.floor(grid.height / weeks.length);
    const spare = Math.round(grid.height) - base * weeks.length;
    return weekIdx < spare ? base + 1 : base;
  };
  const cellWidth = grid.width > 0 ? grid.width / 7 : 0;
  const chipsPerCell = pulse
    ? 0
    : !expanded || cellWidth < CELL_WIDTH_FOR_CHIPS
      ? 0
      : measuredRowHeight >= ROW_HEIGHT_FOR_TWO_CHIPS_AND_MORE
        ? 3
        : measuredRowHeight >= ROW_HEIGHT_FOR_TWO_CHIPS
          ? 2
          : measuredRowHeight >= ROW_HEIGHT_FOR_ONE_CHIP
            ? 1
            : 0;

  /** Soft fills + accent rails — holidays stay calm so the grid stays premium. */
  const cellChips = (iso: string): DayChip[] => {
    const dayHolidays = holidaysByDay.get(iso) ?? [];
    const dayEvents = eventsByDay.get(iso) ?? [];
    const dayTasks = taskDays.get(iso) ?? [];
    const chips: DayChip[] = [];
    for (const [index, holiday] of dayHolidays.entries()) {
      chips.push({
        key: `holiday-${iso}-${index}`,
        label: holiday.name,
        holiday: true,
        backgroundColor: "#FFF1F2",
        textColor: "#9F1239",
        accentColor: "#FB7185",
        dotColor: PULSE_DOT.holiday,
        pulseKind: "holiday",
      });
    }
    for (const ev of dayEvents) {
      const pulseKind = !ev.isExternal && ev.isOneOnOne ? "checkIn" : "event";
      const accent = pulse ? PULSE_DOT[pulseKind] : resolveCalendarEventColor(ev);
      chips.push({
        key: `event-${ev.id}`,
        label: ev.title,
        holiday: false,
        backgroundColor: calendarEventSoftBackground(ev),
        textColor: "#0F172A",
        accentColor: accent,
        dotColor: accent,
        pulseKind,
      });
    }
    for (const task of dayTasks) {
      const reminder = isReminderTask(task);
      const location = isLocationTask(task);
      const pulseKind: PulseKind = reminder
        ? "reminder"
        : location
          ? "workspace"
          : "assigned";
      const taskDot = PULSE_DOT[pulseKind];
      chips.push({
        key: `task-${task.id}`,
        label: task.title,
        holiday: false,
        backgroundColor: "#ECFDF5",
        textColor: "#065F46",
        accentColor: taskDot,
        dotColor: taskDot,
        pulseKind,
      });
    }
    return chips;
  };

  const renderWeekRow = (week: Date[], weekIdx: number, last: boolean) => {
    const rowHeight = expandedRowHeight(weekIdx);
    return (
      <View
        key={weekIdx}
        style={[
          styles.weekRow,
          expanded ? styles.weekRowExpanded : null,
          rowHeight === undefined ? null : { height: rowHeight },
          last ? styles.weekRowLast : null,
          { borderBottomColor: gridLine },
        ]}
      >
        {week.map((day, colIdx) => {
          const iso = toLocalIso(day);
          const inMonth = day.getMonth() === viewMonth;
          const isToday = isSameDay(day, today);
          const isSelected = selectedDay === iso;
          const showTodayRing = isToday && !isSelected;
          const hasHoliday = (holidaysByDay.get(iso)?.length ?? 0) > 0;
          const hasActivity =
            (eventsByDay.get(iso)?.length ?? 0) > 0 ||
            (taskDays.get(iso)?.length ?? 0) > 0;
          const weekday = WEEK_DAY_NAMES[day.getDay()];
          const monthName = MONTH_NAMES[day.getMonth()];
          const chips = cellChips(iso);
          const hasCheckIn = chips.some((chip) => chip.pulseKind === "checkIn");
          /** At most two titled labels per day; anything past that is the +N chip. */
          const visibleChipCount = Math.min(
            chips.length,
            Math.min(2, chipsPerCell),
          );
          const hasOverflow = chips.length > visibleChipCount;
          const hiddenChipCount = chips.length - visibleChipCount;
          /** Narrow cells: dots, or one typed icon per activity kind in pulse. */
          const visibleDots = pulse
            ? uniquePulseChips(chips)
            : chips.slice(0, 3);
          const useExpandedPulse = pulse && expanded && (rowHeight ?? 0) >= 56;
          const pulseIconSize = useExpandedPulse ? PULSE_ICON_SIZE_EXPANDED : PULSE_ICON_SIZE;

          return (
            <Pressable
              key={`${iso}-${colIdx}`}
              onPress={() => {
                if (!inMonth) {
                  onViewMonthChange(day.getFullYear(), day.getMonth());
                }
                onSelectDay(iso);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${weekday}, ${monthName} ${day.getDate()}${
                hasHoliday ? ", holiday" : ""
              }${hasCheckIn ? ", has check-in" : hasActivity ? ", has items" : ""}${isToday ? ", today" : ""}`}
              style={[
                styles.dayCell,
                expanded ? styles.dayCellExpanded : null,
                colIdx === 6 ? styles.dayCellLast : null,
                showTodayRing ? { backgroundColor: chrome.tile } : null,
                isSelected ? { backgroundColor: chrome.selected } : null,
                { borderRightColor: gridLine },
              ]}
            >
              <View
                style={[
                  styles.dayNumber,
                  expanded ? styles.dayNumberExpanded : null,
                  showTodayRing ? { borderColor: chrome.accent } : null,
                  isSelected ? styles.daySelected : null,
                ]}
              >
                {isSelected ? (
                  <LinearGradient
                    pointerEvents="none"
                    colors={calendarSelectionGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                ) : null}
                <Text
                  maxFontSizeMultiplier={1.35}
                  style={[
                    styles.dayNumberText,
                    { color: inMonth ? chrome.ink : mutedDate },
                    showTodayRing ? { color: chrome.accent, fontWeight: "700" } : null,
                    isSelected ? styles.daySelectedText : null,
                  ]}
                >
                  {day.getDate()}
                </Text>
              </View>
              {chipsPerCell > 0 ? (
                <View style={styles.chipStack}>
                  {chips.slice(0, visibleChipCount).map((chip) => (
                    <View
                      key={chip.key}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: chip.backgroundColor,
                          borderLeftColor: chip.accentColor,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        maxFontSizeMultiplier={1.1}
                        style={[styles.chipText, { color: chip.textColor }]}
                      >
                        {chip.label}
                      </Text>
                    </View>
                  ))}
                  {hasOverflow ? (
                    <View style={[styles.overflowChip, { backgroundColor: chrome.neutral, borderLeftColor: chrome.track }]}>
                      <Text
                        numberOfLines={1}
                        maxFontSizeMultiplier={1.1}
                        style={[styles.moreChipText, { color: chrome.secondary }]}
                      >
                        +{hiddenChipCount}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : (
                <View
                  style={[
                    styles.dotSlot,
                    pulse ? styles.pulseSlot : null,
                    useExpandedPulse ? styles.pulseSlotExpanded : null,
                  ]}
                >
                  {visibleDots.map((chip) =>
                    pulse && chip.pulseKind ? (
                      <View
                        key={`${chip.key}-pulse`}
                        style={[
                          styles.pulseMark,
                          {
                            width: pulseIconSize,
                            height: pulseIconSize,
                          },
                        ]}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      >
                        <CalendarPulseMark
                          kind={chip.pulseKind}
                          color={pulseDot[chip.pulseKind]}
                          size={pulseIconSize}
                        />
                      </View>
                    ) : (
                      <View
                        key={`${chip.key}-dot`}
                        style={[
                          styles.activityDot,
                          { backgroundColor: chip.dotColor },
                        ]}
                      />
                    ),
                  )}
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    );
  };

  const periodLabel =
    displayMode === "week"
      ? weekRangeLabel
      : `${MONTH_NAMES[viewMonth]} ${viewYear}`;

  const fillsArea = agendaOnly || displayMode === "week" || expanded;
  // Pulse uses the same attached header whether the month grid expands or not.
  const attachedHeader = pulse;

  return (
    <View
      {...swipeResponder.panHandlers}
      style={{
        flex: fillsArea ? 1 : 0,
        flexGrow: fillsArea ? 1 : 0,
        flexShrink: fillsArea ? 1 : 0,
        minHeight: fillsArea ? 0 : undefined,
        marginHorizontal: insetHorizontal ?? WS.pageGutter,
        marginTop: pulse ? 0 : 2,
        marginBottom: 0,
      }}
    >
      {pulse ? null : (
        <Text
          style={[styles.periodTitle, { color: chrome.ink }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
          maxFontSizeMultiplier={1.35}
          testID="workspace-calendar-period-label"
        >
          {periodLabel}
        </Text>
      )}

      <View
        style={{
          ...surfaces.groupedCard,
          ...elevation.card,
          ...calendarStyles.card,
          borderColor: chrome.border,
          backgroundColor: chrome.surface,
          shadowOpacity: 0,
          elevation: 0,
          overflow: attachedHeader ? "hidden" : "visible",
          flex: fillsArea ? 1 : 0,
          flexGrow: fillsArea ? 1 : 0,
          flexShrink: fillsArea ? 1 : 0,
          minHeight: fillsArea ? 0 : undefined,
          paddingHorizontal: space.md,
          paddingTop: attachedHeader ? 0 : pulse ? 8 : space.sm,
          paddingBottom: splitFooter
            ? 4
            : pulse
              ? expanded
                ? 6
                : 8
              : space.sm,
          borderBottomLeftRadius: splitFooter ? 0 : undefined,
          borderBottomRightRadius: splitFooter ? 0 : undefined,
        }}
      >
      <View
        style={[
          styles.header,
          calendarStyles.header,
          pulse && styles.pulseHeader,
          attachedHeader && [
            calendarStyles.attachedHeader,
            // Let only the header fill the card; keep the month grid gutters.
            { marginHorizontal: -space.md, borderBottomColor: chrome.border },
          ],
        ]}
        onLayout={(event) => {
          const next = Math.round(event.nativeEvent.layout.width - (attachedHeader ? 2 * space.md : 0));
          setHeaderWidth((current) => (current === next ? current : next));
        }}
      >
        <LinearGradient
          pointerEvents="none"
          colors={chrome.header}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {pulse && !agendaOnly && (!compactHeader || viewingTodayPeriod) ? (
          <View style={[calendarStyles.tile, { backgroundColor: chrome.control }]}>
            <CalendarDays size={overviewChrome.headerGlyph} color={chrome.accent} />
          </View>
        ) : null}
        {agendaOnly ? (
          <Text
            style={[styles.agendaEyebrow, { color: chrome.accent }]}
            maxFontSizeMultiplier={1.2}
            testID="workspace-calendar-agenda-label"
          >
            Agenda
          </Text>
        ) : pulse ? (
          <Text
            style={[styles.pulseMonthTitle, { color: chrome.ink }]}
            accessibilityRole="header"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            maxFontSizeMultiplier={1.3}
            testID="workspace-calendar-period-label"
          >
            {periodLabel}
          </Text>
        ) : (
          <View style={[styles.modeSwitch, { backgroundColor: chrome.neutral }]} testID="workspace-calendar-mode-switch">
            {(["month", "week"] as CalendarDisplayMode[]).map((mode) => {
              const selected = displayMode === mode;
              return (
                <TouchableOpacity
                  key={mode}
                  onPress={() => selectDisplayMode(mode)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${mode} view`}
                  style={[
                    styles.modeChip,
                    compactHeader && styles.modeChipCompact,
                    selected ? { backgroundColor: chrome.soft } : null,
                  ]}
                  testID={`workspace-calendar-mode-${mode}`}
                >
                  <Text
                    style={[
                      styles.modeChipLabel,
                      compactHeader && styles.modeChipLabelCompact,
                      { color: selected ? chrome.accent : chrome.secondary },
                    ]}
                    maxFontSizeMultiplier={1.2}
                  >
                    {mode === "month" ? "Month" : "Week"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {pulse ? null : <View style={styles.headerSpacer} />}

        <View style={styles.navRow}>
          {onAddPress ? (
            <TouchableOpacity
              onPress={onAddPress}
              activeOpacity={0.82}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={[
                styles.addBtn,
                compactHeader && styles.addBtnCompact,
              ]}
              accessibilityRole="button"
              accessibilityLabel="New"
              testID="workspace-calendar-add"
            >
              <Plus size={compactHeader ? 14 : 15} color={workspaceSelection.ink} strokeWidth={2.6} />
              {compactHeader ? null : (
                <Text style={styles.addBtnLabel} maxFontSizeMultiplier={1.2}>
                  New
                </Text>
              )}
            </TouchableOpacity>
          ) : null}
          {!viewingTodayPeriod ? (
            <TouchableOpacity
              onPress={goToday}
              activeOpacity={0.82}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              style={[styles.todayBtn, compactHeader && styles.todayBtnCompact, { backgroundColor: chrome.control }]}
              accessibilityRole="button"
              accessibilityLabel="Go to today"
              testID="workspace-calendar-today"
            >
              <Text
                style={[styles.todayBtnLabel, { color: chrome.plum }]}
                maxFontSizeMultiplier={1.2}
              >
                Today
              </Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() => moveCalendar(-1)}
            activeOpacity={0.82}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={[calendarStyles.tile, { backgroundColor: chrome.control }]}
            accessibilityLabel={
              displayMode === "week" ? "Previous week" : "Previous month"
            }
            testID="workspace-calendar-prev-month"
          >
            <ChevronLeft
              size={16}
              color={chrome.plum}
              strokeWidth={2.2}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => moveCalendar(1)}
            activeOpacity={0.82}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={[calendarStyles.tile, { backgroundColor: chrome.control }]}
            accessibilityLabel={
              displayMode === "week" ? "Next week" : "Next month"
            }
            testID="workspace-calendar-next-month"
          >
            <ChevronRight
              size={16}
              color={chrome.plum}
              strokeWidth={2.2}
            />
          </TouchableOpacity>
        </View>
      </View>

      {agendaOnly ? null : (
        <>
          <View style={styles.weekdayRow}>
            {dayLabels.map((label) => (
              <Text key={label} style={[styles.weekday, { color: chrome.secondary }]} maxFontSizeMultiplier={1.2}>
                {label}
              </Text>
            ))}
          </View>

          <View
            style={[
              styles.grid,
              expanded && displayMode === "month" ? styles.gridExpanded : null,
              { borderColor: gridLine },
            ]}
            onLayout={
              expanded
                ? (event) => {
                    const { width: w, height: h } = event.nativeEvent.layout;
                    setGrid((current) =>
                      current.width === w && current.height === h
                        ? current
                        : { width: w, height: h },
                    );
                  }
                : undefined
            }
            testID={
              displayMode === "week"
                ? "workspace-calendar-week-view"
                : "workspace-calendar-month-grid"
            }
          >
            {displayMode === "week"
              ? renderWeekRow(weekDays, 0, true)
              : weeks.map((week, weekIdx) =>
                  renderWeekRow(week, weekIdx, weekIdx === weeks.length - 1),
                )}
          </View>
        </>
      )}

      {pulse ? (
        <View
          style={[
            styles.pulseLegend,
            expanded ? styles.pulseLegendBelow : null,
          ]}
          testID="workspace-calendar-pulse-legend"
        >
          {PULSE_LEGEND.map(({ kind, label }) => (
            <View key={kind} style={styles.pulseLegendItem}>
              <CalendarPulseMark kind={kind} color={pulseDot[kind]} size={11} />
              <Text
                style={[styles.pulseLegendLabel, { color: chrome.secondary }]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.1}
              >
                {label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {agendaOnly || displayMode === "week" ? (
        <View
          style={{
            flex: 1,
            minHeight: 0,
            marginTop: agendaOnly ? 4 : 8,
          }}
        >
          {children}
        </View>
      ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  periodTitle: {
    marginBottom: 8,
    paddingHorizontal: 2,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  agendaEyebrow: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: -0.1,
  },
  pulseMonthTitle: {
    ...overviewType.heading,
    flex: 1,
    minWidth: 0,
  },
  /** One line always: the controls give up size before they give up the row. */
  header: {
    marginBottom: 6,
    borderRadius: overviewChrome.headerIconRadius,
    overflow: "hidden",
  },
  pulseHeader: {
    marginBottom: 4,
  },
  pulseLegend: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    columnGap: 10,
    rowGap: 4,
    marginTop: 6,
    marginBottom: 0,
    paddingTop: 0,
  },
  /** Extra air under a tall wide grid. */
  pulseLegendBelow: {
    marginTop: 8,
  },
  pulseLegendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
  },
  pulseLegendLabel: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "600",
    letterSpacing: -0.1,
  },
  headerSpacer: {
    flex: 1,
    minWidth: 8,
  },
  modeSwitch: {
    flexDirection: "row",
    flexShrink: 0,
    padding: 2,
    borderRadius: radii.full,
  },
  modeChip: {
    paddingHorizontal: 10,
    minHeight: 28,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  modeChipCompact: {
    paddingHorizontal: 8,
    minHeight: 26,
  },
  modeChipLabel: {
    fontSize: 12,
    fontWeight: "700",
  },
  modeChipLabelCompact: {
    fontSize: 11,
  },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radii.full,
    backgroundColor: workspaceColors.light.accent,
  },
  addBtnCompact: {
    width: 30,
    height: 30,
    minHeight: 30,
    paddingHorizontal: 0,
  },
  addBtnLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: workspaceSelection.ink,
    letterSpacing: -0.1,
  },
  todayBtn: {
    minHeight: overviewChrome.touchMin,
    paddingHorizontal: 10,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  todayBtnCompact: {
    minHeight: 30,
    paddingHorizontal: 8,
  },
  todayBtnLabel: {
    ...overviewType.supporting,
    fontWeight: "600",
  },
  weekdayRow: {
    flexDirection: "row",
    marginBottom: 0,
    paddingBottom: 2,
  },
  weekday: {
    ...overviewType.meta,
    flex: 1,
    textAlign: "center",
  },
  grid: {
    flexGrow: 0,
    flexShrink: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  gridExpanded: {
    flex: 1,
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 0,
  },
  weekRow: {
    height: WEEK_ROW_HEIGHT,
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  /** Height comes from the measured slice, so the row neither grows nor shrinks. */
  weekRowExpanded: {
    flexGrow: 0,
    flexShrink: 0,
    minHeight: 0,
  },
  weekRowLast: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dayCell: {
    flex: 1,
    minWidth: 0,
    height: WEEK_ROW_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    backgroundColor: "transparent",
  },
  dayCellExpanded: {
    height: "100%",
    alignItems: "stretch",
    justifyContent: "flex-start",
    paddingTop: 2,
    paddingHorizontal: 2,
    paddingBottom: 2,
    /** A day with more chips than fit clips rather than pushing its row taller. */
    overflow: "hidden",
  },
  dayCellLast: {
    borderRightWidth: 0,
  },
  chipStack: {
    marginTop: 4,
    gap: 3,
    alignSelf: "stretch",
  },
  /** Keep event chip fills and rails tied to their categories. */
  chip: {
    height: CHIP_HEIGHT,
    borderRadius: 6,
    paddingLeft: 6,
    paddingRight: 5,
    justifyContent: "center",
    borderLeftWidth: 2.5,
    overflow: "hidden",
  },
  chipText: {
    flex: 1,
    minWidth: 0,
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "600",
    letterSpacing: -0.15,
  },
  overflowChip: {
    height: CHIP_HEIGHT,
    borderRadius: 6,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: 2.5,
  },
  moreChipText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
    letterSpacing: -0.1,
  },
  dayNumber: {
    width: DAY_NUMBER_SIZE,
    height: DAY_NUMBER_SIZE,
    borderRadius: DAY_NUMBER_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "transparent",
    backgroundColor: "transparent",
  },
  dayNumberExpanded: {
    alignSelf: "flex-start",
  },
  daySelected: {
    borderWidth: 0,
    borderRadius: 7,
    overflow: "hidden",
  },
  dayNumberText: {
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  daySelectedText: {
    color: workspaceSelection.ink,
    fontWeight: "700",
  },
  dotSlot: {
    height: ACTIVITY_SLOT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  pulseSlot: {
    width: "100%",
    height: 20,
    flexWrap: "wrap",
    gap: 2,
    marginTop: 1,
  },
  /** Wide cells: marks sit on the floor so the date keeps the top. */
  pulseSlotExpanded: {
    height: 27,
    gap: 3,
    marginTop: "auto",
    marginBottom: 1,
    alignSelf: "center",
  },
  pulseMark: {
    alignItems: "center",
    justifyContent: "center",
  },
  activityDot: {
    width: ACTIVITY_DOT_SIZE,
    height: ACTIVITY_DOT_SIZE,
    borderRadius: ACTIVITY_DOT_SIZE / 2,
    backgroundColor: colors.textMuted,
  },
});
