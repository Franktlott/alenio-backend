import { StyleSheet, Text, View } from "react-native";
import { CalendarDays } from "lucide-react-native";
import { EventPreviewSheet } from "@/components/workspace/EventPreviewSheet";
import { HolidayDetailSheet } from "@/components/workspace/HolidayDetailSheet";
import { TaskPreviewSheet } from "@/components/workspace/TaskPreviewSheet";
import type { CalendarEvent, Task } from "@/lib/types";
import type { USFederalHoliday } from "@/lib/us-federal-holidays";
import { colors } from "@/theme";

type Props = {
  event: CalendarEvent | null;
  task: Task | null;
  holiday: USFederalHoliday | null;
  workspaceTimeZone?: string | null;
  isOwnerOrLeader?: boolean;
  teamId?: string | null;
  currentUserId?: string | null;
  canWrite?: boolean;
  canWriteTaskNotes?: boolean;
  canModerateTaskNotes?: boolean;
  onClose: () => void;
  onEditEvent?: () => void;
  onJoinEvent?: () => void;
  onDeleteEvent?: () => void;
  deletingEvent?: boolean;
  onEditTask?: () => void;
  onOpenTaskDetails?: () => void;
  onCompleteTask?: () => void;
};

export function AgendaDetailPane({
  event,
  task,
  holiday,
  workspaceTimeZone,
  isOwnerOrLeader = false,
  teamId = null,
  currentUserId = null,
  canWrite = false,
  canWriteTaskNotes = false,
  canModerateTaskNotes = false,
  onClose,
  onEditEvent,
  onJoinEvent,
  onDeleteEvent,
  deletingEvent = false,
  onEditTask,
  onOpenTaskDetails,
  onCompleteTask,
}: Props) {
  if (event) {
    return (
      <EventPreviewSheet
        embedded
        visible
        event={event}
        workspaceTimeZone={workspaceTimeZone}
        isOwnerOrLeader={isOwnerOrLeader}
        deleting={deletingEvent}
        onClose={onClose}
        onEdit={onEditEvent}
        onJoin={onJoinEvent}
        onDelete={onDeleteEvent}
      />
    );
  }

  if (task) {
    return (
      <TaskPreviewSheet
        embedded
        visible
        task={task}
        teamId={teamId}
        currentUserId={currentUserId}
        isOwnerOrLeader={isOwnerOrLeader}
        canWrite={canWrite}
        canWriteNotes={canWriteTaskNotes}
        canModerateNotes={canModerateTaskNotes}
        onClose={onClose}
        onEdit={onEditTask}
        onOpenDetails={onOpenTaskDetails}
        onComplete={onCompleteTask}
      />
    );
  }

  if (holiday) {
    return (
      <HolidayDetailSheet
        embedded
        visible
        holiday={holiday}
        onClose={onClose}
      />
    );
  }

  return (
    <View style={styles.empty} testID="agenda-detail-empty">
      <View style={styles.emptyIcon}>
        <CalendarDays size={22} color="#94A3B8" strokeWidth={1.9} />
      </View>
      <Text style={styles.emptyTitle}>Select an item</Text>
      <Text style={styles.emptyBody}>
        Choose an event, task, or holiday from the agenda to see details here.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    minHeight: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  emptyBody: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
    color: colors.textMuted,
    textAlign: "center",
  },
});
