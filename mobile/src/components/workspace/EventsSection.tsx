import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Image,
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  useColorScheme as useSystemColorScheme,
  type ImageSourcePropType,
  type RefreshControlProps,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import {
  ChevronDown,
  Clock,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
} from "lucide-react-native";
import { taskAttachments } from "@/lib/task-attachments";
import { fetchTaskNotes, taskNotesQueryKey } from "@/lib/task-notes-api";
import {
  compareAgendaOrder,
  datedItemLocalIso,
  isDateOnlyOrUtcMidnight,
} from "@/lib/calendar-month-view";
import {
  hasChosenClock,
  instantHasPassed,
  scheduleTimeParts,
} from "@/lib/schedule-time";
import { formatTaskDueClock } from "@/lib/timezone";
import type { CalendarEvent, HomeTodayItemType, Task, TeamMember } from "@/lib/types";
import {
  ScheduleKindIcon,
  WorkspaceTaskKindIcon,
} from "@/components/schedule/ScheduleKindIcon";
import { TimelineRow } from "@/components/schedule/TimelineRow";
import { TODAY_ITEM_PRESENTATION } from "@/lib/home-today-item";
import { isLocationTask, isReminderTask } from "@/lib/task-kind";
import type { USFederalHoliday } from "@/lib/us-federal-holidays";
import { eventCalendarDayRange } from "@/lib/calendar-grid";
import { eventShowsScheduledTime } from "@/lib/format-event-time";
import { CalendarDayEmptyState } from "@/components/workspace/CalendarDayEmptyState";
import {
  colors,
  MASTER_DETAIL_SELECTION_RAIL,
  masterDetailSelectionFor,
  radii,
  typography,
} from "@/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { toLocalIso } from "./workspace-utils";
import { overviewType, WS } from "./workspace-ui";
import { calendarChrome, calendarStyles } from "./calendar-chrome";
import { CALENDAR_EVENT_COLORS } from "@/lib/calendar-event-colors";

const SECTION_HORIZONTAL_PADDING = WS.pageGutter;
const CARD_GAP = 0;
const HOLIDAY_ART = {
  newYear: require("@/assets/holidays/new-year-hero.png"),
  mlk: require("@/assets/holidays/mlk-day-hero.png"),
  presidents: require("@/assets/holidays/presidents-day-hero.png"),
  memorial: require("@/assets/holidays/memorial-day-hero.png"),
  juneteenth: require("@/assets/holidays/juneteenth-hero.png"),
  independence: require("@/assets/holidays/independence-day-hero.png"),
  labor: require("@/assets/holidays/labor-day-hero.png"),
  columbus: require("@/assets/holidays/columbus-day-hero.png"),
  veterans: require("@/assets/holidays/veterans-day-hero.png"),
  thanksgiving: require("@/assets/holidays/thanksgiving-hero.png"),
  christmas: require("@/assets/holidays/christmas-hero.png"),
} as const satisfies Record<string, ImageSourcePropType>;

type EventAttendee = {
  name?: string | null;
  email?: string | null;
  image?: string | null;
};

type EventRow = {
  key: string;
  title: string;
  /** Location / time / kind line under the title */
  detail: string;
  timeLabel: string;
  timeMeridiem?: string;
  timeEnd?: string | null;
  typeLabel: string;
  accentColor: string;
  kind: "holiday" | "event" | "task";
  iconKind?: HomeTodayItemType;
  isCompleted?: boolean;
  isVideoMeeting?: boolean;
  isReminder?: boolean;
  isPrivate?: boolean;
  isExternal?: boolean;
  allDay?: boolean;
  checkInRecipient?: EventAttendee;
  attendees?: EventAttendee[];
  priority?: string;
  detailColor?: string;
  overdue?: boolean;
  startDate?: string;
  endDate?: string | null;
  canManage?: boolean;
  event?: CalendarEvent;
  task?: Task;
  holiday?: USFederalHoliday;
  onLongPress?: () => void;
  onPress?: () => void;
};

type Props = {
  dayEvents: CalendarEvent[];
  dayHolidays: USFederalHoliday[];
  dayTasks?: Task[];
  members?: TeamMember[];
  selectedDayIso?: string | null;
  variant?: "carousel" | "dayList" | "scheduleAgenda";
  agendaStatus?: "overdue";
  calendarDayMode?: "agenda" | "overdue";
  /** Plain stacked-agenda rows: no accent bar and no "All day" time column. */
  plainDayRows?: boolean;
  /** List only — no date header. Use inside a sheet that already has a title. */
  embedded?: boolean;
  fillRemaining?: boolean;
  scrollEnabled?: boolean;
  listPaddingBottom?: number;
  /** Keeps the empty-state card above the tab bar so its art centers in the visible area. */
  emptyStateBottomInset?: number;
  refreshControl?: ReactElement<RefreshControlProps>;
  footer?: ReactNode;
  canManageEvent?: (event: CalendarEvent) => boolean;
  onEventLongPress?: (event: CalendarEvent) => void;
  onEventPress?: (event: CalendarEvent) => void;
  onHolidayPress?: (holiday: USFederalHoliday) => void;
  onTaskPress?: (task: Task) => void;
  onTaskLongPress?: (task: Task) => void;
  onToggleTask?: (task: Task) => void;
  onAddEvent?: () => void;
  /** Highlights the open agenda item in master-detail layouts. */
  selectedRowKey?: string | null;
};

/** A timed row that has not ended yet. All-day rows stay above the clock. */
function rowStillAhead(row: EventRow, nowMs: number): boolean {
  if (row.allDay || row.kind === "holiday") return false;
  const end = row.endDate ?? row.startDate;
  if (!end) return false;
  const at = new Date(end).getTime();
  return Number.isFinite(at) && at >= nowMs;
}

function firstName(person?: EventAttendee | null): string | null {
  const name = person?.name?.trim();
  if (!name) return null;
  return name.split(/\s+/)[0] ?? name;
}

function uniqueAttendees(people: EventAttendee[]): EventAttendee[] {
  const seen = new Set<string>();
  const result: EventAttendee[] = [];
  for (const person of people) {
    const key = person.email ?? person.name ?? "";
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(person);
  }
  return result;
}

function formatClock(value: string): string {
  return new Date(value).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatClockParts(value: string): { time: string; meridiem: string } {
  const formatted = formatClock(value);
  const match = formatted.match(/^(.*)\s+(AM|PM)$/i);
  if (!match) return { time: formatted, meridiem: "" };
  return { time: match[1]!, meridiem: match[2]!.toUpperCase() };
}

/** Subtitle hint for events spanning more than one calendar day (keep titles clean). */
function multiDayEventRangeLabel(event: {
  startDate: string;
  endDate?: string | null;
  allDay?: boolean | null;
  isExternal?: boolean;
}): string | null {
  const { start, end } = eventCalendarDayRange(event);
  if (end.getTime() <= start.getTime()) return null;
  const sameMonth =
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth();
  const startLabel = start.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const endLabel = end.toLocaleDateString("en-US", {
    month: sameMonth ? undefined : "short",
    day: "numeric",
  });
  return `Multi-day · ${startLabel}–${endLabel}`;
}

function HolidayHeroCard({
  row,
  decoration,
  testID,
}: {
  row: EventRow;
  decoration: HolidayCardDecoration;
  testID: string;
}) {
  return (
    <View
      style={[styles.holidayHeroCard, { borderColor: decoration.border }]}
    >
      <Image
        source={decoration.image ?? HOLIDAY_ART.newYear}
        resizeMode="cover"
        style={StyleSheet.absoluteFill}
        accessibilityLabel={`${row.title} artwork`}
        accessibilityIgnoresInvertColors
      />
      <LinearGradient
        pointerEvents="none"
        colors={[
          "rgba(11, 18, 22, 0.72)",
          "rgba(11, 18, 22, 0.14)",
          "rgba(11, 18, 22, 0.52)",
        ]}
        locations={[0, 0.58, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        onPress={row.onPress}
        disabled={!row.onPress}
        style={styles.holidayHeroPressable}
        testID={testID}
      >
        <View style={styles.holidayHeroCopy}>
          <Text style={styles.holidayHeroTitle} numberOfLines={1}>
            {row.title}
          </Text>
          <View style={styles.holidayHeroMeta}>
            <View style={styles.holidayAllDayPill}>
              <Text
                style={[
                  styles.holidayAllDayText,
                  { color: decoration.accent },
                ]}
              >
                All day
              </Text>
            </View>
            <Text style={styles.holidayHeroDetail} numberOfLines={1}>
              Holiday
            </Text>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

const darkCalendarItemInk: Partial<Record<HomeTodayItemType, string>> = {
  check_in: "#6BD6AB",
  event: "#89B1FF",
  external: "#89B1FF",
  meeting: "#BAA9EB",
};

function DayListEventCard({
  row,
  isFirst = false,
  isLast = false,
  overdueDates = false,
}: {
  row: EventRow;
  isFirst?: boolean;
  isLast?: boolean;
  overdueDates?: boolean;
}) {
  const isDark = useSystemColorScheme() === "dark";
  const chrome = calendarChrome(isDark);
  if (row.kind === "holiday") {
    return (
      <View style={styles.dayListHolidayWrap}>
        <HolidayHeroCard
          row={row}
          decoration={holidayCardDecoration(row.title)}
          testID={`day-event-card-${row.key}`}
        />
      </View>
    );
  }

  const showMenu = Boolean(row.onLongPress);
  const isTask = row.kind === "task" && Boolean(row.task);
  const itemKind = row.iconKind ?? (isTask ? "task" : "event");
  const itemPresentation = TODAY_ITEM_PRESENTATION[itemKind];
  const detailColor = isDark && row.detailColor
    ? row.event?.approvalStatus === "rejected" ? chrome.overdue : "#F1C47B"
    : row.detailColor;
  const isDone = row.isCompleted === true;

  const timeMain = row.allDay ? "All day" : row.timeLabel;
  const timeSub = row.allDay ? null : row.timeMeridiem;
  const markerStyle = [
    calendarStyles.tile,
    { width: 28, height: 28, backgroundColor: chrome.tile },
  ];

  const leading = isTask ? (
    <View
      pointerEvents="none"
      style={markerStyle}
      testID={`day-task-icon-${row.task!.id}`}
    >
      {row.task && isLocationTask(row.task) ? (
        <WorkspaceTaskKindIcon
          size={16}
          color={isDone ? chrome.muted : chrome.plum}
        />
      ) : (
        <ScheduleKindIcon
          kind={row.iconKind === "reminder" ? "reminder" : "task"}
          size={16}
          color={isDone ? chrome.muted : chrome.plum}
        />
      )}
    </View>
  ) : (
    <View
      pointerEvents="none"
      style={markerStyle}
    >
      <ScheduleKindIcon
        kind={itemKind}
        size={16}
        color={(isDark ? darkCalendarItemInk[itemKind] : undefined) ?? itemPresentation.color}
      />
    </View>
  );

  return (
    <TimelineRow
      timeMain={timeMain}
      timeSub={timeSub}
      timeColor={overdueDates ? chrome.overdue : chrome.secondary}
      railColor={chrome.track}
      dividerColor={chrome.divider}
      leading={leading}
      isFirst={isFirst}
      isLast={isLast}
      onPress={row.onPress}
      onLongPress={showMenu ? row.onLongPress : undefined}
      testID={`day-event-card-${row.key}`}
    >
      <Text
        style={[
          { ...overviewType.rowTitle, color: chrome.ink },
          isDone
            ? { color: chrome.secondary, textDecorationLine: "line-through" }
            : null,
        ]}
        numberOfLines={2}
      >
        {row.title}
      </Text>
      {row.detail || (row.kind === "task" && row.overdue) ? (
        <Text
          style={[
            { ...overviewType.meta, color: chrome.secondary },
            detailColor ? { color: detailColor } : null,
          ]}
          numberOfLines={1}
        >
          {row.detail}
          {row.kind === "task" && row.overdue ? (
            <Text style={[styles.overdue, { color: chrome.overdue }]}>
              {row.detail ? " · " : ""}Overdue
            </Text>
          ) : null}
        </Text>
      ) : null}
    </TimelineRow>
  );
}

function ScheduleAgendaEventCard({
  row,
  selected = false,
}: {
  row: EventRow;
  selected?: boolean;
}) {
  const selection = masterDetailSelectionFor(useColorScheme());
  const isTask = row.kind === "task" && Boolean(row.task);
  const isHoliday = row.kind === "holiday";
  const isDone = row.isCompleted === true;
  const isPrivateEvent = row.isPrivate === true && row.isExternal !== true;
  const itemKind = row.iconKind ?? (isTask ? "task" : "event");
  const holiday = isHoliday ? holidayCardDecoration(row.title) : null;
  const decoration = holiday
    ? holiday
    : isDone
      ? completedCardDecoration()
      : isPrivateEvent
        ? privateCardDecoration()
        : scheduleItemDecoration(itemKind);
  const time = isDone
    ? "Completed"
    : row.allDay
      ? "All day"
      : [row.timeLabel, row.timeMeridiem].filter(Boolean).join(" ");
  const dueFooter = scheduleDueFooter(row, isDone);
  const taskForNotes = isTask ? row.task : null;
  const notesQuery = useQuery({
    queryKey: taskNotesQueryKey(
      taskForNotes?.teamId ?? "",
      taskForNotes?.id ?? "",
    ),
    queryFn: () =>
      fetchTaskNotes(taskForNotes!.teamId, taskForNotes!.id),
    enabled:
      Boolean(taskForNotes?.teamId && taskForNotes?.id) &&
      taskForNotes?.noteCount == null,
    staleTime: 60_000,
  });
  const noteCount = isTask
    ? (taskForNotes?.noteCount ?? notesQuery.data?.length ?? 0)
    : 0;
  const hasAttachment =
    isTask && taskForNotes ? taskAttachments(taskForNotes).length > 0 : false;
  const topTrailingCount =
    (hasAttachment ? 1 : 0) + (row.onLongPress ? 1 : 0);
  const participants =
    row.kind === "event" ? scheduleParticipants(row) : [];

  if (holiday) {
    return (
      <HolidayHeroCard
        row={row}
        decoration={holiday}
        testID={`schedule-event-card-${row.key}`}
      />
    );
  }

  const taskIconColor = isDone ? "#94A3B8" : "#475569";
  const leading = isTask ? (
    <View style={styles.scheduleIcon} pointerEvents="none">
      {row.task && isLocationTask(row.task) ? (
        <WorkspaceTaskKindIcon size={22} color={taskIconColor} />
      ) : (
        <ScheduleKindIcon
          kind={row.iconKind === "reminder" ? "reminder" : "task"}
          size={22}
          color={taskIconColor}
        />
      )}
    </View>
  ) : (
    <ScheduleEventDateTile
      at={row.startDate}
      accent={decoration.accent}
      background={decoration.iconBackground}
      border={decoration.border}
      privateEvent={isPrivateEvent}
    />
  );

  return (
    <View
      style={[
        styles.scheduleCard,
        isPrivateEvent
          ? {
              backgroundColor: decoration.background,
              borderColor: decoration.border,
              shadowOpacity: 0.04,
            }
          : null,
        selected
          ? {
              borderColor: selection.border,
              backgroundColor: selection.background,
            }
          : null,
      ]}
    >
      {selected ? (
        <View
          pointerEvents="none"
          style={[
            styles.selectionRail,
            { backgroundColor: selection.rail },
          ]}
        />
      ) : null}
      <Pressable
        onPress={row.onPress}
        onLongPress={row.onLongPress}
        delayLongPress={400}
        disabled={!row.onPress && !row.onLongPress}
        style={[
          styles.scheduleCardPressable,
          topTrailingCount > 0
            ? { paddingRight: 10 + topTrailingCount * 28 }
            : null,
        ]}
        testID={`schedule-event-card-${row.key}`}
      >
        {leading}
        <View style={styles.scheduleCopy}>
          {!isTask || isDone ? (
            <Text
              style={[
                styles.scheduleTime,
                { color: decoration.accent },
              ]}
              numberOfLines={1}
            >
              {time}
            </Text>
          ) : null}
          <Text
            style={[
              styles.scheduleTitle,
              isDone ? styles.scheduleTitleDone : null,
            ]}
            numberOfLines={2}
          >
            {row.title}
          </Text>
          <View style={styles.scheduleFooterRow}>
            <View style={styles.scheduleFooterLeft}>
              {row.kind === "event" && participants.length > 0 ? (
                <View style={styles.scheduleParticipantRow}>
                  <Text style={styles.scheduleDetail}>{row.typeLabel}</Text>
                  <View style={styles.scheduleParticipantIcons}>
                    {participants.slice(0, 2).map((participant, index) => (
                      <View
                        key={`${participant.email ?? participant.name}-${index}`}
                        style={[
                          styles.scheduleParticipantIcon,
                          index > 0
                            ? styles.scheduleParticipantIconOverlap
                            : null,
                        ]}
                      >
                        <Text style={styles.scheduleParticipantInitials}>
                          {participantInitials(participant.name)}
                        </Text>
                      </View>
                    ))}
                    {participants.length > 2 ? (
                      <Text style={styles.scheduleParticipantMore}>
                        +{participants.length - 2}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ) : isTask &&
                row.task &&
                !isReminderTask(row.task) &&
                !isLocationTask(row.task) &&
                (row.task.assignments?.length ?? 0) > 0 ? (
                <View style={styles.scheduleParticipantRow}>
                  <Text style={styles.scheduleDetail}>Assigned</Text>
                  <View style={styles.scheduleParticipantIcons}>
                    {(row.task.assignments ?? [])
                      .slice(0, 2)
                      .map((assignment, index) => (
                        <View
                          key={assignment.id}
                          style={[
                            styles.scheduleParticipantIcon,
                            index > 0
                              ? styles.scheduleParticipantIconOverlap
                              : null,
                          ]}
                        >
                          <Text style={styles.scheduleParticipantInitials}>
                            {participantInitials(assignment.user?.name)}
                          </Text>
                        </View>
                      ))}
                    {(row.task.assignments?.length ?? 0) > 2 ? (
                      <Text style={styles.scheduleParticipantMore}>
                        +{(row.task.assignments?.length ?? 0) - 2}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ) : row.detail ? (
                <Text style={styles.scheduleDetail} numberOfLines={1}>
                  {row.detail}
                </Text>
              ) : null}
            </View>
            <View style={styles.scheduleFooterRight}>
              {noteCount > 0 ? (
                <View
                  style={styles.scheduleNotesBadge}
                  accessibilityLabel={`${noteCount} note${noteCount === 1 ? "" : "s"}`}
                  testID={`schedule-task-notes-${row.key}`}
                >
                  <MessageCircle
                    size={11}
                    color={isDone ? "#94A3B8" : "#64748B"}
                    strokeWidth={2.2}
                  />
                  <Text
                    style={[
                      styles.scheduleNotesCount,
                      isDone ? styles.scheduleNotesCountDone : null,
                    ]}
                  >
                    {noteCount}
                  </Text>
                </View>
              ) : null}
              {dueFooter ? (
                <View style={styles.scheduleDueFooter}>
                  <Clock size={11} color={dueFooter.color} strokeWidth={2.2} />
                  <Text
                    style={[styles.scheduleDueText, { color: dueFooter.color }]}
                    numberOfLines={1}
                  >
                    {dueFooter.label}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </Pressable>
      {topTrailingCount > 0 ? (
        <View style={styles.scheduleTopTrailing} pointerEvents="box-none">
          {hasAttachment ? (
            <View
              style={styles.scheduleAttachmentBtn}
              accessibilityLabel="Has attachment"
              testID={`schedule-task-attachment-${row.key}`}
            >
              <Paperclip
                size={14}
                color={isDone ? "#94A3B8" : "#64748B"}
                strokeWidth={2.3}
              />
            </View>
          ) : null}
          {row.onLongPress ? (
            <Pressable
              onPress={(event) => {
                event.stopPropagation?.();
                row.onLongPress?.();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="More actions"
              style={styles.scheduleMenuBtn}
              testID={`schedule-event-menu-${row.key}`}
            >
              <MoreHorizontal size={16} color="#94A3B8" strokeWidth={2.3} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function scheduleParticipants(row: EventRow): EventAttendee[] {
  const people: EventAttendee[] = [...(row.attendees ?? [])];
  if (row.checkInRecipient) people.push(row.checkInRecipient);
  const uniquePeople = new Map<string, EventAttendee>();
  people.forEach((person) => {
    const key =
      person.email?.trim().toLowerCase() ??
      person.name?.trim().toLowerCase() ??
      "";
    if (key && !uniquePeople.has(key)) uniquePeople.set(key, person);
  });
  return [...uniquePeople.values()];
}

function participantInitials(name?: string | null): string {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function overdueDurationLabel(value?: string): string {
  if (!value) return "Overdue";
  const due = new Date(value);
  if (Number.isNaN(due.getTime())) return "Overdue";
  const today = new Date();
  const dueDay = new Date(
    due.getFullYear(),
    due.getMonth(),
    due.getDate(),
  ).getTime();
  const todayDay = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  ).getTime();
  const days = Math.max(1, Math.round((todayDay - dueDay) / 86_400_000));
  return `${days} day${days === 1 ? "" : "s"} overdue`;
}

function ScheduleEventDateTile({
  at,
  accent,
  background,
  border,
  privateEvent = false,
}: {
  at?: string;
  accent: string;
  background: string;
  border: string;
  privateEvent?: boolean;
}) {
  const date = at ? new Date(at) : new Date();
  const valid = !Number.isNaN(date.getTime());
  const month = valid
    ? date.toLocaleDateString("en-US", { month: "short" }).toUpperCase()
    : "—";
  const day = valid
    ? date.toLocaleDateString("en-US", { day: "2-digit" })
    : "—";
  const weekday = valid
    ? date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase()
    : "—";

  return (
    <View
      style={[
        styles.scheduleDateTile,
        { backgroundColor: background, borderColor: border },
      ]}
    >
      <Text style={[styles.scheduleDateTileMonth, { color: accent }]}>
        {month}
      </Text>
      <Text style={styles.scheduleDateTileDay}>{day}</Text>
      <Text style={[styles.scheduleDateTileWeekday, { color: accent }]}>
        {weekday}
      </Text>
      {privateEvent ? (
        <View style={styles.scheduleDateTileLock}>
          <Lock size={9} color={accent} strokeWidth={2.4} />
        </View>
      ) : null}
    </View>
  );
}

function scheduleDueFooter(
  row: EventRow,
  isDone: boolean,
): { label: string; color: string } | null {
  // Events are scheduled, not due — only tasks/reminders get due copy.
  if (isDone || row.kind !== "task" || !row.startDate) return null;
  const due = new Date(row.startDate);
  if (Number.isNaN(due.getTime())) return null;
  const today = new Date();
  const dueDay = new Date(
    due.getFullYear(),
    due.getMonth(),
    due.getDate(),
  ).getTime();
  const todayDay = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  ).getTime();
  const days = Math.round((dueDay - todayDay) / 86_400_000);
  const clock = hasChosenClock(due)
    ? formatTaskDueClock(due) ??
      due.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : null;
  const overdueColor = "#9F1239";
  const dueColor = "#507D9B";

  if (row.overdue || days < 0) {
    if (days === 0 && clock) {
      return { label: `overdue · ${clock}`, color: overdueColor };
    }
    const late = Math.max(1, Math.abs(days));
    return {
      label: clock
        ? `${late} day${late === 1 ? "" : "s"} overdue · ${clock}`
        : `${late} day${late === 1 ? "" : "s"} overdue`,
      color: overdueColor,
    };
  }
  if (days === 0) {
    return {
      label: clock ? `due ${clock}` : "due today",
      color: dueColor,
    };
  }
  if (days === 1) {
    return {
      label: clock ? `due tomorrow · ${clock}` : "due tomorrow",
      color: dueColor,
    };
  }
  if (days < 7) {
    return {
      label: clock
        ? `due in ${days} days · ${clock}`
        : `due in ${days} days`,
      color: dueColor,
    };
  }
  const dateLabel = due.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return {
    label: clock ? `due ${dateLabel} · ${clock}` : `due ${dateLabel}`,
    color: dueColor,
  };
}

type HolidayCardDecoration = {
  emoji: string;
  flourish: string;
  image?: ImageSourcePropType;
  background: string;
  iconBackground: string;
  border: string;
  accent: string;
};

function scheduleItemDecoration(
  kind: HomeTodayItemType,
): HolidayCardDecoration {
  switch (kind) {
    case "meeting":
      return {
        emoji: "",
        flourish: "",
        background: "#F7F3FF",
        iconBackground: "#E9DDFF",
        border: "#D8C7F5",
        accent: "#7C3AED",
      };
    case "check_in":
      return {
        emoji: "",
        flourish: "",
        background: "#F0F9FF",
        iconBackground: "#D8F0FC",
        border: "#BBDDEC",
        accent: "#167A9F",
      };
    case "external":
      return {
        emoji: "",
        flourish: "",
        background: "#F2F7FF",
        iconBackground: "#DCEAFF",
        border: "#C5D9F2",
        accent: "#356AA0",
      };
    case "task":
    case "reminder":
      return {
        emoji: "",
        flourish: "",
        background: "#F1FAF5",
        iconBackground: "#D9F1E3",
        border: "#BFDFC9",
        accent: "#278052",
      };
    case "holiday":
      return holidayCardDecoration("");
    case "event":
    default:
      return {
        emoji: "",
        flourish: "",
        background: "#EAF1FE",
        iconBackground: "#DBE7FE",
        border: "#BFDBFE",
        accent: "#2563EB",
      };
  }
}

function privateCardDecoration(): HolidayCardDecoration {
  return {
    emoji: "",
    flourish: "",
    background: "#F8FAFC",
    iconBackground: "#EEF2F7",
    border: "#D7DEE8",
    accent: "#475569",
  };
}

function completedCardDecoration(): HolidayCardDecoration {
  return {
    emoji: "",
    flourish: "",
    background: "#F8FAFC",
    iconBackground: "#EEF2F6",
    border: "#DCE3EC",
    accent: "#64748B",
  };
}

function holidayCardDecoration(name: string): HolidayCardDecoration {
  const normalized = name.toLowerCase();
  if (normalized.includes("new year")) {
    return {
      emoji: "🎉",
      flourish: "✦",
      image: HOLIDAY_ART.newYear,
      background: "#F7F5FF",
      iconBackground: "#EDE9FE",
      border: "#DDD6FE",
      accent: "#6D28D9",
    };
  }
  if (normalized.includes("mlk") || normalized.includes("martin luther")) {
    return {
      emoji: "✨",
      flourish: "✦",
      image: HOLIDAY_ART.mlk,
      background: "#FFFBEB",
      iconBackground: "#FEF3C7",
      border: "#FDE68A",
      accent: "#A16207",
    };
  }
  if (normalized.includes("president")) {
    return {
      emoji: "★",
      flourish: "•",
      image: HOLIDAY_ART.presidents,
      background: "#F8FAFC",
      iconBackground: "#E2E8F0",
      border: "#CBD5E1",
      accent: "#475569",
    };
  }
  if (normalized.includes("memorial")) {
    return {
      emoji: "🇺🇸",
      flourish: "★",
      image: HOLIDAY_ART.memorial,
      background: "#F8FAFC",
      iconBackground: "#E8EEF8",
      border: "#CBD5E1",
      accent: "#375A7F",
    };
  }
  if (normalized.includes("juneteenth")) {
    return {
      emoji: "✊🏾",
      flourish: "✦",
      image: HOLIDAY_ART.juneteenth,
      background: "#FFF8F1",
      iconBackground: "#FDE8D2",
      border: "#F5CBA7",
      accent: "#9A4A21",
    };
  }
  if (normalized.includes("independence")) {
    return {
      emoji: "🇺🇸",
      flourish: "★",
      image: HOLIDAY_ART.independence,
      background: "#F5F8FC",
      iconBackground: "#E5EDF8",
      border: "#C9D7EA",
      accent: "#315E8A",
    };
  }
  if (normalized.includes("labor")) {
    return {
      emoji: "🛠️",
      flourish: "•",
      image: HOLIDAY_ART.labor,
      background: "#F7F7F5",
      iconBackground: "#EAEAE6",
      border: "#D7D7D0",
      accent: "#5F625A",
    };
  }
  if (
    normalized.includes("columbus") ||
    normalized.includes("indigenous peoples")
  ) {
    return {
      emoji: "🧭",
      flourish: "•",
      image: HOLIDAY_ART.columbus,
      background: "#F5FAF8",
      iconBackground: "#E1F0EA",
      border: "#C6DED4",
      accent: "#3F6F5D",
    };
  }
  if (normalized.includes("veteran")) {
    return {
      emoji: "🎖️",
      flourish: "★",
      image: HOLIDAY_ART.veterans,
      background: "#F7F8F5",
      iconBackground: "#E8EBDF",
      border: "#D2D8C2",
      accent: "#586B3F",
    };
  }
  if (normalized.includes("thanksgiving")) {
    return {
      emoji: "🍂",
      flourish: "✦",
      image: HOLIDAY_ART.thanksgiving,
      background: "#FFF8F0",
      iconBackground: "#FCE8D3",
      border: "#F2CEAA",
      accent: "#9A5B24",
    };
  }
  if (normalized.includes("christmas")) {
    return {
      emoji: "🎄",
      flourish: "✦",
      image: HOLIDAY_ART.christmas,
      background: "#F4FAF6",
      iconBackground: "#E0F1E5",
      border: "#BFDDC8",
      accent: "#39734B",
    };
  }
  return {
    emoji: "🎊",
    flourish: "✦",
    image: HOLIDAY_ART.newYear,
    background: "#F8FAFC",
    iconBackground: "#EEF2F6",
    border: "#DCE3EC",
    accent: "#64748B",
  };
}

function CompactEventCard({
  title,
  detail,
  overdue,
  width,
  onLongPress,
}: {
  title: string;
  detail: string;
  overdue?: boolean;
  width: number;
  onLongPress?: () => void;
}) {
  return (
    <Pressable
      onLongPress={onLongPress}
      delayLongPress={400}
      style={{
        width,
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 10,
        backgroundColor: colors.surface,
        borderRadius: radii.sm,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{ fontSize: 13, fontWeight: "600", color: colors.textPrimary }}
          numberOfLines={1}
        >
          {title}
        </Text>
        <Text
          style={{ fontSize: 11, color: colors.textMuted, marginTop: 1 }}
          numberOfLines={1}
        >
          {detail}
          {overdue ? <Text style={styles.overdue}> · Overdue</Text> : null}
        </Text>
      </View>
    </Pressable>
  );
}

function buildEventRows(
  dayHolidays: USFederalHoliday[],
  dayEvents: CalendarEvent[],
  dayTasks: Task[],
  members: TeamMember[],
  onEventLongPress?: (event: CalendarEvent) => void,
  onEventPress?: (event: CalendarEvent) => void,
  onHolidayPress?: (holiday: USFederalHoliday) => void,
  canManageEvent?: (event: CalendarEvent) => boolean,
  onTaskPress?: (task: Task) => void,
  onTaskLongPress?: (task: Task) => void,
  calendarDayMode?: Props["calendarDayMode"],
  selectedDayIso?: string | null,
): EventRow[] {
  const holidayRows: EventRow[] = dayHolidays.map((h) => ({
    key: `holiday-${h.name}`,
    title: h.name,
    detail: "Holiday",
    timeLabel: "All",
    timeMeridiem: "day",
    timeEnd: undefined,
    allDay: true,
    typeLabel: "Holiday",
    accentColor: CALENDAR_EVENT_COLORS.holiday,
    kind: "holiday" as const,
    iconKind: "holiday" as const,
    canManage: false,
    holiday: h,
    onPress: onHolidayPress ? () => onHolidayPress(h) : undefined,
  }));

  const eventRows: EventRow[] = dayEvents.map((ev) => {
    const timed = eventShowsScheduledTime(ev);
    const isExternal = ev.isExternal === true;
    const isOneOnOne = !isExternal && ev.isOneOnOne === true;
    const isPrivate = isExternal ? true : ev.isHidden === true;
    const approvalLabel =
      ev.approvalStatus === "pending"
        ? "Pending approval"
        : ev.approvalStatus === "rejected"
          ? "Not approved"
          : null;
    const canManage = isExternal
      ? false
      : canManageEvent
        ? canManageEvent(ev)
        : true;
    const checkInRecipient = isOneOnOne
      ? members.find((member) => member.userId === ev.oneOnOneMemberUserId)
          ?.user
      : undefined;
    const assignedAttendees: EventAttendee[] = (ev.assigneeIds ?? []).flatMap(
      (id) => {
        const user = members.find((member) => member.userId === id)?.user;
        return user ? [user] : [];
      },
    );
    const attendees = uniqueAttendees([
      ...assignedAttendees,
      ...(checkInRecipient ? [checkInRecipient] : []),
    ]);
    const description = ev.description?.trim().split("\n")[0]?.trim() ?? "";
    const kindHint = isExternal
      ? "Outlook"
      : isOneOnOne
        ? "Check-in"
        : isPrivate
          ? ev.isVideoMeeting
            ? "Private meeting"
            : "Private"
          : ev.isVideoMeeting
            ? "Meeting"
            : "Event";
    const clock = timed
      ? formatClockParts(ev.startDate)
      : { time: "All", meridiem: "day" };
    // Meetings/check-ins keep a person on the subtitle; plain events leave
    // organizer/attendees for the detail sheet.
    const personLabel =
      firstName(checkInRecipient) ?? firstName(attendees[0]);
    const multiDayLabel = multiDayEventRangeLabel(ev);
    const baseDetail = approvalLabel
      ? approvalLabel
      : ev.isVideoMeeting
        ? personLabel
          ? `Meeting · ${personLabel}`
          : "Meeting"
        : isOneOnOne
          ? personLabel
            ? `Check-in · ${personLabel}`
            : "Check-in"
          : isExternal
            ? "Event · Outlook"
            : "Event";
    const detail = multiDayLabel
      ? `${baseDetail} · ${multiDayLabel}`
      : baseDetail;
    const showAttendees =
      attendees.length > 1 || (attendees.length === 1 && Boolean(description));
    return {
      key: ev.id,
      title: ev.title,
      detail,
      timeLabel: clock.time,
      timeMeridiem: clock.meridiem || undefined,
      timeEnd: timed && ev.endDate ? formatClock(ev.endDate) : null,
      typeLabel: kindHint,
      accentColor: colors.brand,
      kind: "event" as const,
      iconKind: isExternal
        ? "external"
        : isOneOnOne
          ? "check_in"
          : ev.isVideoMeeting
            ? "meeting"
            : "event",
      allDay: !timed,
      detailColor:
        ev.approvalStatus === "pending"
          ? "#B45309"
          : ev.approvalStatus === "rejected"
            ? "#B91C1C"
            : undefined,
      overdue: timed && instantHasPassed(ev.endDate ?? ev.startDate),
      isVideoMeeting: ev.isVideoMeeting,
      isPrivate,
      isExternal,
      attendees: showAttendees ? attendees : undefined,
      startDate: ev.startDate,
      endDate: ev.endDate ?? null,
      canManage,
      event: ev,
      onLongPress:
        canManage && onEventLongPress ? () => onEventLongPress(ev) : undefined,
      onPress: onEventPress ? () => onEventPress(ev) : undefined,
    };
  });

  const taskRows: EventRow[] = dayTasks.map((task) => {
    const isReminder = isReminderTask(task);
    const isCompleted = task.status === "done";
    const clock = calendarDayMode === "agenda" && task.dueDate && isDateOnlyOrUtcMidnight(task.dueDate)
      ? { main: "Any time", sub: "" }
      : scheduleTimeParts({ at: task.dueDate, taskLike: true, done: true });
    const dueDay = task.dueDate ? datedItemLocalIso(task.dueDate) : null;
    const dueYear = dueDay?.slice(0, 4);
    const time =
      calendarDayMode === "overdue" && dueDay
        ? {
            main: new Date(`${dueDay}T12:00:00`).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            }),
            sub: dueDay === selectedDayIso
              ? `${clock.main} ${clock.sub}`.trim()
              : dueYear === selectedDayIso?.slice(0, 4) ? "" : dueYear ?? "",
          }
        : clock;
    const isLocation = isLocationTask(task);
    const person = (task.assignments ?? [])
      .map((assignment) => assignment.user?.name?.trim().split(/\s+/)[0])
      .find((name) => Boolean(name));
    const detail = isReminder
      ? "Reminder"
      : isLocation
        ? `Workspace task · ${calendarDayMode === "overdue" && person ? person : "Anyone"}`
        : person
          ? `Assigned · ${person}`
          : "Assigned task";
    return {
      key: `task-${task.id}`,
      title: task.title,
      detail,
      timeLabel: time.main,
      timeMeridiem: time.sub || undefined,
      typeLabel: isReminder
        ? "Reminder"
        : isLocation
          ? "Workspace task"
          : "Assigned task",
      accentColor: CALENDAR_EVENT_COLORS.task,
      kind: "task" as const,
      iconKind: isReminder ? "reminder" : "task",
      allDay: false,
      isCompleted,
      overdue: !calendarDayMode && !isCompleted && instantHasPassed(task.dueDate),
      isReminder,
      priority: task.priority,
      startDate: task.dueDate ?? undefined,
      canManage: false,
      task,
      onPress: onTaskPress ? () => onTaskPress(task) : undefined,
      onLongPress: onTaskLongPress ? () => onTaskLongPress(task) : undefined,
    };
  });

  const rows = [...holidayRows, ...eventRows, ...taskRows];
  if (calendarDayMode === "overdue") return rows;
  if (calendarDayMode === "agenda") {
    const start = (row: EventRow) => {
      if (!row.startDate) return 0;
      if (row.kind === "task" && isDateOnlyOrUtcMidnight(row.startDate)) {
        return new Date(`${datedItemLocalIso(row.startDate)}T23:59:59`).getTime();
      }
      return new Date(row.startDate).getTime();
    };
    return rows.sort((a, b) =>
      Number(Boolean(b.allDay)) - Number(Boolean(a.allDay)) ||
      start(a) - start(b) ||
      a.title.localeCompare(b.title),
    );
  }
  return rows.sort((a, b) =>
    compareAgendaOrder(
      {
        kind: a.kind,
        allDay: a.allDay,
        startMs: a.startDate ? new Date(a.startDate).getTime() : 0,
        title: a.title,
      },
      {
        kind: b.kind,
        allDay: b.allDay,
        startMs: b.startDate ? new Date(b.startDate).getTime() : 0,
        title: b.title,
      },
    ),
  );
}

export function EventsSection({
  dayEvents,
  dayHolidays,
  dayTasks = [],
  members = [],
  selectedDayIso,
  variant = "carousel",
  agendaStatus,
  calendarDayMode,
  plainDayRows: _plainDayRows = false,
  embedded = false,
  fillRemaining = false,
  scrollEnabled = true,
  listPaddingBottom = 4,
  emptyStateBottomInset = 0,
  refreshControl,
  footer,
  canManageEvent,
  onEventLongPress,
  onEventPress,
  onHolidayPress,
  onTaskPress,
  onTaskLongPress,
  onToggleTask: _onToggleTask,
  onAddEvent,
  selectedRowKey = null,
}: Props) {
  const dayListRef = useRef<ScrollView>(null);
  const rowOffsets = useRef<Record<string, number>>({});
  const scrolledDay = useRef<string | null>(null);
  const [listContentHeight, setListContentHeight] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(0);
  const [listScrollOffset, setListScrollOffset] = useState(0);

  const rows = buildEventRows(
    dayHolidays,
    dayEvents,
    variant === "dayList" || variant === "scheduleAgenda" ? dayTasks : [],
    members,
    onEventLongPress,
    onEventPress,
    onHolidayPress,
    canManageEvent,
    onTaskPress,
    onTaskLongPress,
    calendarDayMode,
    selectedDayIso,
  );
  const eventCount = dayHolidays.length + dayEvents.length;
  const taskCount =
    variant === "dayList" || variant === "scheduleAgenda"
      ? dayTasks.length
      : 0;
  const estimatedListContentHeight = rows.length * 44 + listPaddingBottom;
  const effectiveListContentHeight = Math.max(
    listContentHeight,
    estimatedListContentHeight,
  );
  const showDayListScrollHint =
    variant === "dayList" &&
    scrollEnabled &&
    listViewportHeight > 0 &&
    effectiveListContentHeight > listViewportHeight + 8 &&
    listScrollOffset < effectiveListContentHeight - listViewportHeight - 8;

  const viewingToday =
    variant === "dayList" &&
    scrollEnabled &&
    selectedDayIso != null &&
    selectedDayIso === toLocalIso(new Date());

  const scrollDayToNow = (allowEnd = false) => {
    if (!viewingToday || !selectedDayIso || !dayListRef.current) return;
    if (scrolledDay.current === selectedDayIso) return;
    const anchor = rows.find((row) => rowStillAhead(row, Date.now()));
    if (!anchor) {
      if (!allowEnd || rows.length === 0) return;
      dayListRef.current.scrollToEnd({ animated: false });
      scrolledDay.current = selectedDayIso;
      return;
    }
    const y = rowOffsets.current[anchor.key];
    if (y == null) return;
    dayListRef.current.scrollTo({ y: Math.max(0, y), animated: false });
    scrolledDay.current = selectedDayIso;
    setListScrollOffset(y);
  };

  useEffect(() => {
    scrolledDay.current = null;
    setListScrollOffset(0);
  }, [selectedDayIso]);

  useEffect(() => {
    if (!viewingToday) {
      if (variant === "dayList" && selectedDayIso) {
        dayListRef.current?.scrollTo({ y: 0, animated: false });
      }
      return;
    }
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!cancelled) scrollDayToNow(true);
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [selectedDayIso, variant, viewingToday, rows.length]);

  if (variant === "scheduleAgenda") {
    const date = selectedDayIso
      ? new Date(`${selectedDayIso}T12:00:00`)
      : new Date();
    const iso = selectedDayIso ?? toLocalIso(date);
    const today = new Date();
    const todayIso = toLocalIso(today);
    const tomorrow = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + 1,
    );
    const tomorrowIso = toLocalIso(tomorrow);
    const badge =
      agendaStatus === "overdue"
        ? "Tasks"
        : iso === todayIso
          ? "Today"
          : iso === tomorrowIso
            ? "Tomorrow"
            : null;

    if (rows.length === 0) return null;

    return (
      <View style={styles.scheduleDay} testID={`schedule-day-${iso}`}>
        <View style={styles.scheduleDate}>
          <Text style={styles.scheduleWeekday}>
            {agendaStatus === "overdue"
              ? "DUE"
              : date
                  .toLocaleDateString("en-US", { weekday: "short" })
                  .toUpperCase()}
          </Text>
          <Text style={styles.scheduleDayNumber}>
            {agendaStatus === "overdue"
              ? rows.length
              : date.toLocaleDateString("en-US", { day: "2-digit" })}
          </Text>
          {badge ? (
            <Text style={styles.scheduleBadgeText}>{badge}</Text>
          ) : null}
        </View>
        <View style={styles.scheduleCards}>
          {rows.map((row) => (
            <ScheduleAgendaEventCard
              key={row.key}
              row={row}
              selected={selectedRowKey === row.key}
            />
          ))}
        </View>
      </View>
    );
  }

  if (variant === "dayList") {
    const dayLabel = selectedDayIso
      ? new Date(`${selectedDayIso}T12:00:00`).toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        })
      : "Select a day";
    const shortDayLabel = selectedDayIso
      ? new Date(`${selectedDayIso}T12:00:00`).toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
        })
      : undefined;
    const totalItems = eventCount + taskCount;
    const countLabel =
      totalItems === 0
        ? "0 events"
        : `${totalItems} event${totalItems === 1 ? "" : "s"}`;

    return (
      <View
        style={{
          marginHorizontal: embedded ? 0 : SECTION_HORIZONTAL_PADDING,
          marginTop: embedded ? 0 : WS.sectionGap,
          marginBottom: 0,
          flex: fillRemaining ? 1 : undefined,
          minHeight: fillRemaining ? 0 : undefined,
        }}
      >
        {embedded ? null : (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 6,
              flexShrink: 0,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: "700",
                color: colors.textPrimary,
                flex: 1,
                paddingRight: 8,
              }}
              numberOfLines={1}
            >
              {dayLabel}
            </Text>
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: colors.textPrimary,
              }}
            >
              {countLabel}
            </Text>
          </View>
        )}

        {rows.length === 0 ? (
          <View
            style={{
              flex: 1,
              minHeight: 0,
              alignSelf: "stretch",
              marginBottom: emptyStateBottomInset,
            }}
            testID="calendar-day-empty-wrap"
          >
            <CalendarDayEmptyState
              dayLabel={shortDayLabel}
              onAdd={onAddEvent}
            />
          </View>
        ) : (
          <View style={{ flex: fillRemaining ? 1 : undefined, minHeight: 0 }}>
            <ScrollView
              ref={dayListRef}
              style={{ flex: fillRemaining ? 1 : undefined }}
              scrollEnabled={scrollEnabled}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              refreshControl={refreshControl}
              onContentSizeChange={(_width, height) =>
                setListContentHeight(height)
              }
              onLayout={(event) =>
                setListViewportHeight(event.nativeEvent.layout.height)
              }
              onScroll={(event) =>
                setListScrollOffset(event.nativeEvent.contentOffset.y)
              }
              scrollEventThrottle={16}
              contentContainerStyle={{
                paddingBottom: listPaddingBottom,
                gap: CARD_GAP,
                flexGrow: fillRemaining ? 1 : undefined,
              }}
            >
              {rows.map((row, index) => {
                // Holiday hero cards sit outside the rail — timeline edges
                // skip them so the line still joins event/task markers cleanly.
                let prev = index - 1;
                while (prev >= 0 && rows[prev]?.kind === "holiday") prev -= 1;
                let next = index + 1;
                while (next < rows.length && rows[next]?.kind === "holiday") {
                  next += 1;
                }
                return (
                  <View
                    key={row.key}
                    onLayout={(event) => {
                      rowOffsets.current[row.key] = event.nativeEvent.layout.y;
                      scrollDayToNow();
                    }}
                  >
                    <DayListEventCard
                      row={row}
                      isFirst={prev < 0}
                      isLast={next >= rows.length}
                      overdueDates={calendarDayMode === "overdue"}
                    />
                  </View>
                );
              })}
            </ScrollView>
            {showDayListScrollHint ? (
              <View
                pointerEvents="box-none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 8,
                  alignItems: "center",
                  zIndex: 20,
                }}
              >
                <Pressable
                  onPress={() =>
                    dayListRef.current?.scrollTo({
                      y: Math.min(
                        listScrollOffset + 72,
                        Math.max(
                          0,
                          effectiveListContentHeight - listViewportHeight,
                        ),
                      ),
                      animated: true,
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Scroll to more calendar items"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "#FFFFFF",
                    borderWidth: 1,
                    borderColor: "#E2E6EF",
                    shadowColor: "#1E1B4B",
                    shadowOpacity: 0.16,
                    shadowRadius: 10,
                    shadowOffset: { width: 0, height: 4 },
                    elevation: 6,
                  }}
                  testID="calendar-items-scroll-hint"
                >
                  <ChevronDown size={16} color="#4361EE" strokeWidth={2.5} />
                </Pressable>
              </View>
            ) : null}
          </View>
        )}
        {footer}
      </View>
    );
  }

  return (
    <View
      style={{ marginHorizontal: SECTION_HORIZONTAL_PADDING, marginTop: 4 }}
    >
      <View style={{ marginBottom: 3, minHeight: 16 }}>
        <Text style={typography.sectionLabel}>Events</Text>
      </View>

      {rows.length === 0 ? (
        <View
          style={{
            minHeight: 48,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 10,
            gap: 6,
            backgroundColor: colors.surface,
            borderRadius: radii.sm,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
          }}
        >
          <Clock size={12} color={colors.textMuted} />
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            No events for this day
          </Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 6, paddingRight: 4 }}
        >
          {rows.map((row) => (
            <CompactEventCard
              key={row.key}
              title={row.title}
              detail={row.detail}
              overdue={row.kind === "task" && row.overdue}
              width={220}
              onLongPress={row.onLongPress}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  scheduleDay: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 4,
    paddingVertical: 4,
  },
  scheduleDate: {
    width: 36,
    alignItems: "flex-end",
    paddingTop: 2,
    paddingRight: 2,
    alignSelf: "flex-start",
  },
  scheduleWeekday: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: "700",
    color: "#94A3B8",
    letterSpacing: 0.4,
  },
  scheduleDayNumber: {
    marginTop: 0,
    fontSize: 16,
    lineHeight: 18,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.4,
  },
  scheduleBadgeText: {
    marginTop: 2,
    fontSize: 8.5,
    lineHeight: 10,
    fontWeight: "700",
    color: "#94A3B8",
  },
  scheduleCards: {
    flex: 1,
    alignSelf: "stretch",
    minWidth: 0,
    gap: 6,
  },
  scheduleCard: {
    width: "100%",
    alignSelf: "stretch",
    minHeight: 68,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E4E7EC",
    backgroundColor: "#FFFFFF",
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
    overflow: "hidden",
  },
  selectionRail: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: MASTER_DETAIL_SELECTION_RAIL,
    zIndex: 2,
  },
  scheduleCardPressable: {
    width: "100%",
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  scheduleTopTrailing: {
    position: "absolute",
    top: 6,
    right: 6,
    flexDirection: "row",
    alignItems: "center",
  },
  scheduleAttachmentBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  scheduleMenuBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  dayListHolidayWrap: {
    marginTop: 4,
    marginBottom: 4,
  },
  holidayHeroCard: {
    width: "100%",
    minHeight: 56,
    alignSelf: "stretch",
    overflow: "hidden",
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: "#173B2A",
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  holidayHeroPressable: {
    width: "100%",
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  holidayHeroCopy: {
    flex: 1,
    minWidth: 0,
  },
  holidayHeroMeta: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  holidayAllDayPill: {
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.92)",
  },
  holidayAllDayText: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: "800",
  },
  holidayHeroTitle: {
    fontSize: 14,
    lineHeight: 17,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.2,
  },
  holidayHeroDetail: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.74)",
  },
  scheduleIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  scheduleDateTile: {
    width: 48,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    paddingTop: 3,
    paddingBottom: 4,
    overflow: "hidden",
  },
  scheduleDateTileMonth: {
    fontSize: 8,
    lineHeight: 9,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  scheduleDateTileDay: {
    marginTop: 1,
    fontSize: 18,
    lineHeight: 20,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.4,
  },
  scheduleDateTileWeekday: {
    marginTop: 1,
    fontSize: 8,
    lineHeight: 9,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  scheduleDateTileLock: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  scheduleCopy: {
    flex: 1,
    minWidth: 0,
  },
  scheduleFooterRow: {
    marginTop: 4,
    minHeight: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  scheduleFooterLeft: {
    flex: 1,
    minWidth: 0,
  },
  scheduleFooterRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  scheduleNotesBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    flexShrink: 0,
  },
  scheduleNotesCount: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
    color: "#64748B",
  },
  scheduleNotesCountDone: {
    color: "#94A3B8",
  },
  scheduleDueFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  scheduleDueText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "600",
    color: "#507D9B",
  },
  scheduleTime: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "700",
    color: "#64748B",
  },
  scheduleTitle: {
    marginTop: 1,
    fontSize: 13.5,
    lineHeight: 16,
    fontWeight: "700",
    color: "#0F172A",
  },
  scheduleTitleDone: {
    color: "#94A3B8",
    textDecorationLine: "line-through",
  },
  scheduleDetail: {
    marginTop: 2,
    fontSize: 10.5,
    lineHeight: 13,
    color: "#64748B",
  },
  scheduleParticipantRow: {
    minHeight: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  scheduleParticipantIcons: {
    flexDirection: "row",
    alignItems: "center",
  },
  scheduleParticipantIcon: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  scheduleParticipantIconOverlap: {
    marginLeft: -4,
  },
  scheduleParticipantInitials: {
    fontSize: 7.5,
    lineHeight: 10,
    fontWeight: "800",
    color: "#475569",
  },
  scheduleParticipantMore: {
    marginLeft: 3,
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: "700",
    color: "#64748B",
  },
  title: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  detail: {
    marginTop: 1,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "400",
    color: colors.textSecondary,
  },
  overdue: {
    color: "#9F1239",
    fontWeight: "600",
  },
});
