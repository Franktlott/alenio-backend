import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, useColorScheme, View } from "react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { AppText } from "@/components/ui";
import { workspaceColorsFor } from "@/components/workspace/workspace-colors";
import { api } from "@/lib/api/api";
import {
  defaultScheduleDraft, draftFromSchedule, draftToInput, needsCompletionChoice, REMINDER_CHOICES, REPEAT_CHOICES,
  scheduleIssue, WEEKDAY_LABELS, WEEKDAY_NAMES, type ScheduleDraft,
} from "@/lib/form-schedule";
import { formsApi, formsKey, type FormSchedule } from "@/lib/forms";
import type { Team } from "@/lib/types";
import { Choice, DateField, fieldStyles, TimeField } from "./FormScheduleFields";
import { FormPrimaryButton } from "./FormScreenChrome";

const ROLE_CHOICES = [
  { value: "team_leader", label: "Team leaders" },
  { value: "member", label: "Members" },
] as const;

/** Query key for one form's schedules. Shared so every screen refreshes together. */
export const formSchedulesKey = (teamId: string, formId: string) => ["forms", teamId, "schedules", formId] as const;

/**
 * Schedule a published form: when it is due, who it is for and how often it repeats.
 * Creating or editing one schedule never touches the form's other schedules.
 */
export function FormScheduleSheet({ visible, teamId, userId, formId, formTitle, schedule, onClose, onSaved }: {
  visible: boolean;
  teamId: string;
  userId: string;
  formId: string;
  formTitle: string;
  /** Present when editing; absent when adding a new schedule. */
  schedule?: FormSchedule;
  onClose: () => void;
  onSaved?: (schedule: FormSchedule) => void;
}) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const client = useQueryClient();
  const [draft, setDraft] = useState<ScheduleDraft>(() => (schedule ? draftFromSchedule(schedule) : defaultScheduleDraft(formTitle)));
  const [named, setNamed] = useState(Boolean(schedule));
  // Start fresh each time the sheet opens, for either a new or an existing schedule.
  useEffect(() => {
    if (!visible) return;
    setDraft(schedule ? draftFromSchedule(schedule) : defaultScheduleDraft(formTitle));
    setNamed(Boolean(schedule));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, schedule?.id]);
  const team = useQuery({ queryKey: ["team", teamId], queryFn: () => api.get<Team>(`/api/teams/${teamId}`), enabled: visible });
  const save = useMutation({
    mutationFn: () => {
      const input = draftToInput(draft);
      return schedule ? formsApi.updateSchedule(teamId, formId, schedule.id, input) : formsApi.createSchedule(teamId, formId, input);
    },
    onSuccess: (saved) => {
      void client.invalidateQueries({ queryKey: formSchedulesKey(teamId, formId) });
      void client.invalidateQueries({ queryKey: formsKey(userId, teamId), exact: true });
      void client.invalidateQueries({ queryKey: ["forms", teamId, "occurrences"] });
      void client.invalidateQueries({ queryKey: [...formsKey(userId, teamId), "execution", formId] });
      onSaved?.(saved);
      onClose();
    },
  });
  const issue = scheduleIssue(draft);
  const change = (patch: Partial<ScheduleDraft>) => { save.reset(); setDraft((current) => ({ ...current, ...patch })); };
  const members = team.data?.members ?? [];
  const timezone = team.data?.timezone;
  const label = (text: string) => <AppText variant="meta" color={theme.secondary}>{text}</AppText>;
  const editingWindows = Boolean(draft.windows && draft.windows.length > 1);

  return <AlenioBottomSheet visible={visible} title={schedule ? "Edit schedule" : "Schedule"} subtitle={formTitle} compact showCloseButton
    onClose={onClose} headerLeading={<CalendarClock size={20} color={theme.plum} />}
    footer={<View style={styles.footer}>
      {issue ? <AppText variant="supporting" color={theme.overdue} accessibilityRole="alert" testID="form-schedule-issue">{issue}</AppText> : null}
      {save.isError ? <AppText variant="supporting" color={theme.overdue} accessibilityRole="alert" testID="form-schedule-error">
        {save.error instanceof Error ? save.error.message : "Couldn't save the schedule."}
      </AppText> : null}
      <FormPrimaryButton label={schedule ? "Save changes" : "Create schedule"} fullWidth disabled={Boolean(issue) || save.isPending}
        loading={save.isPending} onPress={() => save.mutate()} testID="form-schedule-save" />
    </View>}
    testID="form-schedule-sheet">
    <View style={styles.stack}>
      <View style={fieldStyles.stack}>
        {label("Schedule name")}
        <TextInput testID="form-schedule-name" accessibilityLabel="Schedule name" value={draft.name} maxLength={120}
          onChangeText={(name) => { setNamed(true); change({ name }); }}
          placeholder={formTitle} placeholderTextColor={theme.muted}
          style={[fieldStyles.input, { borderColor: theme.border, backgroundColor: theme.control, color: theme.ink }]} />
        {!named ? <AppText variant="meta" color={theme.secondary}>Defaults to the form name.</AppText> : null}
      </View>

      <View style={fieldStyles.row}>
        <DateField label="Due date" value={draft.dueDate} theme={theme} testID="form-schedule-due-date"
          onChange={(dueDate) => change({ dueDate: dueDate ?? draft.dueDate })} />
        {editingWindows ? null : <TimeField label="Due time" minutes={draft.dueMinutes} theme={theme} testID="form-schedule-due-time"
          onChange={(dueMinutes) => change({ dueMinutes })} />}
      </View>
      {editingWindows ? <AppText variant="meta" color={theme.secondary}>This schedule runs several times a day. Its times stay as they are.</AppText> : null}

      <View style={fieldStyles.stack}>
        {label("Repeat")}
        <View accessibilityRole="radiogroup" style={fieldStyles.row}>
          {REPEAT_CHOICES.map((choice) => <Choice key={choice.value} label={choice.label} selected={draft.repeat === choice.value} theme={theme}
            testID={`form-schedule-repeat-${choice.value}`} onPress={() => change({ repeat: choice.value })} />)}
        </View>
        {draft.repeat === "custom" ? <View style={fieldStyles.row} accessibilityLabel="Days of the week">
          {WEEKDAY_LABELS.map((day, index) => {
            const selected = draft.customDays.includes(index);
            return <Pressable key={day} accessibilityRole="checkbox" accessibilityLabel={WEEKDAY_NAMES[index]} accessibilityState={{ checked: selected }}
              testID={`form-schedule-day-${index}`}
              onPress={() => change({ customDays: selected ? draft.customDays.filter((item) => item !== index) : [...draft.customDays, index] })}
              style={[styles.day, { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.soft : theme.control }]}>
              <AppText variant="meta" color={selected ? theme.plum : theme.secondary}>{day}</AppText>
            </Pressable>;
          })}
        </View> : null}
      </View>

      <View style={fieldStyles.stack}>
        {label("Assigned to (optional)")}
        <View accessibilityRole="radiogroup" style={fieldStyles.row}>
          <Choice label="Anyone" theme={theme} selected={draft.assignScope === "WORKSPACE"} testID="form-schedule-assign-workspace"
            onPress={() => change({ assignScope: "WORKSPACE", completionMode: "SHARED" })} />
          <Choice label="A role" theme={theme} selected={draft.assignScope === "ROLE"} testID="form-schedule-assign-role"
            onPress={() => change({ assignScope: "ROLE", assignRole: draft.assignRole ?? "member" })} />
          <Choice label="People" theme={theme} selected={draft.assignScope === "USER"} testID="form-schedule-assign-user"
            onPress={() => change({ assignScope: "USER" })} />
        </View>
        {draft.assignScope === "WORKSPACE" ? <AppText variant="meta" color={theme.secondary}>
          Left unassigned, it's available to every eligible member.
        </AppText> : null}
        {draft.assignScope === "ROLE" ? <View accessibilityRole="radiogroup" style={fieldStyles.row}>
          {ROLE_CHOICES.map((choice) => <Choice key={choice.value} label={choice.label} theme={theme} selected={draft.assignRole === choice.value}
            testID={`form-schedule-role-${choice.value}`} onPress={() => change({ assignRole: choice.value })} />)}
        </View> : null}
        {draft.assignScope === "USER" ? <View style={fieldStyles.row}>
          {members.length ? members.map((member) => {
            const selected = draft.assignUserIds.includes(member.userId);
            return <Pressable key={member.userId} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
              testID={`form-schedule-person-${member.userId}`}
              onPress={() => change({ assignUserIds: selected ? draft.assignUserIds.filter((id) => id !== member.userId) : [...draft.assignUserIds, member.userId] })}
              style={[styles.person, { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.soft : theme.control }]}>
              <AppText variant="rowTitle" color={selected ? theme.plum : theme.secondary}>{member.user?.name || member.user?.email || "Member"}</AppText>
            </Pressable>;
          }) : <AppText variant="supporting" color={theme.secondary}>{team.isPending ? "Loading people…" : "No people found."}</AppText>}
        </View> : null}
      </View>

      {needsCompletionChoice(draft) ? <View style={fieldStyles.stack}>
        {label("Completion")}
        <View accessibilityRole="radiogroup" style={fieldStyles.row}>
          <Choice label="One completion" theme={theme} selected={draft.completionMode === "SHARED"} testID="form-schedule-shared"
            onPress={() => change({ completionMode: "SHARED" })} />
          <Choice label="Each person" theme={theme} selected={draft.completionMode === "INDIVIDUAL"} testID="form-schedule-individual"
            onPress={() => change({ completionMode: "INDIVIDUAL" })} />
        </View>
        <AppText variant="meta" color={theme.secondary}>
          {draft.completionMode === "SHARED" ? "The first completion covers everyone assigned." : "Everyone assigned gets their own item to complete."}
        </AppText>
      </View> : null}

      <View style={fieldStyles.stack}>
        {label("Reminder (optional)")}
        <View accessibilityRole="radiogroup" style={fieldStyles.row}>
          {REMINDER_CHOICES.map((choice) => <Choice key={String(choice.value)} label={choice.label} theme={theme}
            selected={draft.reminderMinutes === choice.value} testID={`form-schedule-reminder-${choice.value ?? "none"}`}
            onPress={() => change({ reminderMinutes: choice.value })} />)}
        </View>
      </View>

      {timezone ? <AppText variant="meta" color={theme.secondary}>Times use the workspace time zone: {timezone}.</AppText> : null}
    </View>
  </AlenioBottomSheet>;
}

const styles = StyleSheet.create({
  stack: { gap: 16 },
  footer: { gap: 8 },
  day: { minWidth: 44, minHeight: 44, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  person: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
