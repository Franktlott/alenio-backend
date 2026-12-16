import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { AppText, Button } from "@/components/ui";
import type { WorkspaceColors } from "@/components/workspace/workspace-colors";
import { minutesLabel, parseClock } from "@/lib/form-schedule";

/** A single-choice chip used for repeat, assignment and reminders. */
export function Choice({ label, selected, onPress, testID, theme, disabled }: {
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

export function TimeField({ label, minutes, onChange, testID, theme }: {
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

export function DateField({ label, value, onChange, testID, theme, clearable }: {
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


export const fieldStyles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-end" },
  stack: { gap: 6 },
  flex: { flex: 1, minWidth: 130, gap: 4 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
});
const styles = StyleSheet.create({
  pill: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  flex: fieldStyles.flex,
  input: fieldStyles.input,
});
