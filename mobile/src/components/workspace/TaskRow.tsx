import { useEffect } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, MessageCircle, MoreHorizontal, Paperclip } from "lucide-react-native";
import type { Task } from "@/lib/types";
import { isLocationTask, isReminderTask } from "@/lib/task-kind";
import { hasChosenClock, instantHasPassed } from "@/lib/schedule-time";
import { formatTaskDueClock } from "@/lib/timezone";
import { taskAttachments } from "@/lib/task-attachments";
import { fetchTaskNotes, taskNotesQueryKey } from "@/lib/task-notes-api";
import { syncTaskNoteCount } from "@/lib/sync-task-note-count";
import {
  ScheduleKindIcon,
  WorkspaceTaskKindIcon,
} from "@/components/schedule/ScheduleKindIcon";
import { useColorScheme } from "@/lib/useColorScheme";
import {
  MASTER_DETAIL_SELECTION_RAIL,
  masterDetailSelectionFor,
} from "@/theme";
import type { WorkspaceColors } from "./workspace-colors";
import { overviewChrome, overviewType } from "./workspace-ui";

const DETAIL_COLOR = "#64748B";
const DETAIL_COLOR_DONE = "#94A3B8";

const OVERDUE_COLOR = "#9F1239";
const DUE_COLOR = "#507D9B";
/** Width reserved for each top-right control so footer deadlines share an edge. */
const TRAILING_SLOT = 26;

function taskDueFooter(
  due: Date | null,
  isDone: boolean,
  isOverdue: boolean,
): { label: string; color: string } | null {
  if (isDone || !due) return null;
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

  if (isOverdue || days < 0) {
    if (days === 0 && clock) {
      return { label: `overdue · ${clock}`, color: OVERDUE_COLOR };
    }
    const late = Math.max(1, Math.abs(days));
    return {
      label: clock
        ? `${late} day${late === 1 ? "" : "s"} overdue · ${clock}`
        : `${late} day${late === 1 ? "" : "s"} overdue`,
      color: OVERDUE_COLOR,
    };
  }
  if (days === 0) {
    return {
      label: clock ? `due ${clock}` : "due today",
      color: DUE_COLOR,
    };
  }
  if (days === 1) {
    return {
      label: clock ? `due tomorrow · ${clock}` : "due tomorrow",
      color: DUE_COLOR,
    };
  }
  if (days < 7) {
    return {
      label: clock
        ? `due in ${days} days · ${clock}`
        : `due in ${days} days`,
      color: DUE_COLOR,
    };
  }
  const dateLabel = due.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return {
    label: clock ? `due ${dateLabel} · ${clock}` : `due ${dateLabel}`,
    color: DUE_COLOR,
  };
}

type Props = {
  task: Task;
  isFirst?: boolean;
  isLast?: boolean;
  /** True when this row's task is the one open in the detail pane. */
  selected?: boolean;
  /** Marks which face in the assignee stack is the viewer's own. */
  currentUserId?: string | null;
  /** Tighter padding and type for sheets and split lists. */
  compact?: boolean;
  /** Flat row treatment for the Workspace Tasks list only. */
  listTheme?: WorkspaceColors;
  /** @deprecated Completion is only from the task detail screen. */
  onToggle?: () => void;
  onPress: () => void;
  onLongPress?: () => void;
  onAssigneesPress?: () => void;
};

export function TaskRow({
  task,
  isLast,
  selected,
  compact = false,
  listTheme,
  onPress,
  onLongPress,
}: Props) {
  const selection = masterDetailSelectionFor(useColorScheme());
  const isDone = task.status === "done";
  const isReminder = isReminderTask(task);
  const isLocation = isLocationTask(task);
  const now = new Date();
  const due = task.dueDate ? new Date(task.dueDate) : null;
  const isOverdue = !isDone && instantHasPassed(due, now);
  const queryClient = useQueryClient();
  const dueFooter = taskDueFooter(due, isDone, isOverdue);
  const kindIconSize = listTheme ? 18 : compact ? 16 : 20;
  /**
   * List payloads may omit noteCount until the API ships it. Fall back to the
   * notes endpoint (same cache TaskNotesSection uses) so the badge still shows.
   */
  const notesQuery = useQuery({
    queryKey: taskNotesQueryKey(task.teamId, task.id),
    queryFn: () => fetchTaskNotes(task.teamId, task.id),
    enabled: task.noteCount == null && Boolean(task.teamId),
    staleTime: 60_000,
  });
  useEffect(() => {
    if (task.noteCount != null) return;
    if (!notesQuery.isSuccess || notesQuery.data == null) return;
    syncTaskNoteCount(
      queryClient,
      task.teamId,
      task.id,
      notesQuery.data.length,
    );
  }, [
    notesQuery.isSuccess,
    notesQuery.data,
    queryClient,
    task.id,
    task.noteCount,
    task.teamId,
  ]);
  const noteCount = task.noteCount ?? notesQuery.data?.length ?? 0;
  const hasAttachment = taskAttachments(task).length > 0;
  const iconColor = listTheme
    ? isDone ? listTheme.muted : listTheme.plum
    : isDone ? DETAIL_COLOR_DONE : "#475569";
  const detailTone = listTheme
    ? isDone ? listTheme.muted : listTheme.secondary
    : isDone ? DETAIL_COLOR_DONE : DETAIL_COLOR;
  const dueColor = listTheme
    ? dueFooter?.color === OVERDUE_COLOR ? listTheme.overdue : listTheme.secondary
    : dueFooter?.color;
  const assignments = task.assignments ?? [];
  const showAssignees = !isReminder && !isLocation && assignments.length > 0;
  const assigneeNames = assignments
    .map((assignment) => assignment.user?.name?.trim())
    .filter((name): name is string => Boolean(name));
  const assigneeLabel =
    assigneeNames.length === 0
      ? "Assigned"
      : assigneeNames.length === 1
        ? `Assigned · ${assigneeNames[0]}`
        : assigneeNames.length === 2
          ? `Assigned · ${assigneeNames[0]}, ${assigneeNames[1]}`
          : `Assigned · ${assigneeNames[0]} +${assigneeNames.length - 1}`;
  const topTrailingCount = (hasAttachment ? 1 : 0) + (onLongPress ? 1 : 0);
  return (
    <View
      style={listTheme ? [
        styles.listRow,
        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: listTheme.divider },
        selected && { backgroundColor: listTheme.soft },
      ] : [
        styles.card,
        compact ? styles.cardCompact : null,
        selected
          ? {
              borderColor: selection.border,
              backgroundColor: selection.background,
            }
          : null,
      ]}
      testID="task-row"
    >
      {selected ? (
        <View
          pointerEvents="none"
          style={[
            styles.selectionRail,
            listTheme && styles.listRail,
            { backgroundColor: listTheme?.accent ?? selection.rail },
          ]}
        />
      ) : null}
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={400}
        accessibilityState={listTheme ? { selected: Boolean(selected) } : undefined}
        style={[styles.pressable, compact ? styles.pressableCompact : null, listTheme && styles.listPressable]}
      >
        <View
          style={[
            styles.icon,
            compact ? styles.iconCompact : null,
            listTheme && styles.listIcon,
            listTheme && { backgroundColor: selected ? listTheme.control : listTheme.soft },
          ]}
          pointerEvents="none"
        >
          {isLocation ? (
            <WorkspaceTaskKindIcon size={kindIconSize} color={iconColor} />
          ) : (
            <ScheduleKindIcon
              kind={isReminder ? "reminder" : "task"}
              size={kindIconSize}
              color={iconColor}
            />
          )}
        </View>

        <View style={styles.copy}>
          {isDone ? (
            <Text style={[styles.completedLabel, listTheme && { color: listTheme.successInk }]} numberOfLines={1}>
              Completed
            </Text>
          ) : null}
          <Text
            style={[
              styles.title,
              compact ? styles.titleCompact : null,
              listTheme && styles.listTitle,
              isDone ? styles.titleDone : null,
              listTheme && { color: isDone ? listTheme.muted : listTheme.ink },
              topTrailingCount > 0
                ? { paddingRight: TRAILING_SLOT * topTrailingCount }
                : null,
            ]}
            numberOfLines={compact && !listTheme ? 1 : 2}
          >
            {task.title}
          </Text>
          <View style={[styles.footerRow, compact ? styles.footerRowCompact : null]}>
            <View style={styles.footerLeft}>
              <Text
                style={[
                  styles.detail,
                  compact ? styles.detailCompact : null,
                  listTheme && styles.listMeta,
                  listTheme && { color: detailTone },
                ]}
                numberOfLines={1}
              >
                {showAssignees
                  ? assigneeLabel
                  : isLocation
                    ? "Workspace task · Anyone"
                    : isReminder
                      ? "Reminder"
                      : "Assigned task"}
              </Text>
            </View>
            <View style={[styles.footerRight, listTheme && styles.listFooterRight]}>
              {noteCount > 0 ? (
                <View
                  style={styles.notesBadge}
                  accessibilityLabel={`${noteCount} note${noteCount === 1 ? "" : "s"}`}
                  testID="task-row-notes"
                >
                  <MessageCircle
                    size={compact ? 11 : 12}
                    color={detailTone}
                    strokeWidth={2.3}
                  />
                  <Text style={[styles.notesCount, compact ? styles.notesCountCompact : null, { color: detailTone }]}>
                    {noteCount}
                  </Text>
                </View>
              ) : null}
              <View style={[styles.dueSlot, listTheme && styles.listDueSlot]}>
                {dueFooter ? (
                  <View style={[styles.dueFooter, listTheme && styles.listDueLayout]}>
                    <Clock size={compact ? 10 : 11} color={dueColor} strokeWidth={2.2} />
                    <Text
                      style={[
                        styles.dueText,
                        compact ? styles.dueTextCompact : null,
                        listTheme && styles.listDueText,
                        { color: dueColor },
                      ]}
                      numberOfLines={listTheme ? 2 : 1}
                    >
                      {dueFooter.label}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </View>
      </Pressable>

      {topTrailingCount > 0 ? (
        <View style={styles.topTrailing} pointerEvents="box-none">
          {hasAttachment ? (
            <View
              style={styles.attachmentBtn}
              accessibilityLabel="Has attachment"
              testID="task-row-attachment"
            >
              <Paperclip size={14} color={detailTone} strokeWidth={2.3} />
            </View>
          ) : null}
          {onLongPress ? (
            <Pressable
              onPress={(event) => {
                event.stopPropagation?.();
                onLongPress();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="More actions"
              style={styles.menuBtn}
              testID="task-row-menu"
            >
              <MoreHorizontal size={16} color={listTheme?.secondary ?? "#94A3B8"} strokeWidth={2.3} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  listRow: {
    width: "100%",
  },
  listRail: {
    width: 3,
    top: 5,
    bottom: 5,
    borderRadius: 2,
  },
  listPressable: {
    minHeight: 54,
    paddingHorizontal: overviewChrome.headerPadH + 4,
    paddingVertical: 7,
    gap: 10,
  },
  listIcon: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
  },
  listTitle: { ...overviewType.rowTitle, fontWeight: "600" },
  listMeta: overviewType.meta,
  listFooterRight: { maxWidth: "68%", flexShrink: 1 },
  listDueSlot: { flexShrink: 1 },
  listDueLayout: { flexShrink: 1 },
  listDueText: {
    ...overviewType.meta,
    flexShrink: 1,
    fontVariant: ["tabular-nums"],
    fontWeight: "500",
  },
  card: {
    width: "100%",
    alignSelf: "stretch",
    minHeight: 61,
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
  cardCompact: {
    minHeight: 48,
    borderRadius: 10,
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  selectionRail: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: MASTER_DETAIL_SELECTION_RAIL,
    zIndex: 2,
  },
  pressable: {
    width: "100%",
    minHeight: 61,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  pressableCompact: {
    minHeight: 48,
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  topTrailing: {
    position: "absolute",
    top: 4,
    right: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 0,
  },
  attachmentBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  menuBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  iconCompact: {
    width: 28,
    height: 28,
    borderRadius: 8,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  completedLabel: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
    color: "#278052",
  },
  title: {
    marginTop: 0,
    fontSize: 13,
    lineHeight: 15,
    fontWeight: "700",
    color: "#0F172A",
  },
  titleCompact: {
    fontSize: 12.5,
    lineHeight: 15,
  },
  titleDone: {
    color: "#94A3B8",
    textDecorationLine: "line-through",
  },
  footerRow: {
    marginTop: 3,
    minHeight: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  footerRowCompact: {
    marginTop: 2,
    minHeight: 13,
    gap: 6,
  },
  footerLeft: {
    flex: 1,
    minWidth: 0,
  },
  detail: {
    fontSize: 10.5,
    lineHeight: 13,
    color: "#64748B",
  },
  detailCompact: {
    fontSize: 10,
    lineHeight: 12,
  },
  footerRight: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    flexShrink: 0,
  },
  notesBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    flexShrink: 0,
  },
  notesCount: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "700",
    color: DETAIL_COLOR,
  },
  notesCountCompact: {
    fontSize: 10,
    lineHeight: 12,
  },
  dueSlot: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
  dueFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    flexShrink: 0,
  },
  dueText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "600",
    textAlign: "right",
  },
  dueTextCompact: {
    fontSize: 9.5,
    lineHeight: 11,
  },
});
