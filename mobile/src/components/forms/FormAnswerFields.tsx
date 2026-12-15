import { useEffect, useMemo, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, TextInput, useColorScheme, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import Slider from "@react-native-community/slider";
import { Check, CircleX } from "lucide-react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { AppText, Button } from "@/components/ui";
import { workspaceColorsFor, type WorkspaceColors } from "@/components/workspace/workspace-colors";
import {
  answerNumber, calculateFormValues, completionProgress, evidenceApplies, evidenceKey, formatFormAnswer, noteKey, ratingChoices, showsProgress,
} from "@/lib/form-answers";
import { type FormAnswer, type FormAnswers, type FormDefinition, type FormField } from "@/lib/forms";
import { FormAttachmentView, FormCaptureField } from "./FormCaptureField";

type Props = {
  definition: FormDefinition;
  answers: FormAnswers;
  onChange?: (id: string, value: FormAnswer | undefined) => void;
  onCaptureBusy?: (id: string, busy: boolean) => void;
  teamId: string;
  preview?: boolean;
  disabled?: boolean;
};

export function FormAnswerFields({ definition, answers, onChange, onCaptureBusy, teamId, preview, disabled }: Props) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const editable = Boolean(onChange);
  const values = useMemo(() => editable ? calculateFormValues(definition, answers) : answers, [definition, answers, editable]);
  const sections = preview ? definition.sections.filter((section) => section.title.trim() || section.fields.length) : definition.sections;
  // Progress is a setting of the form, shown only while filling or previewing, never in a response review.
  const progress = useMemo(() => editable && showsProgress(definition) ? completionProgress(definition, answers) : undefined, [definition, answers, editable]);
  return (
    <View style={styles.sections}>
      {definition.description ? <AppText variant="body" color={theme.secondary}>{definition.description}</AppText> : null}
      {progress ? <ProgressCard progress={progress} theme={theme} /> : null}
      {preview && !definition.sections.some((section) => section.fields.length > 0) ? (
        <AppText variant="body" color={theme.secondary}>Add a field in the editor to try it here.</AppText>
      ) : null}
      {sections.map((section) => (
        <View key={section.id} style={[styles.group, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          {section.title ? <AppText variant="sectionTitle" color={theme.ink}>{section.title}</AppText> : null}
          {section.fields.map((field) => {
            if (field.type === "completion") {
              return (
                <CompletionItem key={field.id} field={field} answers={answers} theme={theme} teamId={teamId}
                  onChange={onChange} onCaptureBusy={onCaptureBusy} preview={preview} disabled={disabled} />
              );
            }
            const requireNote = field.type === "yes_no" && field.requireNoteOnNo && answers[field.id] === false;
            const canClear = onChange && !field.required && answers[field.id] !== undefined &&
              (field.type === "date" || field.type === "dropdown" || field.type === "yes_no" ||
                field.type === "rating" || field.type === "slider" || field.type === "image_selection");
            return (
              <View key={field.id} style={styles.field} testID={`forms-answer-${field.id}`}>
                {field.label || field.type !== "description" ? (
                  <View style={styles.question}>
                    <AppText variant="rowTitle" color={theme.ink} style={styles.questionLabel}>
                      {field.label || "Untitled question"}{field.required && field.type !== "formula" && field.type !== "description" ? " *" : ""}
                    </AppText>
                    {canClear ? (
                      <Pressable style={styles.clearAnswer} accessibilityRole="button"
                        accessibilityLabel={`Clear answer for ${field.label || "Untitled question"}`}
                        accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled}
                        onPress={() => onChange(field.id, undefined)} testID={`forms-clear-${field.id}`}>
                        <CircleX size={17} color={disabled ? theme.border : theme.secondary} />
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {field.helpText ? <AppText variant="supporting" color={theme.secondary}>{field.helpText}</AppText> : null}
                {field.type === "description" ? null : onChange ? (
                  <AnswerControl
                    field={field}
                    answers={values}
                    theme={theme}
                    teamId={teamId}
                    disabled={disabled}
                    preview={preview}
                    onChange={(value) => onChange(field.id, value)}
                    onBusyChange={onCaptureBusy ? (busy) => onCaptureBusy(field.id, busy) : undefined}
                  />
                ) : <ReviewValue teamId={teamId} field={field} value={answers[field.id]} theme={theme} />}
                {requireNote ? onChange ? (
                  <AnswerInput
                    fieldId={noteKey(field.id)}
                    label={`Required note for ${field.label}`}
                    value={String(answers[noteKey(field.id)] ?? "")}
                    onChange={(value) => onChange(noteKey(field.id), value || undefined)}
                    theme={theme}
                    disabled={disabled}
                    multiline
                  />
                ) : (
                  <AppText variant="body" color={theme.secondary}>
                    {`Note: ${formatFormAnswer(answers[noteKey(field.id)])}`}
                  </AppText>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function ProgressCard({ progress, theme }: { progress: ReturnType<typeof completionProgress>; theme: WorkspaceColors }) {
  const noun = progress.noun === "items" ? (progress.total === 1 ? "item" : "items") : (progress.total === 1 ? "field" : "fields");
  const label = `${progress.done} of ${progress.total} ${progress.required ? "required " : ""}${noun} ${progress.noun === "items" ? "completed" : "done"}`;
  return (
    <View style={[styles.progressCard, { borderColor: theme.border, backgroundColor: theme.surface }]} testID="forms-progress"
      accessible accessibilityRole="progressbar" accessibilityLabel={`${label}, ${progress.percent}%`}
      accessibilityValue={{ min: 0, max: 100, now: progress.percent }}>
      <View style={styles.progressLine}>
        <AppText variant="rowTitle" color={theme.ink} style={styles.progressText}>{label}</AppText>
        <AppText variant="rowTitle" color={theme.accent} testID="forms-progress-percent">{`${progress.percent}%`}</AppText>
      </View>
      <View style={[styles.progressTrack, { backgroundColor: theme.track }]}>
        <View style={[styles.progressFill, { width: `${progress.percent}%`, backgroundColor: theme.accent }]} />
      </View>
    </View>
  );
}

function CompletionItem({ field, answers, theme, teamId, onChange, onCaptureBusy, preview, disabled }: {
  field: FormField; answers: FormAnswers; theme: WorkspaceColors; teamId: string;
  onChange?: Props["onChange"]; onCaptureBusy?: Props["onCaptureBusy"]; preview?: boolean; disabled?: boolean;
}) {
  const done = answers[field.id] === true;
  const label = field.label || "Untitled item";
  const key = evidenceKey(field);
  const evidenceShown = evidenceApplies(field, answers);
  const evidenceLabel = field.evidence === "photo" ? "Photo" : "Note";
  const evidenceValue = answers[key];
  const references = (field.images ?? []).filter((image) => /^https:\/\//i.test(image.url.trim()));
  const mark = (
    <View style={[styles.completionMark, { borderColor: done ? theme.accent : theme.secondary, backgroundColor: done ? theme.accent : "transparent" }]}>
      {done ? <Check size={16} color={theme.surface} strokeWidth={3} /> : null}
    </View>
  );
  return (
    <View style={styles.field} testID={`forms-answer-${field.id}`}>
      {onChange ? (
        <Pressable
          testID={`forms-completion-${field.id}`}
          accessibilityRole="checkbox"
          accessibilityLabel={`${label}${field.required ? ", required" : ""}`}
          accessibilityState={{ checked: done, disabled: Boolean(disabled) }}
          disabled={disabled}
          // Tapping a checked item again unchecks it so mistakes are easy to undo.
          onPress={() => onChange(field.id, done ? undefined : true)}
          style={[styles.completionRow, { borderColor: done ? theme.accent : theme.border, backgroundColor: done ? theme.soft : theme.control }]}
        >
          {mark}
          <AppText variant="rowTitle" color={theme.ink} style={styles.questionLabel}>
            {label}{field.required ? " *" : ""}
          </AppText>
        </Pressable>
      ) : (
        <View style={styles.completionRow} testID={`forms-completion-${field.id}`}>
          {mark}
          <View style={styles.questionLabel}>
            <AppText variant="rowTitle" color={theme.ink}>{label}</AppText>
            <AppText variant="supporting" color={theme.secondary}>{done ? "Completed" : "Not completed"}</AppText>
          </View>
        </View>
      )}
      {field.helpText ? <AppText variant="supporting" color={theme.secondary}>{field.helpText}</AppText> : null}
      {references.length ? (
        <View style={styles.choices} testID={`forms-completion-${field.id}-references`}>
          {references.map((image, index) => (
            <View key={index} style={styles.reference}>
              <Image source={{ uri: image.url.trim() }} style={styles.referenceImage} accessibilityLabel={image.label || "Reference image"} />
              {image.label ? <AppText variant="meta" color={theme.secondary} numberOfLines={1}>{image.label}</AppText> : null}
            </View>
          ))}
        </View>
      ) : null}
      {onChange && evidenceShown ? (
        <View style={styles.field}>
          <AppText variant="supporting" color={theme.secondary}>
            {`${evidenceLabel}${field.requireEvidence ? " (required)" : " (optional)"}`}
          </AppText>
          {field.evidence === "photo" ? (
            <FormCaptureField teamId={teamId} fieldId={key} type="image" value={evidenceValue}
              onChange={(next) => onChange(key, next === "" ? undefined : next)}
              onBusyChange={onCaptureBusy ? (busy) => onCaptureBusy(key, busy) : undefined} preview={preview} disabled={disabled} />
          ) : (
            <AnswerInput fieldId={key} label={`Note for ${label}`} value={typeof evidenceValue === "string" ? evidenceValue : ""}
              onChange={(value) => onChange(key, value || undefined)} theme={theme} disabled={disabled} multiline />
          )}
        </View>
      ) : null}
      {!onChange && evidenceValue !== undefined ? (
        evidenceValue && typeof evidenceValue === "object" && "assetId" in evidenceValue
          ? <FormAttachmentView teamId={teamId} assetId={evidenceValue.assetId} name={evidenceValue.name} />
          : <AppText variant="body" color={theme.secondary}>{`${evidenceLabel}: ${formatFormAnswer(evidenceValue)}`}</AppText>
      ) : null}
    </View>
  );
}

type ControlProps = {
  field: FormField;
  answers: FormAnswers;
  onChange: (value: FormAnswer | undefined) => void;
  onBusyChange?: (busy: boolean) => void;
  teamId: string;
  theme: WorkspaceColors;
  preview?: boolean;
  disabled?: boolean;
};

function AnswerControl({ field, answers, onChange, onBusyChange, teamId, theme, preview, disabled }: ControlProps) {
  const value = answers[field.id];
  const label = field.label || "Untitled question";
  switch (field.type) {
    case "formula":
      return <AppText variant="body" color={theme.plum}>{typeof value === "number" ? String(value) : "—"}</AppText>;
    case "scanner": case "location": case "signature": case "file": case "image": case "video": case "audio":
      return <FormCaptureField teamId={teamId} fieldId={field.id} type={field.type} value={value}
        onChange={(next) => onChange(next === "" ? undefined : next)} onBusyChange={onBusyChange} preview={preview} disabled={disabled} />;
    case "checkbox":
      return <Choice fieldId={field.id} label={value === true ? "Checked" : "Mark complete"} selected={value === true} onPress={() => onChange(value !== true)} theme={theme} disabled={disabled} role="checkbox" />;
    case "yes_no":
      return <View style={styles.choices}>{[true, false].map((option) => (
        <Choice key={String(option)} fieldId={field.id} label={option ? "Yes" : "No"} selected={value === option} onPress={() => onChange(option)} theme={theme} disabled={disabled} />
      ))}</View>;
    case "dropdown":
      return <Dropdown field={field} value={value} onChange={onChange} theme={theme} disabled={disabled} />;
    case "image_selection":
      return <View style={styles.choices}>{field.images?.map((option, index) => (
        <Choice key={index} fieldId={field.id} label={option.label} imageUrl={option.url} selected={value === option.label} onPress={() => onChange(option.label)} theme={theme} disabled={disabled} />
      ))}</View>;
    case "rating": {
      const min = field.min ?? 1;
      const max = field.max ?? 5;
      const step = field.step ?? 1;
      const choices = ratingChoices(min, max, step);
      if (!choices) return <View style={styles.field}>
        <AppText variant="supporting" color={theme.secondary}>{`Enter a rating from ${min} to ${max}${step > 1 ? ` in steps of ${step}` : ""}.`}</AppText>
        <NumericInput field={field} value={value} onChange={onChange} theme={theme} disabled={disabled} />
      </View>;
      return <View style={styles.choices}>{choices.map((rating) => (
        <Choice key={rating} fieldId={field.id} label={String(rating)} selected={value === rating} onPress={() => onChange(rating)} theme={theme} disabled={disabled} />
      ))}</View>;
    }
    case "slider": {
      const min = field.min ?? 0;
      const max = Math.max(min, field.max ?? 100);
      const number = typeof value === "number" ? value : min;
      return (
        <View>
          <AppText variant="supporting" color={theme.secondary}>{value == null ? "Not set" : String(value)}</AppText>
          <Slider testID={`forms-slider-${field.id}`} accessibilityLabel={label} value={number} minimumValue={min} maximumValue={max} step={Math.max(0, field.step ?? 1)} disabled={disabled || max <= min} minimumTrackTintColor={theme.accent} maximumTrackTintColor={theme.border} onSlidingComplete={onChange} />
          {value == null ? <Button variant="ghost" size="sm" label={`Set to ${min}`} onPress={() => onChange(min)} disabled={disabled} /> : null}
        </View>
      );
    }
    case "number": case "amount":
      return <NumericInput field={field} value={value} onChange={onChange} theme={theme} disabled={disabled} />;
    case "date":
      return <DateAnswer field={field} value={value} onChange={onChange} theme={theme} disabled={disabled} />;
    default:
      return (
        <AnswerInput fieldId={field.id} label={label} value={typeof value === "string" ? value : ""} onChange={(text) => onChange(text || undefined)} theme={theme} disabled={disabled} multiline={field.type === "long_text"} keyboardType={field.type === "email" ? "email-address" : field.type === "phone" ? "phone-pad" : "default"} />
      );
  }
}

function Dropdown({ field, value, onChange, theme, disabled }: Pick<ControlProps, "field" | "onChange" | "theme" | "disabled"> & { value?: FormAnswer }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Button variant="secondary" label={typeof value === "string" ? value : "Choose an answer"} disabled={disabled} testID={`forms-dropdown-${field.id}`} onPress={() => setOpen(!open)} />
      {open ? <View style={styles.choices}>{field.options?.map((option, index) => (
        <Choice key={index} fieldId={field.id} label={option} selected={value === option} onPress={() => { onChange(option); setOpen(false); }} theme={theme} disabled={disabled} />
      ))}</View> : null}
    </View>
  );
}

function DateAnswer({ field, value, onChange, theme, disabled }: Pick<ControlProps, "field" | "onChange" | "theme" | "disabled"> & { value?: FormAnswer }) {
  const [open, setOpen] = useState(false);
  const text = typeof value === "string" ? value : "";
  const candidate = /^\d{4}-\d\d-\d\d$/.test(text) ? new Date(`${text}T12:00:00`) : new Date();
  const date = Number.isNaN(candidate.getTime()) ? new Date() : candidate;
  if (Platform.OS === "web") {
    return <AnswerInput fieldId={field.id} label="Date (YYYY-MM-DD)" value={text} onChange={(next) => onChange(next || undefined)} theme={theme} disabled={disabled} />;
  }
  return (
    <View style={styles.field}>
      <Button variant="secondary" onPress={() => setOpen(!open)} label={text || "Choose date"} disabled={disabled} testID={`forms-date-${field.id}`} />
      {open && !disabled ? <DateTimePicker
        value={date}
        mode="date"
        display={Platform.OS === "ios" ? "inline" : "default"}
        onChange={(event, selected) => {
          if (Platform.OS !== "ios" || event.type === "dismissed") setOpen(false);
          if (event.type !== "set" || !selected) return;
          onChange(`${selected.getFullYear()}-${String(selected.getMonth() + 1).padStart(2, "0")}-${String(selected.getDate()).padStart(2, "0")}`);
        }}
      /> : null}
      {open && Platform.OS === "ios" ? <Button variant="ghost" size="sm" label="Done" onPress={() => setOpen(false)} /> : null}
    </View>
  );
}

function NumericInput({ field, value, onChange, theme, disabled }: Pick<ControlProps, "field" | "onChange" | "theme" | "disabled"> & { value?: FormAnswer }) {
  const [text, setText] = useState(typeof value === "number" ? String(value) : "");
  // A parent can explicitly clear a rating rendered as a number entry.
  useEffect(() => { if (value === undefined) setText((current) => answerNumber(current) === undefined ? current : ""); }, [value]);
  return (
    <AnswerInput fieldId={field.id} label={field.type === "amount" ? `${field.label} (${field.currency ?? "USD"})` : field.label} value={text}
      onChange={(next) => { setText(next); onChange(answerNumber(next)); }} theme={theme} disabled={disabled} keyboardType="numbers-and-punctuation" />
  );
}

function AnswerInput({ fieldId, label, value, onChange, theme, disabled, multiline, keyboardType }: {
  fieldId: string; label: string; value: string; onChange: (text: string) => void; theme: WorkspaceColors;
  disabled?: boolean; multiline?: boolean; keyboardType?: React.ComponentProps<typeof TextInput>["keyboardType"];
}) {
  return <TextInput
    testID={`forms-input-${fieldId}`}
    accessibilityLabel={label}
    placeholder={label}
    placeholderTextColor={theme.muted}
    style={[styles.input, multiline && styles.multiline, { borderColor: theme.border, backgroundColor: theme.control, color: theme.ink }]}
    editable={!disabled}
    value={value}
    onChangeText={onChange}
    multiline={multiline}
    keyboardType={keyboardType}
    autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
    maxLength={multiline ? 8000 : 1000}
  />;
}

function Choice({ label, selected, onPress, theme, disabled, fieldId, imageUrl, role = "radio" }: {
  label: string; selected: boolean; onPress: () => void; theme: WorkspaceColors; disabled?: boolean;
  fieldId: string; imageUrl?: string; role?: "radio" | "checkbox";
}) {
  return <Pressable
    testID={`forms-choice-${fieldId}-${label}`}
    accessibilityRole={role}
    accessibilityState={{ checked: selected, disabled }}
    accessibilityLabel={label}
    disabled={disabled}
    onPress={onPress}
    style={[styles.choice, { backgroundColor: selected ? theme.soft : theme.control, borderColor: selected ? theme.accent : theme.border }]}
  >
    {imageUrl && /^https:\/\//i.test(imageUrl.trim()) ? <Image source={{ uri: imageUrl.trim() }} style={styles.optionImage} accessible={false} /> : null}
    <AppText variant="supporting" color={selected ? theme.plum : theme.secondary}>{label}</AppText>
  </Pressable>;
}

function ReviewValue({ teamId, field, value, theme }: { teamId: string; field: FormField; value?: FormAnswer; theme: WorkspaceColors }) {
  if (value && typeof value === "object" && "assetId" in value) {
    return <FormAttachmentView teamId={teamId} assetId={value.assetId} name={value.name} />;
  }
  if (Array.isArray(value)) {
    return <Svg width="100%" height={125} viewBox="0 0 300 125" accessibilityLabel="Submitted signature">
      {value.map((stroke, index) => stroke.length === 1 ? (
        <Circle key={index} cx={stroke[0]!.x * 300} cy={stroke[0]!.y * 125} r={1} fill={theme.ink} />
      ) : (
        <Polyline key={index} points={stroke.map(({ x, y }) => `${x * 300},${y * 125}`).join(" ")} fill="none" stroke={theme.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>;
  }
  if (field.type === "amount" && typeof value === "number") {
    return <AppText variant="body" color={theme.secondary}>{`${value.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${field.currency ?? "USD"}`}</AppText>;
  }
  if (field.type === "completion") {
    return <AppText variant="body" color={theme.secondary}>{value === true ? "Completed" : "Not completed"}</AppText>;
  }
  if (field.type === "checkbox" && typeof value === "boolean") {
    return <AppText variant="body" color={theme.secondary}>{value ? "Checked" : "Unchecked"}</AppText>;
  }
  return <AppText variant="body" color={theme.secondary}>{formatFormAnswer(value)}</AppText>;
}

const styles = StyleSheet.create({
  sections: { gap: 14 },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 16 },
  field: { gap: 7 },
  question: { flexDirection: "row", alignItems: "center" },
  questionLabel: { flex: 1 },
  clearAnswer: { width: 44, height: 36, alignItems: "center", justifyContent: "center", marginRight: -8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 10, borderWidth: 1, minHeight: 44, alignItems: "center", justifyContent: "center", gap: 6 },
  optionImage: { width: 80, height: 60, borderRadius: 6 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, minHeight: 44, fontSize: 16 },
  multiline: { minHeight: 90, textAlignVertical: "top" },
  progressCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 10 },
  progressLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  progressText: { flex: 1, minWidth: 0 },
  progressTrack: { height: 8, borderRadius: 4, overflow: "hidden" },
  progressFill: { height: 8, borderRadius: 4 },
  completionRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  completionMark: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  reference: { width: 96, gap: 4 },
  referenceImage: { width: 96, height: 72, borderRadius: 8 },
});
