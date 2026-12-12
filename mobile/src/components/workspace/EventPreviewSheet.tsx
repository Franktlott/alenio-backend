import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Image,
} from "react-native";
import {
  CalendarDays,
  Clock3,
  FileText,
  Pencil,
  UserRound,
  Video,
  X,
} from "lucide-react-native";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
  alenioSheetStyles,
} from "@/components/AlenioBottomSheet";
import { UserAvatar } from "@/components/UserAvatar";
import { eventCalendarDayRange } from "@/lib/calendar-grid";
import {
  eventShowsScheduledTime,
  formatEventTimeRange,
} from "@/lib/format-event-time";
import { resolveCalendarEventColor } from "@/lib/calendar-event-colors";
import type { CalendarEvent } from "@/lib/types";
import {
  formatWorkspaceTimeZoneContext,
  workspaceTimeZoneDiffersFromDevice,
} from "@/lib/workspace-event-time";
import { canShowVideoJoin } from "@/lib/video-meeting-join";
import { colors } from "@/theme";

type Props = {
  visible: boolean;
  event: CalendarEvent | null;
  workspaceTimeZone?: string | null;
  isOwnerOrLeader?: boolean;
  embedded?: boolean;
  deleting?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onJoin?: () => void;
  onDelete?: () => void;
};

function formatEventDate(event: CalendarEvent): string {
  const { start, end } = eventCalendarDayRange(event);
  const sameDay = start.toDateString() === end.toDateString();
  if (sameDay) {
    return start.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }
  const startLabel = start.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const endLabel = end.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${startLabel} – ${endLabel}`;
}

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof CalendarDays;
  label: string;
  value: string;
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
            color: colors.textPrimary,
          }}
          numberOfLines={2}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

export function EventPreviewSheet({
  visible,
  event,
  workspaceTimeZone,
  isOwnerOrLeader = false,
  embedded = false,
  deleting = false,
  onClose,
  onEdit,
  onJoin,
  onDelete,
}: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
  }, [event?.id, visible]);

  if (!event) return null;
  if (!visible && !embedded) return null;

  const isExternal = event.isExternal === true;
  const isPrivate = isExternal || event.isHidden === true;
  const isCheckIn = event.isOneOnOne === true;
  const isVideo = event.isVideoMeeting === true;
  const deleteLabel = isCheckIn ? "Delete check-in" : "Delete event";
  const kindLabel = isExternal
    ? "Outlook event"
    : isCheckIn
      ? "Check-in"
      : isVideo
        ? "Video meeting"
        : "Calendar event";
  const visibilityLabel = isPrivate ? "Private" : "Public";
  const approvalLabel =
    event.approvalStatus === "pending"
      ? "Pending approval"
      : event.approvalStatus === "rejected"
        ? "Not approved"
        : null;
  const headerSubtitle = [kindLabel, visibilityLabel, approvalLabel]
    .filter(Boolean)
    .join(" · ");
  const timeLabel = eventShowsScheduledTime(event)
    ? formatEventTimeRange(event.startDate, event.endDate)
    : "All day";
  const workspaceTimeContext =
    !isExternal &&
    eventShowsScheduledTime(event) &&
    workspaceTimeZoneDiffersFromDevice(workspaceTimeZone)
      ? formatWorkspaceTimeZoneContext(workspaceTimeZone)
      : null;
  const accentColor = resolveCalendarEventColor({
    isExternal,
    isOneOnOne: event.isOneOnOne,
    isVideoMeeting: event.isVideoMeeting,
    isHidden: isPrivate,
  });
  const showJoin =
    Boolean(onJoin) &&
    isVideo &&
    canShowVideoJoin(
      event.startDate,
      event.endDate,
      Date.now(),
      isOwnerOrLeader,
    );

  const headerRight = onEdit ? (
    <Pressable
      onPress={onEdit}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={isCheckIn ? "Edit schedule" : "Edit event"}
      testID="workspace-event-preview-edit"
      style={styles.iconBtn}
    >
      <Pencil size={16} color="#4361EE" strokeWidth={2.2} />
    </Pressable>
  ) : null;

  const footer =
    showJoin || onDelete ? (
      <View style={{ width: "100%", gap: 8 }}>
        {confirmDelete && onDelete ? (
          <View style={styles.deleteConfirm}>
            <Text style={styles.deleteConfirmTitle}>
              {isCheckIn ? "Delete this check-in?" : "Delete this event?"}
            </Text>
            <Text style={styles.deleteConfirmBody}>
              “{event.title}” will be removed from the calendar. This cannot be
              undone.
            </Text>
            <View style={styles.deleteConfirmActions}>
              <Pressable
                onPress={() => setConfirmDelete(false)}
                disabled={deleting}
                style={styles.deleteKeepBtn}
                accessibilityRole="button"
                testID="workspace-event-preview-delete-cancel"
              >
                <Text style={styles.deleteKeepText}>Keep it</Text>
              </Pressable>
              <Pressable
                onPress={onDelete}
                disabled={deleting}
                style={[
                  styles.deleteConfirmBtn,
                  deleting ? { opacity: 0.7 } : null,
                ]}
                accessibilityRole="button"
                accessibilityLabel={deleteLabel}
                testID="workspace-event-preview-delete-confirm"
              >
                {deleting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.deleteConfirmBtnText}>Delete</Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            {showJoin ? (
              <Pressable
                onPress={onJoin}
                style={alenioSheetStyles.primaryButton}
                accessibilityRole="button"
                accessibilityLabel={`Join ${event.title}`}
                testID="workspace-event-preview-join"
              >
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 7 }}
                >
                  <Video size={14} color="#FFFFFF" strokeWidth={2.3} />
                  <Text style={alenioSheetStyles.primaryButtonText}>
                    Join call
                  </Text>
                </View>
              </Pressable>
            ) : null}
            {onDelete ? (
              <Pressable
                onPress={() => setConfirmDelete(true)}
                style={alenioSheetStyles.cancelButton}
                accessibilityRole="button"
                accessibilityLabel={deleteLabel}
                testID="workspace-event-preview-delete"
              >
                <Text style={styles.deleteLink}>{deleteLabel}</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>
    ) : null;

  const body = (
    <>
      {event.image ? (
        <View
          style={{
            borderRadius: 12,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: colors.borderStrong,
            backgroundColor: colors.brandSoft,
          }}
        >
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: 4,
              backgroundColor: accentColor,
              zIndex: 1,
            }}
          />
          <Image
            source={{ uri: event.image }}
            style={{ width: "100%", height: 140 }}
            resizeMode="cover"
          />
        </View>
      ) : null}

      <View style={{ marginTop: event.image ? 8 : 0 }}>
        <DetailRow
          icon={CalendarDays}
          label="Date"
          value={formatEventDate(event)}
        />
        <DetailRow icon={Clock3} label="Time" value={timeLabel} />
        {workspaceTimeContext ? (
          <Text
            style={{
              marginLeft: 32,
              marginTop: -2,
              fontSize: 10,
              lineHeight: 13,
              color: colors.textMuted,
            }}
            testID="workspace-event-timezone-context"
          >
            {workspaceTimeContext}
          </Text>
        ) : null}
      </View>

      {event.description?.trim() ? (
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
                {event.description.trim()}
              </Text>
            </View>
          </View>
        </AlenioSheetCard>
      ) : null}

      {event.createdBy ? (
        <View
          style={{
            marginTop: 6,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingVertical: 4,
          }}
        >
          <UserAvatar
            user={event.createdBy}
            size={24}
            radius={12}
            resetKey={event.createdBy.id}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={{
                fontSize: 9,
                lineHeight: 11,
                fontWeight: "700",
                color: colors.textMuted,
              }}
            >
              ORGANIZER
            </Text>
            <Text
              style={{
                marginTop: 0,
                fontSize: 12,
                lineHeight: 15,
                fontWeight: "600",
                color: colors.textPrimary,
              }}
            >
              {event.createdBy.name}
            </Text>
          </View>
          <UserRound size={13} color={colors.textMuted} />
        </View>
      ) : null}
    </>
  );

  if (embedded) {
    return (
      <View style={styles.pane} testID="workspace-event-preview">
        <View style={styles.paneHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.paneTitle} numberOfLines={2}>
              {event.title}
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
      title={event.title}
      subtitle={headerSubtitle}
      onClose={onClose}
      compact
      showCloseButton
      showMoreIndicator
      testID="workspace-event-preview"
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
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteLink: {
    fontSize: 13,
    fontWeight: "700",
    color: "#DC2626",
  },
  deleteConfirm: {
    width: "100%",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FFF7F7",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  deleteConfirmTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0F172A",
    textAlign: "center",
  },
  deleteConfirmBody: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
    color: "#64748B",
    textAlign: "center",
  },
  deleteConfirmActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  deleteKeepBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  deleteKeepText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#64748B",
  },
  deleteConfirmBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#DC2626",
  },
  deleteConfirmBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
