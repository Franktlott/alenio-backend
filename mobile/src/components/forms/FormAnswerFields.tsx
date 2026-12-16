import { useEffect, useMemo, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, TextInput, useColorScheme, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import Slider from "@react-native-community/slider";
import { CalendarDays, Check, ChevronDown, ChevronUp, CircleX } from "lucide-react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { AppText, Button } from "@/components/ui";
import { workspaceColorsFor, type WorkspaceColors } from "@/components/workspace/workspace-colors";
import { overviewChrome, overviewType, WS } from "@/components/workspace/workspace-ui";
import {
  answerNumber, calculateFormValues, completionProgress, evidenceApplies, evidenceKey, formatFormAnswer, noteKey, ratingChoices, showsProgress,
} from "@/lib/form-answers";
import { type FormAnswer, type FormAnswers, type FormDefinition, type FormField } from "@/lib/forms";
import { FormAttachmentView, FormCaptureField } from "./FormCaptureField";
import { FieldLabel, FieldTrigger, fieldPresentation } from "./FormFieldPresentation";

type Props = {
  definition: FormDefinition;
  answers: FormAnswers;
  onChange?: (id: string, value: FormAnswer | undefined) => void;
  onCaptureBusy?: (id: string, busy: boolean) => void;
  teamId: string;
  preview?: boolean;
  disabled?: boolean;
  /** Omit the form description and progress when the caller supplies its own intro. */
  hideIntro?: boolean;
  /** Y offset of each section within the fields list (for overview jump links). */
  onSectionLayout?: (sectionId: string, y: number) => void;
};

export function FormAnswerFields({ definition, answers, onChange, onCaptureBusy, teamId, preview, disabled, hideIntro, onSectionLayout }: Props) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const editable = Boolean(onChange);
  const values = useMemo(() => editable ? calculateFormValues(definition, answers) : answers, [definition, answers, editable]);
  const sections = preview ? definition.sections.filter((section) => section.title.trim() || section.fields.length) : definition.sections;
  // Progress is a setting of the form, shown only while filling or previewing, never in a response review.
  const progress = useMemo(() => !hideIntro && editable && showsProgress(definition) ? completionProgress(definition, answers) : undefined, [definition, answers, editable, hideIntro]);
  return (
    <View style={styles.sections}>
      {!hideIntro && definition.description ? <AppText variant="body" color={theme.secondary} style={styles.copy}>{definition.description}</AppText> : null}
      {progress ? <ProgressCard progress={progress} theme={theme} /> : null}
      {preview && !definition.sections.some((section) => section.fields.length > 0) ? (
        <AppText variant="body" color={theme.secondary} style={styles.copy}>Add a field in the editor to try it here.</AppText>
      ) : null}
      {sections.map((section, index) => (
        <View key={section.id} style={styles.group} collapsable={false}
          onLayout={onSectionLayout ? (event) => onSectionLayout(section.id, event.nativeEvent.layout.y) : undefined}>
          {section.title || index > 0 ? (
            <View style={[styles.sectionHeading, { borderBottomColor: theme.divider }]}>
              {section.title ? <AppText accessibilityRole="header" variant="body" color={theme.ink} style={styles.sectionTitle}>{section.title}</AppText> : null}
            </View>
          ) : null}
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
                    <View style={fieldPresentation.grow}>
                      <FieldLabel label={field.label || "Untitled question"} theme={theme}
                        required={field.required && field.type !== "formula" && field.type !== "description"} />
                    </View>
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
                {field.helpText ? <AppText variant="supporting" color={theme.secondary} style={styles.help}>{field.helpText}</AppText> : null}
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
                  <View style={styles.field}>
                    <FieldLabel label="Note" required theme={theme} />
                    <AnswerInput
                      fieldId={noteKey(field.id)}
                      label={`Required note for ${field.label || "Untitled question"}`}
                      placeholder="Explain your answer"
                      value={String(answers[noteKey(field.id)] ?? "")}
                      onChange={(value) => onChange(noteKey(field.id), value || undefined)}
                      theme={theme}
                      disabled={disabled}
                      multiline
                    />
                  </View>
                ) : (
                  <AppText variant="body" color={theme.secondary} style={styles.value}>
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
        <AppText variant="body" color={theme.ink} style={[styles.progressText, styles.value]}>{label}</AppText>
        <AppText variant="body" color={theme.accent} style={styles.value} testID="forms-progress-percent">{`${progress.percent}%`}</AppText>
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
          style={[fieldPresentation.frame, fieldPresentation.row, { borderColor: theme.border, backgroundColor: done ? theme.soft : theme.control }, disabled && fieldPresentation.disabled]}
        >
          {mark}
          <View style={fieldPresentation.grow}><FieldLabel label={label} required={field.required} theme={theme} /></View>
        </Pressable>
      ) : (
        <View style={[fieldPresentation.frame, fieldPresentation.row, { borderColor: theme.border, backgroundColor: theme.neutral }]} testID={`forms-completion-${field.id}`}>
          {mark}
          <View style={fieldPresentation.grow}>
            <FieldLabel label={label} required={field.required} theme={theme} />
            <AppText variant="supporting" color={theme.secondary} style={styles.help}>{done ? "Completed" : "Not completed"}</AppText>
          </View>
        </View>
      )}
      {field.helpText ? <AppText variant="supporting" color={theme.secondary} style={styles.help}>{field.helpText}</AppText> : null}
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
          <FieldLabel label={field.requireEvidence ? evidenceLabel : `${evidenceLabel} (optional)`}
            required={field.requireEvidence} theme={theme} />
          {field.evidence === "photo" ? (
            <FormCaptureField teamId={teamId} fieldId={key} type="image" value={evidenceValue}
              onChange={(next) => onChange(key, next === "" ? undefined : next)}
              onBusyChange={onCaptureBusy ? (busy) => onCaptureBusy(key, busy) : undefined} preview={preview} disabled={disabled} />
          ) : (
            <AnswerInput fieldId={key} label={`Note for ${label}`} placeholder="Add a note" value={typeof evidenceValue === "string" ? evidenceValue : ""}
              onChange={(value) => onChange(key, value || undefined)} theme={theme} disabled={disabled} multiline />
          )}
        </View>
      ) : null}
      {!onChange && evidenceValue !== undefined ? (
        evidenceValue && typeof evidenceValue === "object" && "assetId" in evidenceValue
          ? <FormAttachmentView teamId={teamId} assetId={evidenceValue.assetId} name={evidenceValue.name} />
          : <AppText variant="body" color={theme.secondary} style={styles.value}>{`${evidenceLabel}: ${formatFormAnswer(evidenceValue)}`}</AppText>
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
      return <AppText variant="body" color={theme.plum} style={styles.value}>{typeof value === "number" ? String(value) : "—"}</AppText>;
    case "scanner": case "location": case "signature": case "file": case "image": case "video": case "audio":
      return <FormCaptureField teamId={teamId} fieldId={field.id} type={field.type} value={value}
        onChange={(next) => onChange(next === "" ? undefined : next)} onBusyChange={onBusyChange} preview={preview} disabled={disabled} />;
    case "checkbox":
      return <Choice fieldId={field.id} label={value === true ? "Checked" : "Mark complete"} selected={value === true} onPress={() => onChange(value !== true)} theme={theme} disabled={disabled} role="checkbox" />;
    case "yes_no":
      return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choices}>{[true, false].map((option) => (
        <Choice key={String(option)} fieldId={field.id} label={option ? "Yes" : "No"} selected={value === option} onPress={() => onChange(option)} theme={theme} disabled={disabled} layout="equal" />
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
        <AppText variant="supporting" color={theme.secondary} style={styles.help}>{`Enter a rating from ${min} to ${max}${step > 1 ? ` in steps of ${step}` : ""}.`}</AppText>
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
        <View style={[fieldPresentation.frame, styles.slider, { borderColor: theme.border, backgroundColor: theme.control }]}>
          <AppText variant="supporting" color={theme.secondary} style={styles.help}>{value == null ? "Not set" : String(value)}</AppText>
          <Slider testID={`forms-slider-${field.id}`} accessibilityLabel={label} value={number} minimumValue={min} maximumValue={max} step={Math.max(0, field.step ?? 1)} disabled={disabled || max <= min} minimumTrackTintColor={theme.accent} maximumTrackTintColor={theme.border} thumbTintColor={theme.accent} onSlidingComplete={onChange} />
          {value == null ? <Button testID={`forms-slider-set-${field.id}`} variant="ghost" size="sm" label={`Set to ${min}`} onPress={() => onChange(min)} disabled={disabled} /> : null}
        </View>
      );
    }
    case "number": case "amount":
      return <NumericInput field={field} value={value} onChange={onChange} theme={theme} disabled={disabled} />;
    case "date":
      return <DateAnswer field={field} value={value} onChange={onChange} theme={theme} disabled={disabled} />;
    default:
      return (
        <AnswerInput fieldId={field.id} label={label} placeholder={field.type === "email" ? "Enter email address" : field.type === "phone" ? "Enter phone number" : "Enter your answer"} value={typeof value === "string" ? value : ""} onChange={(text) => onChange(text || undefined)} theme={theme} disabled={disabled} multiline={field.type === "long_text"} keyboardType={field.type === "email" ? "email-address" : field.type === "phone" ? "phone-pad" : "default"} />
      );
  }
}

function Dropdown({ field, value, onChange, theme, disabled }: Pick<ControlProps, "field" | "onChange" | "theme" | "disabled"> & { value?: FormAnswer }) {
  const [open, setOpen] = useState(false);
  const selected = typeof value === "string" ? value : undefined;
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={styles.field}>
      <FieldTrigger label={field.label || "Choose an answer"} text={selected ?? "Choose an answer"} filled={selected !== undefined}
        expanded={open} trailing={<Chevron size={18} color={theme.secondary} />} theme={theme}
        disabled={disabled} testID={`forms-dropdown-${field.id}`} onPress={() => setOpen(!open)} />
      {open ? <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel={field.label || "Answer options"}>{field.options?.map((option, index) => (
        <Choice key={index} fieldId={field.id} label={option} selected={value === option} onPress={() => { onChange(option); setOpen(false); }} theme={theme} disabled={disabled} layout="row" />
      ))}</View> : null}
    </View>
  );
}

function DateAnswer({ field, value, onChange, theme, disabled }: Pick<ControlProps, "field" | "onChange" | "theme" | "disabled"> & { value?: FormAnswer }) {
  const [open, setOpen] = useState(false);
  const text = typeof value === "string" ? value : "";
  const candidate = /^\d{4}-\d\d-\d\d$/.test(text) ? new Date(`${text}T12:00:00`) : new Date();
  const date = Number.isNaN(candidate.getTime()) ? new Date() : candidate;
  const icon = <CalendarDays size={19} color={theme.accent} />;
  if (Platform.OS === "web") {
    return <AnswerInput fieldId={field.id} label={`${field.label || "Date"} (YYYY-MM-DD)`} placeholder="YYYY-MM-DD"
      leading={icon} value={text} onChange={(next) => onChange(next || undefined)} theme={theme} disabled={disabled} />;
  }
  return (
    <View style={styles.field}>
      <FieldTrigger label={field.label || "Choose date"} text={text || "Choose date"} filled={Boolean(text)} expanded={open}
        leading={icon} theme={theme} onPress={() => setOpen(!open)} disabled={disabled} testID={`forms-date-${field.id}`} />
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
      {open && Platform.OS === "ios" ? <Button testID={`forms-date-done-${field.id}`} variant="ghost" size="sm" label="Done" onPress={() => setOpen(false)} /> : null}
    </View>
  );
}

function NumericInput({ field, value, onChange, theme, disabled }: Pick<ControlProps, "field" | "onChange" | "theme" | "disabled"> & { value?: FormAnswer }) {
  const [text, setText] = useState(typeof value === "number" ? String(value) : "");
  // A parent can explicitly clear a rating rendered as a number entry.
  useEffect(() => { if (value === undefined) setText((current) => answerNumber(current) === undefined ? current : ""); }, [value]);
  return (
    <AnswerInput fieldId={field.id} label={field.type === "amount" ? `${field.label} (${field.currency ?? "USD"})` : field.label || "Enter a number"}
      placeholder={field.type === "amount" ? `Enter amount (${field.currency ?? "USD"})` : "Enter a number"} value={text}
      onChange={(next) => { setText(next); onChange(answerNumber(next)); }} theme={theme} disabled={disabled} keyboardType="numbers-and-punctuation" />
  );
}

function AnswerInput({ fieldId, label, placeholder, value, onChange, theme, disabled, multiline, keyboardType, leading }: {
  fieldId: string; label: string; value: string; onChange: (text: string) => void; theme: WorkspaceColors;
  placeholder?: string; disabled?: boolean; multiline?: boolean; keyboardType?: React.ComponentProps<typeof TextInput>["keyboardType"];
  leading?: React.ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  const frame = [fieldPresentation.frame, { borderColor: focused && !disabled ? theme.accent : theme.border, backgroundColor: theme.control },
    disabled && fieldPresentation.disabled];
  const input = <TextInput
    testID={`forms-input-${fieldId}`}
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    placeholder={placeholder ?? label}
    placeholderTextColor={theme.muted}
    style={[leading ? [fieldPresentation.grow, styles.iconInput] : frame, styles.input, multiline && styles.multiline, { color: theme.ink }]}
    editable={!disabled}
    value={value}
    onChangeText={onChange}
    onFocus={() => setFocused(true)}
    onBlur={() => setFocused(false)}
    multiline={multiline}
    keyboardType={keyboardType}
    autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
    maxLength={multiline ? 8000 : 1000}
  />;
  return leading ? <View style={[frame, fieldPresentation.row, styles.iconInputFrame]}>{leading}{input}</View> : input;
}

function Choice({ label, selected, onPress, theme, disabled, fieldId, imageUrl, role = "radio", layout = "chip" }: {
  label: string; selected: boolean; onPress: () => void; theme: WorkspaceColors; disabled?: boolean;
  fieldId: string; imageUrl?: string; role?: "radio" | "checkbox";
  layout?: "chip" | "row" | "equal";
}) {
  const withMark = layout !== "chip" || role === "checkbox";
  return <Pressable
    testID={`forms-choice-${fieldId}-${label}`}
    accessibilityRole={role}
    accessibilityState={{ checked: selected, disabled }}
    accessibilityLabel={label}
    disabled={disabled}
    onPress={onPress}
    style={[styles.choice, withMark && styles.markedChoice, layout === "equal" && styles.equalChoice, layout === "row" && styles.optionRow,
      { backgroundColor: selected ? theme.soft : theme.control, borderColor: selected ? theme.track : theme.border },
      disabled && fieldPresentation.disabled]}
  >
    {withMark ? (
      <View style={[styles.choiceMark, role === "checkbox" && styles.squareMark, { borderColor: selected ? theme.accent : theme.muted }]}>
        {selected ? role === "checkbox" ? <Check size={13} color={theme.accent} /> : <View style={[styles.choiceDot, { backgroundColor: theme.accent }]} /> : null}
      </View>
    ) : null}
    {imageUrl && /^https:\/\//i.test(imageUrl.trim()) ? <Image source={{ uri: imageUrl.trim() }} style={styles.optionImage} accessible={false} /> : null}
    <AppText variant="supporting" color={selected ? theme.plum : theme.ink} style={[styles.value, withMark ? fieldPresentation.grow : undefined]}>{label}</AppText>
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
    return <AppText variant="body" color={theme.secondary} style={styles.value}>{`${value.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${field.currency ?? "USD"}`}</AppText>;
  }
  if (field.type === "completion") {
    return <AppText variant="body" color={theme.secondary} style={styles.value}>{value === true ? "Completed" : "Not completed"}</AppText>;
  }
  if (field.type === "checkbox" && typeof value === "boolean") {
    return <AppText variant="body" color={theme.secondary} style={styles.value}>{value ? "Checked" : "Unchecked"}</AppText>;
  }
  return <AppText variant="body" color={theme.secondary} style={styles.value}>{formatFormAnswer(value)}</AppText>;
}

const styles = StyleSheet.create({
  sections: { gap: 14 },
  group: { gap: 10 },
  sectionHeading: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 6 },
  sectionTitle: { ...overviewType.heading, fontSize: WS.title, lineHeight: 17, fontWeight: "700" },
  copy: { fontSize: WS.body, lineHeight: 15, fontWeight: "400" },
  help: { fontSize: WS.meta, lineHeight: 13, fontWeight: "400" },
  value: { fontSize: WS.body, lineHeight: 15, fontWeight: "500" },
  field: { gap: 4 },
  question: { flexDirection: "row", alignItems: "center", gap: 4 },
  clearAnswer: { width: overviewChrome.touchMin, height: overviewChrome.touchMin, alignItems: "center", justifyContent: "center", marginVertical: -6 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, minHeight: overviewChrome.touchMin, alignItems: "center", justifyContent: "center", gap: 5 },
  markedChoice: { flexDirection: "row", gap: 8, justifyContent: "flex-start" },
  equalChoice: { flex: 1, minWidth: 72 },
  optionRow: { width: "100%" },
  choiceMark: { width: 16, height: 16, borderWidth: 1, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  squareMark: { borderRadius: 4 },
  choiceDot: { width: 7, height: 7, borderRadius: 4 },
  optionImage: { width: 72, height: 54, borderRadius: 6 },
  input: { paddingVertical: 8, fontSize: WS.title, lineHeight: 17 },
  iconInput: { minHeight: overviewChrome.touchMin, paddingHorizontal: 0 },
  iconInputFrame: { paddingVertical: 0 },
  multiline: { minHeight: 88, textAlignVertical: "top" },
  slider: { paddingVertical: 6 },
  progressCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 10, gap: 8 },
  progressLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  progressText: { flex: 1, minWidth: 0 },
  progressTrack: { height: 6, borderRadius: 3, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3 },
  completionMark: { width: 22, height: 22, borderRadius: 7, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  reference: { width: 88, gap: 3 },
  referenceImage: { width: 88, height: 66, borderRadius: 8 },
});
