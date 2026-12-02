import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import Svg, { Path } from "react-native-svg";
import {
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronDown,
  Plus,
  Square,
} from "lucide-react-native";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/api";
import {
  TODAY_ITEM_PRESENTATION,
  editTodayItem,
  isTaskLike,
  overdueLabel,
  todayItemHasClock,
} from "@/lib/home-today-item";
import { instantHasPassed, scheduleTimeParts } from "@/lib/schedule-time";
import type { CalendarEvent, HomeTodayItem } from "@/lib/types";
import { CheckBurst } from "@/components/schedule/CheckBurst";
import { TimelineRow } from "@/components/schedule/TimelineRow";
import { EventPreviewSheet } from "@/components/workspace/EventPreviewSheet";
import { videoCallHref } from "@/lib/meeting-navigation";
import { cardSurface } from "@/components/home/home-card-styles";
import { Button, buttonInk, PanelHeader } from "@/components/ui";
import { useTeamStore } from "@/lib/state/team-store";
import { colors, palette } from "@/theme";

type Props = {
  items: HomeTodayItem[];
  pending: boolean;
  onInfo?: () => void;
  variant?: "default" | "alenio";
  /**
   * Wide Home: stretch Today to the Insight column beside it. Items scroll
   * inside once they pass that height.
   */
  fill?: boolean;
  /** When the member has 2+ workspaces, show which one each row belongs to. */
  showWorkspace?: boolean;
};

type RowState = "past" | "late" | "next" | "later";
type Lane = "past" | "late" | "open";

const PURPLE = palette.violet;
const LATE = "#9F1239";

/** On a phone the card shows this many rows, then the rest scroll. */
const VISIBLE_ROWS = 3;
const ROW_FALLBACK = 44;

export function HomeTodayCard({
  items,
  pending,
  fill = false,
  variant = "default",
  showWorkspace = false,
}: Props) {
  const queryClient = useQueryClient();
  const [previewEvent, setPreviewEvent] = useState<CalendarEvent | null>(null);
  const previewRequest = useRef<string | null>(null);
  const [rowHeights, setRowHeights] = useState<Record<string, number>>({});
  const [moreBelow, setMoreBelow] = useState(false);
  const scrollMetrics = useRef({ y: 0, view: 0, content: 0 });
  const now = Date.now();
  const lanes = items.map((item) => laneFor(item, now));
  const byTime = (a: HomeTodayItem, b: HomeTodayItem) =>
    new Date(a.startAt).getTime() - new Date(b.startAt).getTime();
  const active = items
    .filter((_item, index) => lanes[index] !== "past")
    .sort(byTime);
  const activeLanes = active.map((item) => laneFor(item, now));
  const nextIndex = nextUpIndex(active, activeLanes, now);
  const dateLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const closePreview = () => {
    previewRequest.current = null;
    setPreviewEvent(null);
  };
  const openScheduleItem = (item: HomeTodayItem) => {
    if (isTaskLike(item)) {
      const teamId = item.workspace?.id;
      if (!teamId) return;
      router.push({
        pathname: "/task-detail",
        params: { taskId: item.id, teamId },
      });
      return;
    }
    const draft = previewFromTodayItem(item);
    previewRequest.current = item.id;
    setPreviewEvent(draft);
    const teamId = item.workspace?.id;
    if (!teamId || item.type === "external" || item.type === "holiday") return;
    void queryClient
      .fetchQuery({
        queryKey: ["calendar-events", teamId],
        queryFn: () => api.get<CalendarEvent[]>(`/api/teams/${teamId}/events`),
      })
      .then((events) => {
        if (previewRequest.current !== item.id) return;
        const found = events.find((event) => event.id === item.id);
        if (found) setPreviewEvent(found);
      })
      .catch(() => {});
  };
  const displayKeys = [
    ...active.map((item) => `${item.type}-${item.id}`),
  ];
  const overflow = displayKeys.length > VISIBLE_ROWS;
  const scrolls = fill || overflow;
  const visibleKeys = displayKeys.slice(0, VISIBLE_ROWS);
  const measuredHeights = visibleKeys.map((key) => rowHeights[key]);
  const listMaxHeight = measuredHeights.every((height) => height != null)
    ? measuredHeights.reduce((sum, height) => sum + (height ?? 0), 0) + 8
    : VISIBLE_ROWS * ROW_FALLBACK;
  const noteRowHeight = (key: string, height: number) => {
    const next = Math.round(height);
    setRowHeights((current) =>
      current[key] === next ? current : { ...current, [key]: next },
    );
  };
  const noteScroll = (patch: { y?: number; view?: number; content?: number }) => {
    const next = { ...scrollMetrics.current, ...patch };
    scrollMetrics.current = next;
    if (next.view <= 0 || next.content <= 0) return;
    const more =
      next.content > next.view + 12 && next.y + next.view < next.content - 12;
    setMoreBelow((current) => (current === more ? current : more));
  };
  const itemRow = (
    item: HomeTodayItem,
    index: number,
    isFirst: boolean,
    isLast: boolean,
  ) => {
    const lane = activeLanes[index];
    const state: RowState =
      lane === "late"
        ? "late"
        : index === nextIndex
          ? "next"
          : "later";
    const key = `${item.type}-${item.id}`;
    return (
      <TodayRow
        key={key}
        item={item}
        state={state}
        isFirst={isFirst}
        isLast={isLast}
        showWorkspace={showWorkspace}
        onOpen={() => openScheduleItem(item)}
        onLongPress={
          isTaskLike(item) ? () => editTodayItem(item) : undefined
        }
        onHeight={(height) => noteRowHeight(key, height)}
      />
    );
  };
  const firstKey = displayKeys[0];
  const lastKey = displayKeys[displayKeys.length - 1];
  const timelineRows = active.map((item, index) => {
    const key = `${item.type}-${item.id}`;
    return itemRow(item, index, key === firstKey, key === lastKey);
  });

  if (!pending && active.length === 0) {
    return <EmptyTodayCard fill={fill} />;
  }

  return (
    <View
      style={[
        styles.card,
        variant === "alenio" ? styles.cardAlenio : null,
        fill ? styles.cardWide : null,
      ]}
      testID="home-today-section"
    >
      <PanelHeader
        title="Today"
        subtitle={dateLabel}
        icon={<CalendarDays size={16} color={PURPLE} strokeWidth={2.2} />}
        style={styles.header}
      />

      {pending ? null : active.length > 0 ? (
        <View style={fill ? styles.timelineFill : undefined}>
            {scrolls ? (
              <ScrollView
                style={fill ? styles.timelineScroll : { maxHeight: listMaxHeight }}
                contentContainerStyle={styles.timeline}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
                scrollEventThrottle={16}
                onLayout={(event) =>
                  noteScroll({ view: event.nativeEvent.layout.height })
                }
                onContentSizeChange={(_width, height) =>
                  noteScroll({ content: height })
                }
                onScroll={(event) => {
                  const { contentOffset, contentSize, layoutMeasurement } =
                    event.nativeEvent;
                  noteScroll({
                    y: contentOffset.y,
                    view: layoutMeasurement.height,
                    content: contentSize.height,
                  });
                }}
                testID="home-today-list"
              >
                {timelineRows}
              </ScrollView>
            ) : (
              <View style={styles.timeline} testID="home-today-list">
                {timelineRows}
              </View>
            )}
            {scrolls && moreBelow ? (
              <View pointerEvents="none" style={styles.moreCue}>
                <View style={styles.moreCircle} accessibilityLabel="More on today's schedule">
                  <ChevronDown size={16} color={PURPLE} strokeWidth={2.6} />
                </View>
              </View>
            ) : null}
        </View>
      ) : null}

      {fill ? <Hills /> : null}

      <EventPreviewSheet
        visible={!!previewEvent}
        event={previewEvent}
        onClose={closePreview}
        onJoin={
          previewEvent?.isVideoMeeting
            ? () => {
                const event = previewEvent;
                closePreview();
                router.push(videoCallHref(event.id, event.title));
              }
            : undefined
        }
      />
    </View>
  );
}

function todayDateLabel() {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function todayIsoDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function EmptyTodayCard({ fill = false }: { fill?: boolean }) {
  const activeTeamId = useTeamStore((state) => state.activeTeamId);
  const addToToday = () => {
    if (!activeTeamId) return;
    router.push({
      pathname: "/create-task",
      params: {
        teamId: activeTeamId,
        initialDueDate: todayIsoDate(),
        kind: "reminder",
      },
    });
  };

  if (fill) {
    return (
      <View style={styles.emptyTall} testID="home-today-empty">
        <PanelHeader
          title="Today"
          subtitle={todayDateLabel()}
          icon={<CalendarDays size={16} color={PURPLE} strokeWidth={2.2} />}
          style={styles.header}
        />
        <View style={styles.emptyTallBody}>
          <View style={styles.emptyMark}>
            <CalendarCheck size={26} color={PURPLE} strokeWidth={2.1} />
          </View>
          <Text style={styles.emptyCaughtTitle}>You're all caught up</Text>
          <Text style={styles.emptyCaughtBody}>
            No activities or check-ins scheduled for today.
          </Text>
          <Button
            variant="soft"
            label="Add to today"
            onPress={addToToday}
            icon={<Plus size={14} color={buttonInk("soft")} strokeWidth={2.4} />}
            testID="home-today-add"
            style={styles.emptyAdd}
          />
        </View>
        <Hills />
      </View>
    );
  }

  return (
    <LinearGradient
      colors={["#FBFAFF", "#F5F1FF", "#EEE9FF"]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={styles.emptyCard}
      testID="home-today-empty"
    >
      <View style={styles.emptyCalendar}>
        <CalendarDays size={15} color={PURPLE} strokeWidth={2.2} />
      </View>
      <View style={styles.emptyCopy}>
        <Text style={styles.emptyTitle}>Today</Text>
        <Text style={styles.emptyText}>Your day is clear</Text>
      </View>
      <View pointerEvents="none" style={styles.emptyArtwork}>
        <Svg width="100%" height="100%" viewBox="0 0 132 62">
          <Path
            d="M2 62 C18 57 25 47 38 43 C48 49 54 54 62 56 C72 51 82 31 94 28 C104 39 113 52 130 57 L132 62 Z"
            fill="#DCD2FF"
            opacity={0.58}
          />
          <Path
            d="M18 62 C35 57 46 48 57 51 C66 55 72 58 80 58 C89 50 99 42 107 43 C116 50 122 56 132 58 L132 62 Z"
            fill="#BCA9FF"
            opacity={0.46}
          />
        </Svg>
        <View style={styles.emptyCheck}>
          <Check size={14} color="#FFFFFF" strokeWidth={2.8} />
        </View>
      </View>
    </LinearGradient>
  );
}

/** Height of the hills strip at the bottom of the wide Today card. The list stops above it. */
const HILLS_HEIGHT = 72;
/** The list may run this far into the hills box: the wave crest sits lower than its top edge. */
const HILLS_OVERLAP = 12;

/** Soft lavender hills pinned to the bottom of the wide Today card. */
function Hills() {
  return (
    <View pointerEvents="none" style={styles.hills}>
      <Svg width="100%" height="100%" viewBox="0 0 360 90" preserveAspectRatio="none">
        <Path
          d="M0 58 C40 46 70 70 120 62 C170 54 200 28 250 34 C300 40 330 58 360 48 L360 90 L0 90 Z"
          fill="#E7E0FF"
          opacity={0.85}
        />
        <Path
          d="M0 72 C50 60 90 78 150 70 C210 62 250 48 300 56 C330 62 348 68 360 64 L360 90 L0 90 Z"
          fill="#D9CFFF"
          opacity={0.7}
        />
      </Svg>
    </View>
  );
}

function previewFromTodayItem(item: HomeTodayItem): CalendarEvent {
  return {
    id: item.id,
    title: item.title,
    startDate: item.startAt,
    endDate: item.endAt,
    allDay: item.allDay,
    color: "#5B45FF",
    teamId: item.workspace?.id ?? "",
    createdAt: item.startAt,
    isVideoMeeting: item.type === "meeting",
    isOneOnOne: item.type === "check_in",
    isExternal: item.type === "external",
  };
}

function isItemOver(item: HomeTodayItem, now: number) {
  if (item.overdue || isTaskLike(item)) return false;
  const end = new Date(item.endAt ?? item.startAt).getTime();
  return Number.isFinite(end) && end < now;
}

function laneFor(item: HomeTodayItem, now: number): Lane {
  if (item.done) return "past";
  if (item.overdue || taskPastDue(item, now)) return "late";
  if (isItemOver(item, now)) return "past";
  return "open";
}

/** An open task whose due date and time have both passed. */
function taskPastDue(item: HomeTodayItem, now: number): boolean {
  return (
    isTaskLike(item) &&
    !item.done &&
    !item.allDay &&
    instantHasPassed(item.startAt, new Date(now))
  );
}

/** The next item that still has a clock time ahead. A day-only task waits behind those. */
function nextUpIndex(items: HomeTodayItem[], lanes: Lane[], now: number) {
  const hasClock = (index: number) => {
    const item = items[index];
    return !!item && todayItemHasClock(item);
  };
  const upcoming = lanes.findIndex(
    (lane, index) =>
      lane === "open" &&
      hasClock(index) &&
      new Date(items[index]!.startAt).getTime() >= now,
  );
  if (upcoming >= 0) return upcoming;
  const timed = lanes.findIndex((lane, index) => lane === "open" && hasClock(index));
  if (timed >= 0) return timed;
  return lanes.findIndex((lane) => lane === "open");
}

function timeParts(item: HomeTodayItem) {
  /** Always show a clock on Today — overdue stays in the meta line, not the time column. */
  return scheduleTimeParts({
    at: item.startAt,
    allDay: item.allDay,
    taskLike: false,
    done: false,
  });
}

function durationLabel(item: HomeTodayItem) {
  if (!item.endAt) return null;
  const minutes = Math.round(
    (new Date(item.endAt).getTime() - new Date(item.startAt).getTime()) / 60000,
  );
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 hr" : `${hours} hr`;
  }
  return `${minutes} min`;
}

function metaLine(
  item: HomeTodayItem,
  options: { showWorkspace?: boolean; now?: number } = {},
) {
  const now = options.now ?? Date.now();
  const workspaceName = options.showWorkspace
    ? item.workspace?.name?.trim() || null
    : null;
  const typeLabel =
    item.kind === "location_task" ? "Location" : TODAY_ITEM_PRESENTATION[item.type].label;
  if (item.overdue || (isTaskLike(item) && taskPastDue(item, now))) {
    return {
      workspace: workspaceName,
      line: "",
      late: item.overdue ? overdueLabel(item) : "Overdue",
    };
  }
  const parts = [
    ...(workspaceName ? [workspaceName] : []),
    typeLabel,
  ];
  const duration = durationLabel(item);
  if (duration) parts.push(duration);
  return {
    workspace: null as string | null,
    line: parts.join(" · "),
    late: taskPastDue(item, now) ? "Overdue" : (null as string | null),
  };
}

function TodayRow({
  item,
  state,
  isFirst,
  isLast,
  showWorkspace,
  onOpen,
  onLongPress,
  onHeight,
}: {
  item: HomeTodayItem;
  state: RowState;
  isFirst: boolean;
  isLast: boolean;
  showWorkspace: boolean;
  onOpen: () => void;
  onLongPress?: () => void;
  onHeight: (height: number) => void;
}) {
  const time = timeParts(item);
  const meta = metaLine(item, { showWorkspace, now: Date.now() });
  const late = meta.late;
  const done = item.done === true;
  const presentation = TODAY_ITEM_PRESENTATION[item.type];
  const ItemTypeIcon = presentation.Icon;

  const leading = isTaskLike(item) ? (
    <Pressable
      onPress={(press) => {
        press.stopPropagation?.();
        onOpen();
      }}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityState={{ checked: done }}
      accessibilityLabel="Open task"
      style={styles.leadingHit}
      testID={`home-today-open-${item.id}`}
    >
      <CheckBurst checked={done}>
        {done ? (
          <View style={styles.checkboxOn}>
            <Check size={12} color="#FFFFFF" strokeWidth={3} />
          </View>
        ) : (
          <Square size={17} color="#8B95A5" strokeWidth={2.1} />
        )}
      </CheckBurst>
    </Pressable>
  ) : (
    <View
      style={[styles.itemTypeIcon, { backgroundColor: presentation.surface }]}
    >
      <ItemTypeIcon
        size={12}
        color={presentation.color}
        strokeWidth={2.2}
      />
    </View>
  );

  return (
    <View onLayout={(event) => onHeight(event.nativeEvent.layout.height)}>
      <TimelineRow
        timeMain={time.main}
        timeSub={time.sub || null}
        leading={leading}
        isFirst={isFirst}
        isLast={isLast}
        timeMuted={state === "late" || done}
        onPress={onOpen}
        onLongPress={onLongPress}
        testID={`home-today-row-${item.id}`}
      >
        <Text
          style={[
            styles.itemTitle,
            done
              ? {
                  color: colors.textMuted,
                  textDecorationLine: "line-through",
                }
              : null,
          ]}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        {meta.workspace ? (
          <Text
            style={styles.itemMeta}
            numberOfLines={1}
            testID={`home-today-workspace-${item.id}`}
          >
            {meta.workspace}
          </Text>
        ) : null}
        {late || meta.line ? (
          <Text
            style={[styles.itemMeta, late ? styles.itemMetaLate : null]}
            numberOfLines={1}
          >
            {late || meta.line}
          </Text>
        ) : null}
      </TimelineRow>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...cardSurface,
    paddingBottom: 8,
  },
  cardAlenio: {},
  /**
   * No overflow clipping on the cards themselves: iOS drops the shadow of a
   * view that clips, so the artwork at the corners rounds itself instead.
   */
  emptyCard: {
    ...cardSurface,
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 14,
    paddingRight: 118,
    paddingVertical: 10,
  },
  cardWide: {
    flex: 1,
    paddingBottom: 0,
  },
  emptyTall: {
    ...cardSurface,
    flex: 1,
  },
  emptyTallBody: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
    paddingBottom: 56,
  },
  timelineFill: {
    flex: 1,
    minHeight: 0,
    marginBottom: HILLS_HEIGHT - HILLS_OVERLAP,
  },
  timelineScroll: {
    flex: 1,
  },
  emptyMark: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EDE9FE",
  },
  emptyCaughtTitle: {
    marginTop: 14,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "800",
    letterSpacing: -0.3,
    color: "#111A2B",
    textAlign: "center",
  },
  emptyCaughtBody: {
    marginTop: 6,
    maxWidth: 240,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    color: "#667085",
    textAlign: "center",
  },
  emptyAdd: {
    alignSelf: "center",
    marginTop: 16,
  },
  hills: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: HILLS_HEIGHT,
    overflow: "hidden",
    borderBottomLeftRadius: 19,
    borderBottomRightRadius: 19,
  },
  emptyCalendar: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.72)",
  },
  emptyCopy: {
    flex: 1,
    minWidth: 0,
  },
  emptyTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "800",
    letterSpacing: -0.2,
    color: "#111A2B",
  },
  emptyText: {
    fontSize: 10.5,
    lineHeight: 14,
    color: "#7C8799",
  },
  emptyArtwork: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 132,
    height: 62,
    overflow: "hidden",
    borderBottomRightRadius: 19,
  },
  emptyCheck: {
    position: "absolute",
    right: 32,
    top: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#C7B8FF",
  },
  header: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 0,
  },
  timeline: {
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 2,
    overflow: "hidden",
  },
  leadingHit: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: {
    width: 18,
    height: 18,
    borderRadius: 5,
    backgroundColor: "#16A34A",
    alignItems: "center",
    justifyContent: "center",
  },
  itemTitle: {
    fontSize: 14,
    lineHeight: 17,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  itemMeta: {
    marginTop: 0,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
  },
  itemMetaLate: {
    color: LATE,
    fontWeight: "600",
  },
  itemTypeIcon: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  moreCue: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 2,
    alignItems: "center",
  },
  moreCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(16, 24, 40, 0.14)",
    shadowColor: "#101828",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 4,
  },
});
