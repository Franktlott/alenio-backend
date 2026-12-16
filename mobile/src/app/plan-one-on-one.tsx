import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  Platform,
  Switch,
  StyleSheet,
  TouchableOpacity,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  UserRound,
  Video,
} from "lucide-react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/api";
import { useSession } from "@/lib/auth/use-session";
import { ME_QUERY_KEY } from "@/lib/auth/me-query";
import { invalidateDevelopmentCaches } from "@/lib/invalidate-development-caches";
import { isLeaderRole, memberMatchesUserId } from "@/lib/member-identity";
import type { Team } from "@/lib/types";
import {
  ONE_ON_ONE_DEFAULT_DURATION_MINUTES,
  ONE_ON_ONE_DURATION_OPTIONS,
  ONE_ON_ONE_EVENT_COLOR,
  ONE_ON_ONE_REMINDER_MINUTES,
  oneOnOneEndFromDuration,
  oneOnOneEventTitle,
  type OneOnOneCalendarEventFields,
} from "@/lib/plan-one-on-one";
import { durationMinutesFromRange } from "@/lib/video-meeting-duration";
import { UserAvatar } from "@/components/UserAvatar";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import { Button, SegmentedControl } from "@/components/ui";
import { workspaceColors } from "@/components/workspace/workspace-colors";

/** Shared primary-button look (matches Mark complete). */
const PRIMARY_BUTTON_STYLE = {
  backgroundColor: workspaceColors.light.accent,
  shadowOpacity: 0,
  elevation: 0,
} as const;

const DURATION_OPTIONS = ONE_ON_ONE_DURATION_OPTIONS.map((minutes) => ({
  key: String(minutes),
  label: `${minutes} min`,
}));

type CalendarEvent = OneOnOneCalendarEventFields & {
  id: string;
  title: string;
  description?: string | null;
  startDate: string;
  endDate?: string | null;
  allDay: boolean;
  color: string;
  teamId: string;
  createdById: string;
  isHidden?: boolean;
  isVideoMeeting?: boolean;
};

function memberDisplayName(
  name: string | null | undefined,
  email: string | null | undefined,
): string {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  return email?.split("@")[0] ?? "Team member";
}

function FieldRow({
  icon: Icon,
  value,
  placeholder,
  onPress,
  testID,
  leading,
  accessibilityLabel,
}: {
  icon?: typeof Calendar;
  value: string;
  placeholder?: boolean;
  onPress: () => void;
  testID?: string;
  leading?: React.ReactNode;
  accessibilityLabel?: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.72}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? value}
      testID={testID}
    >
      <View style={styles.fieldRow}>
        <View style={styles.fieldLeading}>
          {leading ?? (Icon ? <Icon size={16} color="#64748B" strokeWidth={2} /> : null)}
        </View>
        <Text
          style={[styles.fieldValue, placeholder ? styles.fieldPlaceholder : null]}
          numberOfLines={1}
        >
          {value}
        </Text>
        <ChevronRight size={14} color="#64748B" strokeWidth={2.2} />
      </View>
    </TouchableOpacity>
  );
}

export default function PlanOneOnOneScreen() {
  const {
    teamId,
    memberUserId: initialMemberUserId,
    myRole,
    eventId,
    startDate: initialStartDate,
  } = useLocalSearchParams<{
    teamId: string;
    memberUserId?: string;
    myRole?: string;
    eventId?: string;
    startDate?: string;
  }>();

  const { data: session } = useSession();
  const queryClient = useQueryClient();

  const { data: meProfile } = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: () =>
      api.get<{ id: string; name: string; email: string; image: string | null }>("/api/me"),
    enabled: !!session?.user,
    staleTime: 1000 * 60,
  });

  const { data: team, isLoading: teamLoading } = useQuery({
    queryKey: ["team", teamId],
    queryFn: () => api.get<Team>(`/api/teams/${teamId}`),
    enabled: !!teamId,
  });

  const { data: teamsList = [] } = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<Team[]>("/api/teams"),
    enabled: !!session?.user,
    staleTime: 1000 * 60,
  });

  const sessionUserId = typeof session?.user?.id === "string" ? session.user.id : "";
  const sessionEmail = typeof session?.user?.email === "string" ? session.user.email : "";
  const myEmail = meProfile?.email || sessionEmail;
  const resolvedUserId = meProfile?.id || sessionUserId;
  const listTeamRole = teamsList.find((t) => t.id === teamId)?.role;
  const membership =
    team?.members?.find(
      (m) =>
        resolvedUserId &&
        (m.userId === resolvedUserId || m.user.id === resolvedUserId),
    ) ??
    team?.members?.find((m) => memberMatchesUserId(m, "", myEmail)) ??
    null;
  const paramRole =
    typeof myRole === "string" ? myRole : Array.isArray(myRole) ? myRole[0] : undefined;
  const resolvedRole =
    (team as Team & { role?: string } | undefined)?.role ||
    listTeamRole ||
    paramRole ||
    membership?.role ||
    null;
  const currentUserId = membership?.userId || resolvedUserId;
  const isOwnerOrLeader = isLeaderRole(resolvedRole);
  const isEditing = !!eventId;

  const cachedEvents =
    queryClient.getQueryData<CalendarEvent[]>(["calendar-events", teamId]) ?? [];
  const existingEvent = isEditing
    ? cachedEvents.find((event) => event.id === eventId)
    : null;

  const paramStartDate =
    typeof initialStartDate === "string"
      ? initialStartDate
      : Array.isArray(initialStartDate)
        ? initialStartDate[0]
        : undefined;
  const defaultStart = existingEvent?.startDate
    ? new Date(existingEvent.startDate)
    : paramStartDate && !Number.isNaN(Date.parse(paramStartDate))
      ? new Date(
          paramStartDate.includes("T")
            ? paramStartDate
            : `${paramStartDate}T12:00:00`,
        )
      : new Date();
  if (!existingEvent?.startDate) {
    if (paramStartDate && !paramStartDate.includes("T")) {
      defaultStart.setHours(12, 0, 0, 0);
    } else if (!paramStartDate) {
      defaultStart.setMinutes(0, 0, 0);
      defaultStart.setHours(defaultStart.getHours() + 1);
    }
  }

  const [selectedMemberUserId, setSelectedMemberUserId] = useState(
    existingEvent?.oneOnOneMemberUserId ?? initialMemberUserId ?? "",
  );
  const [eventStart, setEventStart] = useState<Date>(defaultStart);
  const [durationMinutes, setDurationMinutes] = useState(() => {
    if (existingEvent?.startDate && existingEvent.endDate) {
      return durationMinutesFromRange(
        new Date(existingEvent.startDate),
        new Date(existingEvent.endDate),
      );
    }
    return ONE_ON_ONE_DEFAULT_DURATION_MINUTES;
  });
  const [isVideoMeeting, setIsVideoMeeting] = useState(
    existingEvent?.isVideoMeeting ?? true,
  );
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const memberOptions = useMemo(() => {
    return (team?.members ?? [])
      .filter((member) => !currentUserId || member.userId !== currentUserId)
      .map((member) => ({
        userId: member.userId,
        label: memberDisplayName(member.user.name, member.user.email),
        user: member.user,
        role: member.role,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [currentUserId, team?.members]);

  const selectedMember =
    memberOptions.find((member) => member.userId === selectedMemberUserId) ?? null;
  const eventEnd = oneOnOneEndFromDuration(eventStart, durationMinutes);

  const createMutation = useMutation({
    mutationFn: (data: object) =>
      api.post<CalendarEvent>(`/api/teams/${teamId}/events`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["calendar-events", teamId] });
      queryClient.invalidateQueries({ queryKey: ["planned-one-on-ones", teamId] });
      void invalidateDevelopmentCaches(queryClient, teamId);
      router.back();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: object }) =>
      api.patch<CalendarEvent>(`/api/teams/${teamId}/events/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["calendar-events", teamId] });
      queryClient.invalidateQueries({ queryKey: ["planned-one-on-ones", teamId] });
      void invalidateDevelopmentCaches(queryClient, teamId);
      router.back();
    },
  });

  const handleSave = () => {
    if (!isOwnerOrLeader) {
      setFormError("Only workspace owners and team leaders can schedule check-ins.");
      return;
    }
    if (!selectedMemberUserId) {
      setFormError("Choose a team member for this check-in.");
      return;
    }

    const title = oneOnOneEventTitle(selectedMember?.label ?? "");
    const payload = {
      title,
      startDate: eventStart.toISOString(),
      endDate: eventEnd.toISOString(),
      allDay: false,
      color: ONE_ON_ONE_EVENT_COLOR,
      isHidden: true,
      isOneOnOne: true,
      oneOnOneMemberUserId: selectedMemberUserId,
      isVideoMeeting: isVideoMeeting,
      reminderMinutes: ONE_ON_ONE_REMINDER_MINUTES,
      assigneeIds: [selectedMemberUserId],
    };

    setFormError(null);
    if (isEditing && eventId) {
      updateMutation.mutate({ id: eventId, data: payload });
      return;
    }
    createMutation.mutate(payload);
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const mutationError =
    (createMutation.error instanceof Error ? createMutation.error.message : null) ??
    (updateMutation.error instanceof Error ? updateMutation.error.message : null);

  if (teamLoading && !resolvedRole) {
    return (
      <AlenioBottomSheet
        asScreen
        title={isEditing ? "Edit check-in" : "Schedule check-in"}
        subtitle="Add to this workspace"
        onClose={() => router.back()}
        showCloseButton
        scrollEnabled={false}
        compact
        testID="plan-one-on-one-loading"
      >
        <View style={{ paddingVertical: 36, alignItems: "center" }}>
          <ActivityIndicator color={workspaceColors.light.accent} />
        </View>
      </AlenioBottomSheet>
    );
  }

  if (!isOwnerOrLeader) {
    return (
      <AlenioBottomSheet
        asScreen
        title="Schedule check-in"
        subtitle="Leaders only"
        onClose={() => router.back()}
        showCloseButton
        scrollEnabled={false}
        compact
        testID="plan-one-on-one-forbidden"
        footer={
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            onPress={() => router.back()}
            label="Go back"
          />
        }
      >
        <View style={{ paddingVertical: 20, paddingHorizontal: 8 }}>
          <Text
            style={{
              fontSize: 15,
              fontWeight: "600",
              color: "#64748B",
              textAlign: "center",
              lineHeight: 22,
            }}
          >
            Only leaders can schedule check-ins.
          </Text>
        </View>
      </AlenioBottomSheet>
    );
  }

  const scheduleForm = (
    <>
      <View style={styles.hero}>
        <Text style={styles.intro}>
          Block time on your calendar, then start the check-in when you meet.
        </Text>
      </View>

      {formError || mutationError ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{formError ?? mutationError}</Text>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Who</Text>
        <View style={styles.card}>
          <FieldRow
            testID="plan-one-on-one-member-picker"
            accessibilityLabel={
              selectedMember
                ? `Team member, ${selectedMember.label}`
                : "Choose team member"
            }
            value={selectedMember?.label ?? "Choose team member"}
            placeholder={!selectedMember}
            onPress={() => {
              setShowStartPicker(false);
              setShowStartTimePicker(false);
              setShowMemberPicker(true);
            }}
            leading={
              selectedMember ? (
                <UserAvatar
                  user={selectedMember.user}
                  size={28}
                  radius={14}
                  resetKey={selectedMember.userId}
                />
              ) : (
                <UserRound size={16} color="#64748B" strokeWidth={2} />
              )
            }
          />
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>When</Text>
        <View style={styles.card}>
          <FieldRow
            icon={Calendar}
            accessibilityLabel={`Date, ${eventStart.toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
              year: "numeric",
            })}`}
            value={eventStart.toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
            onPress={() => {
              setShowMemberPicker(false);
              setShowStartTimePicker(false);
              setShowStartPicker(true);
            }}
          />
          <View style={styles.cardDivider} />
          <FieldRow
            icon={Clock}
            accessibilityLabel={`Time, ${eventStart.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
            })}`}
            value={eventStart.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
            })}
            onPress={() => {
              setShowMemberPicker(false);
              setShowStartPicker(false);
              setShowStartTimePicker(true);
            }}
          />
        </View>
        <Text style={styles.helperText}>
          Ends at{" "}
          {eventEnd.toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
          })}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Duration</Text>
        <SegmentedControl
          options={DURATION_OPTIONS}
          value={String(durationMinutes)}
          onChange={(key) => setDurationMinutes(Number(key))}
          testID="plan-one-on-one-duration"
          testIDPrefix="plan-one-on-one-duration"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Meeting</Text>
        <View style={styles.videoRow}>
          <Video size={16} color="#64748B" strokeWidth={2} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.videoTitle}>Video meeting</Text>
            <Text style={styles.videoSubtitle}>
              Add a join link on the calendar event.
            </Text>
          </View>
          <Switch
            value={isVideoMeeting}
            onValueChange={setIsVideoMeeting}
            trackColor={{ false: "#DDE3EA", true: workspaceColors.light.accent }}
            thumbColor="#FFFFFF"
            ios_backgroundColor="#DDE3EA"
          />
        </View>
      </View>
    </>
  );

  const closePicker = () => {
    setShowMemberPicker(false);
    setShowStartPicker(false);
    setShowStartTimePicker(false);
  };

  const pickerMode = showMemberPicker
    ? "member"
    : showStartPicker
      ? "date"
      : showStartTimePicker
        ? "time"
        : "form";

  const memberPanel = (
    <View testID="check-in-member-picker">
      {memberOptions.length === 0 ? (
        <View style={styles.emptyMembers}>
          <Text style={styles.emptyMembersText}>
            No other team members available.
          </Text>
        </View>
      ) : (
        memberOptions.map((member) => {
          const active = member.userId === selectedMemberUserId;
          return (
            <Pressable
              key={member.userId}
              onPress={() => {
                setSelectedMemberUserId(member.userId);
                setShowMemberPicker(false);
              }}
              style={[styles.memberRow, active ? styles.memberRowActive : null]}
            >
              <UserAvatar
                user={member.user}
                size={36}
                radius={18}
                resetKey={member.userId}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.memberLabel,
                  active ? styles.memberLabelActive : null,
                ]}
              >
                {member.label}
              </Text>
            </Pressable>
          );
        })
      )}
    </View>
  );

  const datePanel = (
    <View style={styles.inlinePickerBody} testID="plan-one-on-one-date-picker">
      <DateTimePicker
        value={eventStart}
        mode="date"
        display={Platform.OS === "ios" ? "inline" : "calendar"}
        onChange={(_e, date) => {
          if (Platform.OS !== "ios") {
            setShowStartPicker(false);
          }
          if (!date) return;
          const next = new Date(eventStart);
          next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
          setEventStart(next);
        }}
        style={Platform.OS === "ios" ? { alignSelf: "center", marginHorizontal: 8 } : undefined}
      />
    </View>
  );

  const timePanel = (
    <View style={styles.inlinePickerBody} testID="plan-one-on-one-time-picker">
      <DateTimePicker
        value={eventStart}
        mode="time"
        display="spinner"
        onChange={(_e, date) => {
          if (Platform.OS !== "ios") {
            setShowStartTimePicker(false);
          }
          if (!date) return;
          const next = new Date(eventStart);
          next.setHours(date.getHours(), date.getMinutes(), 0, 0);
          setEventStart(next);
        }}
      />
    </View>
  );

  const sheetTitle =
    pickerMode === "member"
      ? "Choose team member"
      : pickerMode === "date"
        ? "Date"
        : pickerMode === "time"
          ? "Time"
          : isEditing
            ? "Edit check-in"
            : "Schedule check-in";

  const sheetSubtitle =
    pickerMode === "member"
      ? "Who is this check-in with?"
      : pickerMode === "date" || pickerMode === "time"
        ? "When should this check-in start?"
        : "Add to this workspace";

  const sheetBody =
    pickerMode === "member"
      ? memberPanel
      : pickerMode === "date"
        ? datePanel
        : pickerMode === "time"
          ? timePanel
          : scheduleForm;

  const backButton =
    pickerMode === "form" ? null : (
      <TouchableOpacity
        onPress={closePicker}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Back"
        testID="plan-one-on-one-picker-back"
        style={styles.backBtn}
      >
        <ChevronLeft size={20} color="#27304D" strokeWidth={2.4} />
      </TouchableOpacity>
    );

  const footer =
    pickerMode === "form" ? (
      <Button
        variant="primary"
        style={PRIMARY_BUTTON_STYLE}
        size="lg"
        fullWidth
        loading={isSaving}
        disabled={isSaving || teamLoading}
        onPress={handleSave}
        testID="save-plan-one-on-one-button"
        label={isEditing ? "Save check-in" : "Schedule check-in"}
      />
    ) : pickerMode === "member" ? (
      <Button
        variant="secondary"
        size="lg"
        fullWidth
        onPress={closePicker}
        label="Cancel"
        testID="plan-one-on-one-member-cancel"
      />
    ) : (
      <Button
        variant="primary"
        style={PRIMARY_BUTTON_STYLE}
        size="lg"
        fullWidth
        onPress={closePicker}
        label="Done"
        testID="plan-one-on-one-picker-done"
      />
    );

  return (
    <AlenioBottomSheet
      asScreen
      title={sheetTitle}
      subtitle={sheetSubtitle}
      onClose={pickerMode === "form" ? () => router.back() : closePicker}
      showCloseButton={pickerMode === "form"}
      showScrollIndicator
      bodyHeightRatio={0.72}
      avoidKeyboard={false}
      testID="plan-one-on-one-modal"
      headerLeading={
        pickerMode === "form" ? (
          <View style={styles.headerIcon}>
            <CheckInIcon size={18} color="#059669" strokeWidth={1.8} />
          </View>
        ) : (
          backButton
        )
      }
      footer={footer}
    >
      {sheetBody}
    </AlenioBottomSheet>
  );
}

const styles = StyleSheet.create({
  headerIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ECFDF5",
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F4FA",
    marginRight: 2,
  },
  hero: {
    alignItems: "center",
    paddingHorizontal: 12,
    marginBottom: 4,
  },
  intro: {
    maxWidth: 300,
    color: "#64748B",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    textAlign: "center",
  },
  errorCard: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FFF7F7",
  },
  errorText: {
    color: "#B42318",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  section: {
    marginTop: 16,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
    letterSpacing: -0.2,
  },
  card: {
    overflow: "hidden",
    borderRadius: 14,
    backgroundColor: workspaceColors.light.neutral,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 50,
    backgroundColor: workspaceColors.light.border,
  },
  fieldRow: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  fieldLeading: {
    width: 28,
    height: 28,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  fieldValue: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    color: "#0F172A",
  },
  fieldPlaceholder: {
    color: "#94A3B8",
    fontWeight: "600",
  },
  helperText: {
    marginLeft: 2,
    color: "#94A3B8",
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "500",
  },
  videoRow: {
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    backgroundColor: workspaceColors.light.neutral,
  },
  videoTitle: {
    color: "#0F172A",
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
  },
  videoSubtitle: {
    marginTop: 2,
    color: "#64748B",
    fontSize: 12,
    lineHeight: 15,
  },
  emptyMembers: {
    paddingHorizontal: 16,
    paddingVertical: 28,
    alignItems: "center",
  },
  emptyMembersText: {
    fontSize: 14,
    color: "#94A3B8",
    textAlign: "center",
  },
  memberRow: {
    minHeight: 52,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    backgroundColor: workspaceColors.light.neutral,
  },
  memberRowActive: {
    backgroundColor: workspaceColors.light.soft,
  },
  memberLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: "#0F172A",
  },
  memberLabelActive: {
    fontWeight: "700",
  },
  inlinePickerBody: {
    alignItems: "center",
    paddingTop: 4,
    paddingBottom: 8,
  },
});
