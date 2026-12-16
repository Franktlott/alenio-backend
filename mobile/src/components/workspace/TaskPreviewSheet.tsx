import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  CalendarDays,
  Clock3,
  FileText,
  Pencil,
  UserRound,
  X,
} from "lucide-react-native";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
} from "@/components/AlenioBottomSheet";
import { AttachmentFilesSection } from "@/components/AttachmentFileCard";
import { OneOnOneAssociateFeedbackForm } from "@/components/OneOnOneAssociateFeedbackForm";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import { TaskNotesSection } from "@/components/tasks/TaskNotesSection";
import {
  ScheduleKindIcon,
  WorkspaceTaskKindIcon,
} from "@/components/schedule/ScheduleKindIcon";
import { UserAvatar } from "@/components/UserAvatar";
import { TaskRequiredFormPanel } from "@/components/TaskRequiredFormPanel";
import { TaskCompleteButton } from "@/components/workspace/TaskCompleteButton";
import { parseFeedbackTaskDescription } from "@/lib/one-on-one-feedback";
import {
  fetchOneOnOneAssociateFeedbackContext,
  type OneOnOneAssociateFeedbackContext,
} from "@/lib/one-on-one-feedback-api";
import { isTaskOverdue } from "@/lib/seneca-task-display";
import { taskAttachments } from "@/lib/task-attachments";
import { isLocationTask, isReminderTask } from "@/lib/task-kind";
import { formatTaskDueClock, taskDueHasClock } from "@/lib/timezone";
import type { Task } from "@/lib/types";
import { colors } from "@/theme";

type Props = {
  visible: boolean;
  task: Task | null;
  embedded?: boolean;
  teamId?: string | null;
  currentUserId?: string | null;
  isOwnerOrLeader?: boolean;
  canWrite?: boolean;
  canWriteNotes?: boolean;
  canModerateNotes?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  /** Opens full task detail (used for form-required tasks instead of Mark complete). */
  onOpenDetails?: () => void;
  onComplete?: () => void;
};

function formatTaskDate(dueDate: string | null | undefined): string {
  if (!dueDate) return "No due date";
  const date = new Date(dueDate);
  if (Number.isNaN(date.getTime())) return "No due date";
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTaskTime(task: Task): string {
  if (!task.dueDate) return "No time";
  if (isReminderTask(task) && !taskDueHasClock(task.dueDate)) return "Anytime";
  return formatTaskDueClock(task.dueDate) ?? "End of day";
}

function DetailRow({
  icon: Icon,
  label,
  value,
  valueColor,
}: {
  icon: typeof CalendarDays;
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingVertical: 4,
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 7,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#EEF2FF",
        }}
      >
        <Icon size={13} color="#111111" strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{
            fontSize: 9,
            lineHeight: 11,
            fontWeight: "700",
            color: colors.textMuted,
          }}
        >
          {label.toUpperCase()}
        </Text>
        <Text
          style={{
            marginTop: 0,
            fontSize: 12,
            lineHeight: 15,
            fontWeight: "600",
            color: valueColor ?? colors.textPrimary,
          }}
          numberOfLines={2}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

export function TaskPreviewSheet({
  visible,
  task,
  embedded = false,
  teamId = null,
  currentUserId = null,
  isOwnerOrLeader = false,
  canWrite = false,
  canWriteNotes = false,
  canModerateNotes = false,
  onClose,
  onEdit,
  onOpenDetails,
  onComplete,
}: Props) {
  const feedbackMeta = useMemo(
    () =>
      task?.description ? parseFeedbackTaskDescription(task.description) : null,
    [task?.description],
  );
  const isFeedbackTask = Boolean(feedbackMeta);
  const assignedIds = useMemo(
    () => new Set((task?.assignments ?? []).map((assignment) => assignment.userId)),
    [task?.assignments],
  );
  const isFeedbackAssignee =
    !!feedbackMeta && !!currentUserId && assignedIds.has(currentUserId);
  const isCompleted = task?.status === "done";
  const showFocusedFeedback = isFeedbackTask && isFeedbackAssignee && !isCompleted;

  const [feedbackContext, setFeedbackContext] =
    useState<OneOnOneAssociateFeedbackContext | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackRetryTick, setFeedbackRetryTick] = useState(0);
  const [feedbackCompletionActive, setFeedbackCompletionActive] = useState(false);
  const [formSubmitted, setFormSubmitted] = useState(false);

  useEffect(() => {
    setFeedbackContext(null);
    setFeedbackError(null);
    setFeedbackLoading(false);
    setFeedbackCompletionActive(false);
    setFormSubmitted(false);
  }, [task?.id, task?.requiredFormId]);

  useEffect(() => {
    if (!showFocusedFeedback || !feedbackMeta || feedbackCompletionActive) {
      if (!showFocusedFeedback) {
        setFeedbackContext(null);
        setFeedbackLoading(false);
        setFeedbackError(null);
      }
      return;
    }

    let cancelled = false;
    setFeedbackLoading(true);
    setFeedbackError(null);
    void fetchOneOnOneAssociateFeedbackContext(
      String(teamId || feedbackMeta.teamId),
      feedbackMeta.memberUserId,
      feedbackMeta.meetingId,
      feedbackMeta.fieldId,
    )
      .then((context) => {
        if (cancelled) return;
        setFeedbackContext(
          context.submitted ? { ...context, submitted: false } : context,
        );
      })
      .catch((error) => {
        if (cancelled) return;
        setFeedbackContext(null);
        setFeedbackError(
          error instanceof Error
            ? error.message
            : "Couldn't load this follow-up.",
        );
      })
      .finally(() => {
        if (!cancelled) setFeedbackLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    showFocusedFeedback,
    feedbackMeta,
    teamId,
    feedbackRetryTick,
    feedbackCompletionActive,
  ]);

  if (!task) return null;
  if (!visible && !embedded) return null;

  const reminder = isReminderTask(task);
  const location = isLocationTask(task);
  const overdue = isTaskOverdue(task);
  const notesTeamId = teamId ?? task.teamId;
  const showNotes = Boolean(notesTeamId) && !isFeedbackTask;
  const kindLabel = isFeedbackTask
    ? "Check-in follow-up"
    : reminder
      ? "Reminder"
      : location
        ? "Workspace task"
        : "Assigned task";
  const headerSubtitle = [kindLabel, overdue ? "Overdue" : null]
    .filter(Boolean)
    .join(" · ");
  const description = isFeedbackTask
    ? ""
    : (task.description?.trim() ?? "");
  const attachmentFiles = taskAttachments(task);
  const assignees = (task.assignments ?? []).filter(
    (assignment) => assignment.user?.name,
  );
  const lead = assignees[0]?.user;
  const feedbackAssigneeName =
    lead?.name?.trim() || "the assigned member";
  const assigneeLabel =
    reminder && assignees.length === 0
      ? "Only you"
      : location
        ? "Anyone"
        : assignees.length === 0
          ? null
          : assignees.length === 1
            ? (lead?.name ?? "")
            : `${lead?.name ?? "Assigned"} +${assignees.length - 1}`;

  const kindIconColor = "#475569";
  const headerLeading = (
    <View
      style={styles.kindIcon}
      accessibilityLabel={kindLabel}
      testID="task-preview-kind-icon"
    >
      {isFeedbackTask ? (
        <CheckInIcon size={22} color={kindIconColor} strokeWidth={1.8} />
      ) : location ? (
        <WorkspaceTaskKindIcon size={22} color={kindIconColor} />
      ) : (
        <ScheduleKindIcon
          kind={reminder ? "reminder" : "task"}
          size={22}
          color={kindIconColor}
        />
      )}
    </View>
  );

  const headerRight =
    onEdit && !showFocusedFeedback ? (
      <Pressable
        onPress={onEdit}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={reminder ? "Edit reminder" : "Edit task"}
        testID="task-preview-edit"
        style={styles.iconBtn}
      >
        <Pencil size={16} color="#4361EE" strokeWidth={2.2} />
      </Pressable>
    ) : null;

  const needsForm = Boolean(task.requiredFormId);
  const formCompleted = task.status === "done" || formSubmitted;
  const canShowEmbeddedForm =
    needsForm && Boolean(teamId) && Boolean(currentUserId);
  // Form tasks complete only via form submit — never show Mark complete.
  const footer =
    onComplete && task.status !== "done" && !isFeedbackTask && !needsForm ? (
      <TaskCompleteButton
        onPress={onComplete}
        accessibilityLabel={`Mark ${task.title} complete`}
        testID="task-preview-complete"
      />
    ) : needsForm &&
      task.status !== "done" &&
      !canShowEmbeddedForm &&
      (onOpenDetails || onEdit) ? (
      <TaskCompleteButton
        onPress={onOpenDetails ?? onEdit!}
        label="Open to complete form"
        accessibilityLabel={`Open ${task.title} to complete the form`}
        testID="task-preview-open-form"
      />
    ) : null;

  const body = (
    <>
      {!showFocusedFeedback ? (
        <View>
          <DetailRow
            icon={CalendarDays}
            label="Date"
            value={formatTaskDate(task.dueDate)}
          />
          <DetailRow
            icon={Clock3}
            label="Time"
            value={formatTaskTime(task)}
            valueColor={overdue ? "#9F1239" : undefined}
          />
          {assigneeLabel ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingVertical: 4,
              }}
            >
              {lead ? (
                <UserAvatar user={lead} size={24} radius={12} resetKey={lead.id} />
              ) : (
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "#EEF2FF",
                  }}
                >
                  <UserRound size={13} color="#111111" strokeWidth={2.2} />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    fontSize: 9,
                    lineHeight: 11,
                    fontWeight: "700",
                    color: colors.textMuted,
                  }}
                >
                  ASSIGNED
                </Text>
                <Text
                  style={{
                    marginTop: 0,
                    fontSize: 12,
                    lineHeight: 15,
                    fontWeight: "600",
                    color: colors.textPrimary,
                  }}
                  numberOfLines={1}
                >
                  {assigneeLabel}
                </Text>
              </View>
              <UserRound size={13} color={colors.textMuted} />
            </View>
          ) : null}
        </View>
      ) : null}

      {isFeedbackTask &&
      isOwnerOrLeader &&
      !isFeedbackAssignee &&
      !isCompleted ? (
        <View style={styles.awaitingCard} testID="leader-feedback-task-notice">
          <View style={styles.awaitingIcon}>
            <Clock3 size={16} color="#684BFF" strokeWidth={2.2} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.awaitingEyebrow}>AWAITING MEMBER</Text>
            <Text style={styles.awaitingTitle}>
              {feedbackAssigneeName}&apos;s follow-up
            </Text>
            <Text style={styles.awaitingBody}>
              This post-check-in response must be completed by the member. You
              can review it here while it is pending.
            </Text>
          </View>
        </View>
      ) : null}

      {showFocusedFeedback && feedbackContext && feedbackMeta ? (
        <OneOnOneAssociateFeedbackForm
          teamId={feedbackMeta.teamId}
          memberUserId={feedbackMeta.memberUserId}
          meetingId={feedbackMeta.meetingId}
          context={feedbackContext}
          onCompletionStarted={() => setFeedbackCompletionActive(true)}
          onCompletionFailed={() => setFeedbackCompletionActive(false)}
          onSubmitted={() => {
            setFeedbackCompletionActive(false);
            onClose();
          }}
        />
      ) : null}

      {showFocusedFeedback && feedbackLoading && !feedbackContext ? (
        <View style={styles.feedbackState} testID="task-preview-feedback-loading">
          <ActivityIndicator color="#4361EE" />
          <Text style={styles.feedbackStateText}>Loading your follow-up…</Text>
        </View>
      ) : null}

      {showFocusedFeedback && feedbackError && !feedbackContext && !feedbackLoading ? (
        <View style={styles.feedbackError} testID="task-preview-feedback-error">
          <Text style={styles.feedbackErrorTitle}>Couldn't load this follow-up</Text>
          <Text style={styles.feedbackStateText}>
            {feedbackError === "Check-in not found"
              ? "This check-in is no longer available."
              : feedbackError}
          </Text>
          <Pressable
            onPress={() => setFeedbackRetryTick((tick) => tick + 1)}
            style={styles.retryButton}
            accessibilityRole="button"
            accessibilityLabel="Try again"
          >
            <Text style={styles.retryButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {description ? (
        <AlenioSheetCard compact tint="slate">
          <View
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}
          >
            <FileText size={13} color={colors.textSecondary} strokeWidth={2} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={{
                  fontSize: 9,
                  lineHeight: 11,
                  fontWeight: "700",
                  color: colors.textMuted,
                }}
              >
                DESCRIPTION
              </Text>
              <Text
                style={{
                  marginTop: 2,
                  fontSize: 12,
                  lineHeight: 16,
                  color: colors.textSecondary,
                }}
              >
                {description}
              </Text>
            </View>
          </View>
        </AlenioSheetCard>
      ) : null}

      {canShowEmbeddedForm ? (
        <View style={{ marginTop: 10 }} testID="task-preview-required-form">
          {!formCompleted ? (
            <Text
              style={{
                marginBottom: 8,
                fontSize: 12,
                lineHeight: 16,
                fontWeight: "600",
                color: "#4361EE",
              }}
            >
              Submit this form to complete the task.
            </Text>
          ) : null}
          <TaskRequiredFormPanel
            teamId={teamId!}
            userId={currentUserId!}
            taskId={task.id}
            formId={task.requiredFormId!}
            completed={formCompleted}
            canWrite={canWrite}
            onSubmitted={() => setFormSubmitted(true)}
          />
        </View>
      ) : null}

      {!showFocusedFeedback && attachmentFiles.length > 0 ? (
        <View style={{ marginTop: 4 }}>
          <AttachmentFilesSection
            files={attachmentFiles}
            onPressFile={(file) => {
              void Linking.openURL(file.url);
            }}
            testID="task-preview-attachments"
          />
        </View>
      ) : null}

      {showNotes ? (
        <View style={{ marginTop: 10 }}>
          <TaskNotesSection
            teamId={notesTeamId!}
            taskId={task.id}
            isJoint={task.isJoint === true}
            isReminder={reminder}
            currentUserId={currentUserId}
            canWrite={canWriteNotes}
            canModerate={canModerateNotes}
          />
        </View>
      ) : null}
    </>
  );

  if (embedded) {
    return (
      <View style={styles.pane} testID="task-preview">
        <View style={styles.paneHeader}>
          {headerLeading}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.paneTitle} numberOfLines={2}>
              {task.title}
            </Text>
            <Text style={styles.paneSubtitle} numberOfLines={2}>
              {headerSubtitle}
            </Text>
          </View>
          {headerRight}
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={styles.iconBtn}
          >
            <X size={18} color="#64748B" strokeWidth={2.25} />
          </Pressable>
        </View>
        <ScrollView
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={styles.paneBody}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {body}
        </ScrollView>
        {footer ? <View style={styles.paneFooter}>{footer}</View> : null}
      </View>
    );
  }

  return (
    <AlenioBottomSheet
      visible={visible}
      title={task.title}
      subtitle={headerSubtitle}
      onClose={onClose}
      compact
      showCloseButton
      showMoreIndicator
      testID="task-preview"
      headerLeading={headerLeading}
      headerRight={headerRight}
      footer={footer ?? undefined}
    >
      {body}
    </AlenioBottomSheet>
  );
}

const styles = StyleSheet.create({
  pane: {
    flex: 1,
    minHeight: 0,
  },
  paneHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  paneTitle: {
    fontSize: 17,
    lineHeight: 21,
    fontWeight: "800",
    color: colors.textPrimary,
    letterSpacing: -0.35,
  },
  paneSubtitle: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
    color: colors.textMuted,
  },
  paneBody: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 18,
    gap: 8,
  },
  paneFooter: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  kindIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  awaitingCard: {
    marginBottom: 4,
    paddingHorizontal: 13,
    paddingVertical: 13,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2DEFA",
    backgroundColor: "#FCFBFF",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
  },
  awaitingIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEEAFE",
  },
  awaitingEyebrow: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: "800",
    letterSpacing: 0.75,
    color: "#7B6BC2",
  },
  awaitingTitle: {
    marginTop: 3,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "700",
    color: "#28213F",
  },
  awaitingBody: {
    marginTop: 3,
    fontSize: 10.5,
    lineHeight: 15,
    color: "#716A82",
  },
  feedbackState: {
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    marginTop: 4,
    padding: 28,
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#EEF2FF",
  },
  feedbackStateText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#64748B",
    textAlign: "center",
    lineHeight: 20,
  },
  feedbackError: {
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    marginTop: 4,
    padding: 24,
    borderWidth: 1,
    borderColor: "#FECACA",
    gap: 12,
  },
  feedbackErrorTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0F172A",
  },
  retryButton: {
    alignSelf: "flex-start",
    backgroundColor: "#4361EE",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
});
