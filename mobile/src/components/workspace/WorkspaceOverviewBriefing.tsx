import { Fragment, type ReactElement } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Plus,
} from "lucide-react-native";
import {
  AppText,
  Button,
  buttonInk,
  Card,
  IconTile,
  PriorityBadge,
} from "@/components/ui";
import { CALENDAR_EVENT_COLORS, resolveCalendarEventColor } from "@/lib/calendar-event-colors";
import { eventCalendarDayRange } from "@/lib/calendar-grid";
import { eventShowsScheduledTime, formatEventTimeRange } from "@/lib/format-event-time";
import type { CalendarEvent } from "@/lib/types";
import { palette, tints, tones } from "@/theme";
import { overviewType } from "./workspace-ui";

export type WorkspaceOverviewBriefingRow = {
  key: string;
  title: string;
  detail: string;
  typeLabel?: string;
  priority?: "high" | "urgent";
  onPress: () => void;
} & ({ kind: "overdue" | "task" } | { kind: "event"; event: CalendarEvent });

type Props = {
  date: Date;
  rows: WorkspaceOverviewBriefingRow[];
  loading: boolean;
  incomplete: boolean;
  tasksPaginated: boolean;
  nextEvent?: CalendarEvent;
  onEvent: (event: CalendarEvent) => void;
  onNewTask?: () => void;
  onViewMoreTasks?: () => void;
  onViewMoreEvents?: () => void;
  refreshControl?: ReactElement<RefreshControlProps>;
  /** Fill leftover height (wide Overview left column). */
  fill?: boolean;
  /** Compact empty state for short phones. */
  compactEmpty?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function briefingDayLabel(day: Date, today: Date): string {
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  if (day.toDateString() === today.toDateString()) return "today";
  if (day.toDateString() === tomorrow.toDateString()) return "tomorrow";
  return day.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * Today & Next card shared by portrait and wide Workspace Overview.
 */
export function WorkspaceOverviewBriefing({
  date,
  rows,
  loading,
  incomplete,
  tasksPaginated,
  nextEvent,
  onEvent,
  onNewTask,
  onViewMoreTasks,
  onViewMoreEvents,
  refreshControl,
  fill = false,
  compactEmpty = false,
  style,
}: Props) {
  const eventDay = nextEvent ? eventCalendarDayRange(nextEvent).start : undefined;
  const nextEventColor = nextEvent
    ? resolveCalendarEventColor(nextEvent)
    : CALENDAR_EVENT_COLORS.public;
  const hasStatus = loading || incomplete || tasksPaginated;
  const showEmptyState = !hasStatus && rows.length === 0 && !nextEvent;
  const newTask = onNewTask ? (
    <Button
      variant="soft"
      size="sm"
      label={showEmptyState ? "Add to today" : "New task"}
      icon={<Plus size={14} color={buttonInk("soft")} strokeWidth={2.4} />}
      style={styles.newTask}
      onPress={onNewTask}
      testID="workspace-overview-new-task"
    />
  ) : null;

  const list = (
    <ScrollView
      style={fill ? styles.fillHeight : undefined}
      contentContainerStyle={showEmptyState ? styles.emptyContent : undefined}
      refreshControl={refreshControl}
      nestedScrollEnabled={fill}
      testID="workspace-overview-briefing-list"
    >
      {rows.map((row, index) => {
        const overdue = row.kind === "overdue";
        const newSection = index === 0 || overdue !== (rows[index - 1]?.kind === "overdue");
        const Icon = overdue ? CircleAlert : row.kind === "event" ? Calendar : Check;
        const color = overdue
          ? tones.danger.fg
          : row.kind === "event"
            ? resolveCalendarEventColor(row.event)
            : CALENDAR_EVENT_COLORS.task;
        const backgroundColor = overdue ? tones.danger.bg : `${color}1A`;
        return (
          <Fragment key={row.key}>
            {newSection ? (
              <AppText
                accessibilityRole="header"
                variant="meta"
                style={[styles.sectionLabel, overdue && styles.overdueLabel]}
              >
                {overdue ? "Overdue" : "Today"}
              </AppText>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={row.onPress}
              testID={`workspace-overview-${row.key}`}
              style={styles.row}
            >
              <View style={[styles.tile, { backgroundColor }]}>
                <Icon size={17} color={color} />
              </View>
              <View style={styles.copy}>
                <AppText variant="rowTitle" numberOfLines={2} style={overviewType.rowTitle}>
                  {row.title}
                </AppText>
                <AppText variant="supporting" numberOfLines={2} style={overviewType.supporting}>
                  {[row.typeLabel ?? (row.kind === "event" ? "Event" : "Task"), row.detail]
                    .filter(Boolean)
                    .join(" · ")}
                </AppText>
              </View>
              {row.priority ? (
                <PriorityBadge
                  priority={row.priority}
                  label={row.priority === "urgent" ? "Urgent" : "High"}
                />
              ) : (
                <ChevronRight size={16} color={palette.inkMuted} />
              )}
            </Pressable>
          </Fragment>
        );
      })}
      {hasStatus ? (
        <View style={styles.row} testID="workspace-overview-briefing-state">
          <AppText variant="supporting" style={overviewType.supporting}>
            {loading
              ? "Loading your briefing…"
              : incomplete
                ? "Some items couldn’t load. Pull to refresh."
                : "Open Tasks to see the full list."}
          </AppText>
        </View>
      ) : showEmptyState ? (
        <View
          style={[styles.emptyState, compactEmpty && styles.emptyStateCompact]}
          testID="workspace-overview-briefing-state"
        >
          <IconTile tint="mint" size={compactEmpty ? 32 : 48}>
            <CalendarCheck
              size={compactEmpty ? 16 : 24}
              color={tints.mint.fg}
              strokeWidth={2.1}
            />
          </IconTile>
          <View style={[styles.emptyCopy, compactEmpty && styles.emptyCopyCompact]}>
            <AppText
              variant="rowTitle"
              style={compactEmpty ? overviewType.rowTitle : styles.emptyText}
            >
              You’re clear for today
            </AppText>
            <AppText
              variant="supporting"
              style={compactEmpty ? overviewType.supporting : styles.emptyText}
            >
              No tasks due and nothing on today’s calendar.
            </AppText>
          </View>
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.row} testID="workspace-overview-briefing-state">
          <CheckCircle2 size={17} color={palette.violet} strokeWidth={2.2} />
          <AppText variant="supporting" style={[styles.copy, overviewType.supporting]}>
            Nothing needs your attention today.
          </AppText>
        </View>
      ) : null}
      {nextEvent && eventDay ? (
        <View style={styles.upcoming} testID="workspace-overview-upcoming-events">
          <AppText accessibilityRole="header" variant="meta" style={styles.sectionLabel}>
            Coming up
          </AppText>
          <Pressable
            accessibilityRole="button"
            onPress={() => onEvent(nextEvent)}
            testID={`workspace-overview-event-${nextEvent.id}`}
            style={styles.row}
          >
            <View style={[styles.tile, styles.dateTile, { backgroundColor: `${nextEventColor}1A` }]}>
              <AppText variant="meta" color={nextEventColor}>
                {eventDay.getDate()}
              </AppText>
            </View>
            <View style={styles.copy}>
              <AppText variant="rowTitle" numberOfLines={2} style={overviewType.rowTitle}>
                {nextEvent.title}
              </AppText>
              <AppText variant="supporting" numberOfLines={2} style={overviewType.supporting}>
                {briefingDayLabel(eventDay, date).replace(/^./, (letter) => letter.toUpperCase())} ·{" "}
                {eventShowsScheduledTime(nextEvent)
                  ? formatEventTimeRange(nextEvent.startDate)
                  : "All day"}
              </AppText>
            </View>
            <ChevronRight size={16} color={palette.inkMuted} />
          </Pressable>
        </View>
      ) : null}
      {!showEmptyState && (onViewMoreTasks || onViewMoreEvents) ? (
        <View style={styles.footer}>
          {onViewMoreTasks ? (
            <Button
              variant="link"
              size="sm"
              style={styles.link}
              label="View all tasks"
              onPress={onViewMoreTasks}
              testID="workspace-overview-more-tasks"
            />
          ) : null}
          {onViewMoreEvents ? (
            <Button
              variant="link"
              size="sm"
              style={styles.link}
              label="View today’s calendar"
              onPress={onViewMoreEvents}
              testID="workspace-overview-more-events"
            />
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );

  return (
    <Card
      style={[styles.card, fill && styles.fillHeight, style]}
      testID="workspace-overview-briefing"
    >
      <View style={styles.header}>
        <View style={styles.copy}>
          <AppText accessibilityRole="header" variant="sectionTitle">
            Today & Next
          </AppText>
          <AppText variant="supporting">
            {date.toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </AppText>
        </View>
        {newTask}
      </View>
      {list}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16 },
  fillHeight: { flex: 1, minHeight: 0 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  link: { minHeight: 32, alignSelf: "center" },
  emptyContent: { flexGrow: 1, justifyContent: "center" },
  emptyState: { alignItems: "center", gap: 12, paddingVertical: 12 },
  emptyStateCompact: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 4,
  },
  emptyCopy: { maxWidth: 260, gap: 3 },
  emptyCopyCompact: { flexShrink: 1, minWidth: 0, gap: 1 },
  emptyText: { textAlign: "center" },
  copy: { flex: 1, minWidth: 0 },
  sectionLabel: { color: palette.inkSecondary, paddingTop: 5, paddingBottom: 3 },
  overdueLabel: { color: tones.danger.fg },
  upcoming: { marginTop: 4 },
  row: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 5,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.rowDivider,
  },
  tile: {
    width: 30,
    minHeight: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  dateTile: { paddingVertical: 3 },
  footer: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, paddingTop: 4 },
  newTask: { alignSelf: "center", minHeight: 36 },
});
