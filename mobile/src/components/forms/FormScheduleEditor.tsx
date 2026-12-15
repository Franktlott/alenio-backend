import DateTimePicker from "@react-native-community/datetimepicker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, Switch, TextInput, useColorScheme, View } from "react-native";
import { AppText, Button } from "@/components/ui";
import { workspaceColorsFor, type WorkspaceColors } from "@/components/workspace/workspace-colors";
import { api } from "@/lib/api/api";
import {
  defaultWindow, FORM_MODE_LABELS, FORM_MODES, minutesLabel, modeOf, parseClock, scheduleIssue, scheduleRequest, scheduleSummary,
  scheduleToInput, WEEKDAY_LABELS, WEEKDAY_NAMES, windowsEvery, type FormMode,
} from "@/lib/form-schedule";
import {
  formsApi, type FormAssignScope, type FormRecurrence, type FormScheduleInput, type FormScheduleWindow,
} from "@/lib/forms";
import type { Team } from "@/lib/types";

const MODE_HINTS: Record<FormMode, string> = {
  on_demand: "Members complete it whenever it's needed. Incident reports, requests and feedback.",
  assigned: "Assign it once to people or a role, with an optional deadline.",
  recurring: "Creates scheduled items automatically. Opening checklists, cleaning routines, daily reports.",
};
const FREQUENCIES: { value: "DAILY" | "WEEKLY" | "MONTHLY"; label: string }[] = [
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Specific days" },
  { value: "MONTHLY", label: "Monthly" },
];
/** An assigned item with no deadline stays open all day and is due at the end of that day. */
const WHOLE_DAY: FormScheduleWindow = { startMinutes: 0, dueMinutes: 1439, graceMinutes: 0 };
const isWholeDay = (window?: FormScheduleWindow) => !window || (window.startMinutes === 0 && window.dueMinutes === 1439);

const todayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

function Pill({ label, selected, onPress, testID, theme, disabled }: {
  label: string; selected: boolean; onPress: () => void; testID: string; theme: WorkspaceColors; disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[styles.pill, { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.soft : theme.control }]}
    >
      <AppText variant="rowTitle" color={selected ? theme.plum : theme.secondary}>{label}</AppText>
    </Pressable>
  );
}

function Section({ title, hint, children, theme }: { title: string; hint?: string; children: React.ReactNode; theme: WorkspaceColors }) {
  return (
    <View style={[styles.section, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <AppText variant="sectionTitle" color={theme.ink} accessibilityRole="header">{title}</AppText>
      {hint ? <AppText variant="supporting" color={theme.secondary}>{hint}</AppText> : null}
      {children}
    </View>
  );
}

function TimeField({ label, minutes, onChange, testID, theme }: {
  label: string; minutes: number; onChange: (minutes: number) => void; testID: string; theme: WorkspaceColors;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const date = new Date(2026, 0, 1, Math.floor((minutes % 1440) / 60), minutes % 60);
  if (Platform.OS === "web") {
    return (
      <View style={styles.flex}>
        <AppText variant="meta" color={theme.secondary}>{label}</AppText>
        <TextInput
          testID={testID}
          accessibilityLabel={label}
          value={text ?? minutesLabel(minutes)}
          onChangeText={(next) => { setText(next); const parsed = parseClock(next); if (parsed !== undefined) onChange(parsed); }}
          onBlur={() => setText(null)}
          style={[styles.input, { borderColor: theme.border, backgroundColor: theme.control, color: theme.ink }]}
        />
      </View>
    );
  }
  return (
    <View style={styles.flex}>
      <AppText variant="meta" color={theme.secondary}>{label}</AppText>
      <Button variant="secondary" size="sm" label={minutesLabel(minutes)} onPress={() => setOpen(!open)} testID={testID} />
      {open ? (
        <DateTimePicker
          value={date}
          mode="time"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          minuteInterval={5}
          onChange={(event, selected) => {
            if (Platform.OS !== "ios" || event.type === "dismissed") setOpen(false);
            if (event.type === "set" && selected) onChange(selected.getHours() * 60 + selected.getMinutes());
          }}
        />
      ) : null}
      {open && Platform.OS === "ios" ? <Button variant="ghost" size="sm" label="Done" onPress={() => setOpen(false)} /> : null}
    </View>
  );
}

function DateField({ label, value, onChange, testID, theme, clearable }: {
  label: string; value?: string | null; onChange: (value: string | null) => void; testID: string; theme: WorkspaceColors; clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const date = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date();
  if (Platform.OS === "web") {
    return (
      <View style={styles.flex}>
        <AppText variant="meta" color={theme.secondary}>{label}</AppText>
        <TextInput
          testID={testID}
          accessibilityLabel={label}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={theme.muted}
          value={value ?? ""}
          onChangeText={(next) => onChange(next.trim() || null)}
          style={[styles.input, { borderColor: theme.border, backgroundColor: theme.control, color: theme.ink }]}
        />
      </View>
    );
  }
  return (
    <View style={styles.flex}>
      <AppText variant="meta" color={theme.secondary}>{label}</AppText>
      <Button variant="secondary" size="sm" label={value || (clearable ? "No end date" : "Choose date")} onPress={() => setOpen(!open)} testID={testID} />
      {open ? (
        <DateTimePicker
          value={date}
          mode="date"
          display={Platform.OS === "ios" ? "inline" : "default"}
          onChange={(event, selected) => {
            if (Platform.OS !== "ios" || event.type === "dismissed") setOpen(false);
            if (event.type !== "set" || !selected) return;
            onChange(`${selected.getFullYear()}-${String(selected.getMonth() + 1).padStart(2, "0")}-${String(selected.getDate()).padStart(2, "0")}`);
          }}
        />
      ) : null}
      {open && Platform.OS === "ios" ? <Button variant="ghost" size="sm" label="Done" onPress={() => setOpen(false)} /> : null}
      {clearable && value ? <Button variant="ghost" size="sm" label="Remove end date" onPress={() => onChange(null)} /> : null}
    </View>
  );
}

const ROLE_CHOICES = [
  { value: "team_leader", label: "Team leaders" },
  { value: "member", label: "Members" },
] as const;

/**
 * Schedule tab of the builder: how a form runs (on demand, assigned or recurring), by whom,
 * and whether one completion covers everyone. It is independent of the fields the form contains. Occurrences are created on the server.
 */
export function FormScheduleEditor({ teamId, formId, published }: {
  teamId: string; formId: string; published: boolean;
}) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const client = useQueryClient();
  const key = ["forms", teamId, "schedule", formId] as const;
  const query = useQuery({ queryKey: key, queryFn: () => formsApi.schedule(teamId, formId) });
  const team = useQuery({ queryKey: ["team", teamId], queryFn: () => api.get<Team>(`/api/teams/${teamId}`) });
  const [input, setInput] = useState<FormScheduleInput | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (query.isSuccess && input === null) setInput(scheduleToInput(query.data));
  }, [query.isSuccess, query.data, input]);
  const save = useMutation({
    mutationFn: (value: FormScheduleInput) => formsApi.saveSchedule(teamId, formId, scheduleRequest(value)),
    onSuccess: (schedule) => {
      client.setQueryData(key, schedule);
      setInput(scheduleToInput(schedule));
      setSaved(true);
      void client.invalidateQueries({ queryKey: ["forms", teamId, "occurrences"] });
    },
  });
  const issue = useMemo(() => (input ? scheduleIssue(input) : undefined), [input]);
  const [repeat, setRepeat] = useState({ hours: "2", from: 8 * 60, to: 20 * 60 });

  if (query.isPending || !input) {
    return <AppText variant="body" color={theme.secondary}>Loading schedule…</AppText>;
  }
  if (query.isError) {
    return <Button variant="secondary" label="Couldn't load the schedule. Try again" onPress={() => void query.refetch()} />;
  }

  const change = (patch: Partial<FormScheduleInput>) => { setSaved(false); setInput({ ...input, ...patch }); };
  const setRecurrence = (recurrence: FormRecurrence) => {
    const windows = recurrence === "ON_DEMAND" ? [] : recurrence === "ONCE" ? [isWholeDay(input.windows[0]) || input.windows.length !== 1 ? WHOLE_DAY : input.windows[0]!]
      : input.windows.length && !(input.recurrence === "ONCE" && isWholeDay(input.windows[0])) ? input.windows : [defaultWindow()];
    change({
      recurrence, windows,
      ...(recurrence === "ONCE" && !input.startDate ? { startDate: todayIso() } : {}),
      ...(recurrence === "ONCE" && input.assignScope === "WORKSPACE" ? { assignScope: "USER" as const } : {}),
      ...(recurrence === "MONTHLY" && !input.dayOfMonth ? { dayOfMonth: new Date().getDate() } : {}),
    });
  };
  const setMode = (mode: FormMode) => {
    if (mode === modeOf(input.recurrence)) return;
    setRecurrence(mode === "on_demand" ? "ON_DEMAND" : mode === "assigned" ? "ONCE" : "DAILY");
  };
  const mode = modeOf(input.recurrence);
  const assigned = mode === "assigned";
  const hasDeadline = assigned && !isWholeDay(input.windows[0]);
  const setDeadline = (minutes: number | null) => change({
    windows: [minutes === null ? WHOLE_DAY : { startMinutes: 0, dueMinutes: Math.max(1, Math.min(1439, minutes)), graceMinutes: 0 }],
  });
  const fillRepeating = () => {
    const every = Math.round(Number(repeat.hours) * 60);
    const windows = windowsEvery(every, repeat.from, repeat.to);
    if (windows.length) change({ windows });
  };
  const patchWindow = (index: number, patch: Partial<FormScheduleWindow>) =>
    change({ windows: input.windows.map((window, at) => (at === index ? { ...window, ...patch } : window)) });
  const recurring = input.recurrence !== "ON_DEMAND";
  const members = team.data?.members ?? [];
  const timezone = team.data?.timezone;

  return (
    <View style={styles.stack} testID="form-schedule-editor">
      <Section theme={theme} title="Availability" hint="Choose how this runs. It doesn't depend on which fields the form has.">
        <View accessibilityRole="radiogroup" style={styles.row}>
          {FORM_MODES.map((value) => (
            <Pill key={value} label={FORM_MODE_LABELS[value]} selected={mode === value} theme={theme}
              testID={`form-schedule-mode-${value.replace("_", "-")}`} onPress={() => setMode(value)} />
          ))}
        </View>
        <AppText variant="supporting" color={theme.secondary}>{MODE_HINTS[mode]}</AppText>
        {mode === "recurring" ? (
          <View accessibilityRole="radiogroup" style={styles.row}>
            {FREQUENCIES.map((option) => (
              <Pill key={option.value} label={option.label} selected={input.recurrence === option.value} theme={theme}
                testID={`form-schedule-${option.value.toLowerCase()}`} onPress={() => setRecurrence(option.value)} />
            ))}
          </View>
        ) : null}
        <AppText variant="supporting" color={theme.secondary} testID="form-schedule-summary">{scheduleSummary(input)}</AppText>
        {recurring && timezone ? <AppText variant="meta" color={theme.secondary}>Times use the workspace time zone: {timezone}.</AppText> : null}
        {!published && recurring ? (
          <AppText variant="supporting" color={theme.secondary}>Scheduled items start appearing in the Agenda once this is published.</AppText>
        ) : null}
      </Section>

      {recurring ? (
        <>
          <Section theme={theme} title="Dates">
            <View style={styles.row}>
              <DateField label={assigned ? "Assigned for" : "Starts"} value={input.startDate ?? todayIso()} theme={theme}
                testID="form-schedule-start" onChange={(startDate) => change({ startDate: startDate ?? todayIso() })} />
              {!assigned ? (
                <DateField label="Ends (optional)" value={input.endDate} theme={theme} clearable testID="form-schedule-end"
                  onChange={(endDate) => change({ endDate })} />
              ) : null}
            </View>
            {input.recurrence === "WEEKLY" ? (
              <View style={styles.row} accessibilityLabel="Days of the week">
                {WEEKDAY_LABELS.map((label, day) => {
                  const selected = input.daysOfWeek.includes(day);
                  return (
                    <Pressable
                      key={label}
                      accessibilityRole="checkbox"
                      accessibilityLabel={WEEKDAY_NAMES[day]}
                      accessibilityState={{ checked: selected }}
                      testID={`form-schedule-day-${day}`}
                      onPress={() => change({ daysOfWeek: selected ? input.daysOfWeek.filter((item) => item !== day) : [...input.daysOfWeek, day] })}
                      style={[styles.day, { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.soft : theme.control }]}
                    >
                      <AppText variant="meta" color={selected ? theme.plum : theme.secondary}>{label}</AppText>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {input.recurrence === "MONTHLY" ? (
              <View style={styles.flex}>
                <AppText variant="meta" color={theme.secondary}>Day of the month</AppText>
                <TextInput
                  testID="form-schedule-day-of-month"
                  accessibilityLabel="Day of the month"
                  keyboardType="number-pad"
                  value={input.dayOfMonth ? String(input.dayOfMonth) : ""}
                  maxLength={2}
                  onChangeText={(text) => {
                    const day = Number(text.replace(/\D/g, ""));
                    change({ dayOfMonth: day >= 1 && day <= 31 ? day : undefined });
                  }}
                  style={[styles.input, { borderColor: theme.border, backgroundColor: theme.control, color: theme.ink }]}
                />
                <AppText variant="meta" color={theme.secondary}>Months with fewer days use their last day.</AppText>
              </View>
            ) : null}
          </Section>

          {assigned ? (
            <Section theme={theme} title="Deadline" hint="Optional. Without a deadline it stays open all day and is due at the end of that day.">
              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <AppText variant="rowTitle" color={theme.ink}>Set a deadline</AppText>
                </View>
                <Switch accessibilityLabel="Set a deadline" testID="form-schedule-deadline" value={hasDeadline}
                  onValueChange={(on) => setDeadline(on ? 17 * 60 : null)} trackColor={{ false: theme.track, true: theme.accent }} />
              </View>
              {hasDeadline ? (
                <TimeField label="Due by" minutes={input.windows[0]!.dueMinutes} theme={theme} testID="form-schedule-deadline-time"
                  onChange={(minutes) => setDeadline(minutes)} />
              ) : null}
            </Section>
          ) : (
          <Section theme={theme} title="Time windows" hint="Each window is one scheduled item. Add several to run it more than once a day.">
            {input.windows.map((window, index) => (
              <View key={index} style={[styles.window, { borderColor: theme.border }]} testID={`form-schedule-window-${index}`}>
                <View style={styles.row}>
                  <TimeField label="Opens" minutes={window.startMinutes} theme={theme} testID={`form-schedule-window-${index}-start`}
                    onChange={(startMinutes) => patchWindow(index, { startMinutes })} />
                  <TimeField label="Due" minutes={window.dueMinutes} theme={theme} testID={`form-schedule-window-${index}-due`}
                    onChange={(dueMinutes) => patchWindow(index, { dueMinutes })} />
                </View>
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <AppText variant="meta" color={theme.secondary}>Grace period (minutes after due)</AppText>
                    <TextInput
                      testID={`form-schedule-window-${index}-grace`}
                      accessibilityLabel="Grace period in minutes"
                      keyboardType="number-pad"
                      value={String(window.graceMinutes)}
                      maxLength={4}
                      onChangeText={(text) => patchWindow(index, { graceMinutes: Math.min(1440, Number(text.replace(/\D/g, "")) || 0) })}
                      style={[styles.input, { borderColor: theme.border, backgroundColor: theme.control, color: theme.ink }]}
                    />
                  </View>
                  {input.windows.length > 1 ? (
                    <Button variant="ghost" iconOnly accessibilityLabel={`Remove window ${index + 1}`} testID={`form-schedule-window-${index}-remove`}
                      icon={<Trash2 size={18} color={theme.overdue} />} onPress={() => change({ windows: input.windows.filter((_, at) => at !== index) })} />
                  ) : null}
                </View>
              </View>
            ))}
            <Button variant="secondary" size="sm" label="Add another window" icon={<Plus size={16} color={theme.plum} />}
              disabled={input.windows.length >= 8} testID="form-schedule-add-window"
              onPress={() => {
                const last = input.windows[input.windows.length - 1];
                const start = last ? Math.min(23 * 60, (last.dueMinutes % 1440) + last.graceMinutes + 60) : 8 * 60;
                change({ windows: [...input.windows, { startMinutes: start, dueMinutes: Math.min(1439, start + 120), graceMinutes: 0 }] });
              }} />
            <View style={[styles.window, { borderColor: theme.border }]} testID="form-schedule-repeat">
              <AppText variant="rowTitle" color={theme.ink}>Repeat through the day</AppText>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <AppText variant="meta" color={theme.secondary}>Every (hours)</AppText>
                  <TextInput testID="form-schedule-repeat-hours" accessibilityLabel="Repeat every hours" keyboardType="decimal-pad"
                    value={repeat.hours} maxLength={4} onChangeText={(hours) => setRepeat({ ...repeat, hours })}
                    style={[styles.input, { borderColor: theme.border, backgroundColor: theme.control, color: theme.ink }]} />
                </View>
                <TimeField label="From" minutes={repeat.from} theme={theme} testID="form-schedule-repeat-from" onChange={(from) => setRepeat({ ...repeat, from })} />
                <TimeField label="Until" minutes={repeat.to} theme={theme} testID="form-schedule-repeat-to" onChange={(to) => setRepeat({ ...repeat, to })} />
              </View>
              <Button variant="secondary" size="sm" label="Replace windows" testID="form-schedule-repeat-apply" onPress={fillRepeating}
                disabled={!windowsEvery(Math.round(Number(repeat.hours) * 60), repeat.from, repeat.to).length} />
            </View>
          </Section>
          )}

          <Section theme={theme} title={assigned ? "Assign to" : "Who"} hint="Choose who is expected to do this.">
            <View accessibilityRole="radiogroup" style={styles.row}>
              {([["WORKSPACE", "Everyone"], ["ROLE", "A role"], ["USER", "Specific people"]] as [FormAssignScope, string][]).map(([value, label]) => (
                <Pill key={value} label={label} theme={theme} selected={input.assignScope === value} testID={`form-schedule-assign-${value.toLowerCase()}`}
                  onPress={() => change({ assignScope: value, ...(value === "ROLE" && !input.assignRole ? { assignRole: "member" } : {}) })} />
              ))}
            </View>
            {input.assignScope === "ROLE" ? (
              <View accessibilityRole="radiogroup" style={styles.row}>
                {ROLE_CHOICES.map((choice) => (
                  <Pill key={choice.value} label={choice.label} theme={theme} selected={input.assignRole === choice.value}
                    testID={`form-schedule-role-${choice.value}`} onPress={() => change({ assignRole: choice.value })} />
                ))}
              </View>
            ) : null}
            {input.assignScope === "USER" ? (
              <View style={styles.row}>
                {members.length ? members.map((member) => {
                  const selected = input.assignUserIds.includes(member.userId);
                  return (
                    <Pressable
                      key={member.userId}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      testID={`form-schedule-person-${member.userId}`}
                      onPress={() => change({ assignUserIds: selected ? input.assignUserIds.filter((id) => id !== member.userId) : [...input.assignUserIds, member.userId] })}
                      style={[styles.pill, { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.soft : theme.control }]}
                    >
                      <AppText variant="rowTitle" color={selected ? theme.plum : theme.secondary}>{member.user?.name || member.user?.email || "Member"}</AppText>
                    </Pressable>
                  );
                }) : <AppText variant="supporting" color={theme.secondary}>{team.isPending ? "Loading people…" : "No people found."}</AppText>}
              </View>
            ) : null}
          </Section>

          <Section theme={theme} title="Completion" hint="Decide whether one completion covers everyone or each person completes their own.">
            <View accessibilityRole="radiogroup" style={styles.row}>
              <Pill label="Shared" theme={theme} selected={input.completionMode === "SHARED"} testID="form-schedule-shared"
                onPress={() => change({ completionMode: "SHARED" })} />
              <Pill label="Individual" theme={theme} selected={input.completionMode === "INDIVIDUAL"} testID="form-schedule-individual"
                onPress={() => change({ completionMode: "INDIVIDUAL" })} />
            </View>
            <AppText variant="supporting" color={theme.secondary}>
              {input.completionMode === "SHARED"
                ? "The first completion satisfies it for everyone assigned."
                : "Each assigned person gets their own item to complete."}
            </AppText>
            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <AppText variant="rowTitle" color={theme.ink}>Schedule active</AppText>
                <AppText variant="supporting" color={theme.secondary}>Turn off to pause new scheduled items.</AppText>
              </View>
              <Switch accessibilityLabel="Schedule active" testID="form-schedule-active" value={input.isActive}
                onValueChange={(isActive) => change({ isActive })} trackColor={{ false: theme.track, true: theme.accent }} />
            </View>
          </Section>
        </>
      ) : null}

      {issue ? <AppText variant="supporting" color={theme.overdue} accessibilityRole="alert" testID="form-schedule-issue">{issue}</AppText> : null}
      {save.isError ? (
        <AppText variant="supporting" color={theme.overdue} accessibilityRole="alert" testID="form-schedule-error">
          {save.error instanceof Error ? save.error.message : "Couldn't save the schedule."}
        </AppText>
      ) : null}
      {saved ? <AppText variant="supporting" color={theme.success} testID="form-schedule-saved">Schedule saved.</AppText> : null}
      <Button label="Save schedule" disabled={Boolean(issue) || save.isPending} loading={save.isPending} testID="form-schedule-save"
        onPress={() => save.mutate(input)} />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 14 },
  section: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-end" },
  flex: { flex: 1, minWidth: 130, gap: 4 },
  pill: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  day: { minWidth: 44, minHeight: 44, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  window: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
});
