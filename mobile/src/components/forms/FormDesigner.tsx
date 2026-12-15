import {
  ArrowDown, ArrowUp, Calculator, ChevronRight, CircleCheck, Copy,
  Hash, Layers, ListChecks, ListPlus, Paperclip, Plus, Trash2, Type, X,
} from "lucide-react-native";
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from "react";
import {
  Keyboard, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, useColorScheme, useWindowDimensions, View,
  type TextInputProps,
} from "react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { AppText as BaseText, Button, Card as BaseCard } from "@/components/ui";
import { workspaceColors, type WorkspaceColors } from "@/components/workspace/workspace-colors";
import {
  FORM_FIELD_LABELS, formId,
  type FormDefinition, type FormField, type FormFieldType, type FormSection,
} from "@/lib/forms";
import { normalizeDefinition } from "@/lib/form-answers";
import { premiumType, radii, space } from "@/theme";
import {
  countFormFields, duplicateField, duplicateSection, MAX_FORM_FIELDS, MAX_FORM_SECTIONS,
  moveItem, removeFormulaSources,
} from "./form-designer-operations";

const FIELD_GROUPS = [
  { label: "Responsibilities", icon: ListChecks, types: ["completion"] },
  { label: "Text & contact", icon: Type, types: ["description", "short_text", "long_text", "email", "phone"] },
  { label: "Choices", icon: CircleCheck, types: ["dropdown", "yes_no", "checkbox", "image_selection"] },
  { label: "Numbers & dates", icon: Hash, types: ["number", "amount", "slider", "rating", "date"] },
  { label: "Capture & attachments", icon: Paperclip, types: ["scanner", "signature", "file", "image", "video", "audio"] },
  { label: "Calculated", icon: Calculator, types: ["formula"] },
] as const satisfies readonly {
  label: string;
  icon: typeof Type;
  types: readonly FormFieldType[];
}[];

/** One-line explanations shown in the field picker for fields that are easy to confuse. */
const FIELD_HINTS: Partial<Record<FormFieldType, string>> = {
  completion: "Confirm that a responsibility has been completed.",
  checkbox: "A single tick box for an answer, not a responsibility.",
};

type Operation = NonNullable<FormField["calculation"]>["operation"];
type DesignerScheme = keyof typeof workspaceColors;
const SchemeContext = createContext<DesignerScheme>("light");

function useDesignerTheme() {
  const scheme = useContext(SchemeContext);
  return { theme: workspaceColors[scheme], styles: themedStyles[scheme] };
}

function AppText({ variant = "body", color, ...props }: ComponentProps<typeof BaseText>) {
  const { theme } = useDesignerTheme();
  const ink = variant === "supporting" ? theme.secondary
    : variant === "sectionLabel" || variant === "meta" ? theme.muted
    : theme.ink;
  const { fontSize, lineHeight } = premiumType[variant];
  return <BaseText {...props} variant={variant} color={color ?? ink}
    style={[{ fontSize: fontSize * DESIGNER_TEXT_SCALE, lineHeight: lineHeight * DESIGNER_TEXT_SCALE }, props.style]} />;
}

/** The builder packs a lot on screen, so its type runs a step smaller than the rest of the app. */
const DESIGNER_TEXT_SCALE = 0.86;

function Card({ style, ...props }: ComponentProps<typeof BaseCard>) {
  const { styles } = useDesignerTheme();
  return <BaseCard {...props} style={[styles.card, style]} />;
}

function fieldGroup(type: FormFieldType) {
  return FIELD_GROUPS.find((group) =>
    (group.types as readonly FormFieldType[]).includes(type),
  );
}

function fieldTypeLabel(type: FormFieldType) {
  return type === "checkbox" ? "Checkbox" : FORM_FIELD_LABELS[type];
}

function acceptsSource(operation: Operation, type: FormFieldType) {
  if (operation === "count_checked") return type === "checkbox" || type === "yes_no" || type === "completion";
  return type === "number" || type === "amount" || type === "slider" || type === "rating" || type === "formula";
}

function referencesField(candidateId: string, fieldId: string, fields: Map<string, FormField>) {
  const pending = [candidateId];
  const seen = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === fieldId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const candidate = fields.get(id);
    if (candidate?.type === "formula" && candidate.calculation?.operation === "sum") {
      pending.push(...candidate.calculation.fieldIds);
    }
  }
  return false;
}

function EditorInput({
  label, disabled, issue, ...props
}: Omit<TextInputProps, "style" | "editable"> & {
  label: string;
  disabled?: boolean;
  issue?: string;
}) {
  const { theme, styles } = useDesignerTheme();
  return (
    <View style={styles.control}>
      <AppText variant="rowTitle">{label}</AppText>
      <TextInput
        {...props}
        accessibilityLabel={props.accessibilityLabel ?? label}
        accessibilityHint={issue ?? props.accessibilityHint}
        editable={!disabled}
        placeholderTextColor={theme.secondary}
        selectionColor={theme.accent}
        style={[
          styles.input,
          props.multiline && styles.multiline,
          !!issue && styles.invalidInput,
          disabled && styles.disabled,
        ]}
      />
      {issue ? (
        <AppText
          variant="supporting"
          color={theme.overdue}
          accessibilityLiveRegion="polite"
          testID={`${props.testID}-error`}
        >
          {issue}
        </AppText>
      ) : null}
    </View>
  );
}

function NumericInput({
  label, value, onValue, testID, disabled, placeholder = "Not set",
}: {
  label: string;
  value?: number;
  onValue: (value: number | undefined) => void;
  testID: string;
  disabled: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? (value == null ? "" : String(value));
  return (
    <EditorInput
      label={label}
      testID={testID}
      disabled={disabled}
      placeholder={placeholder}
      keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "numeric"}
      autoCorrect={false}
      value={text}
      onChangeText={(next) => {
        // Retain an in-progress sign or decimal without serializing an invalid number.
        if (!/^-?\d*(?:[.,]\d*)?$/.test(next)) return;
        setDraft(next);
        const number = Number(next.replace(",", "."));
        onValue(/\d/.test(next) && Number.isFinite(number) ? number : undefined);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

function IconAction({
  icon: Icon, label, testID, onPress, disabled, destructive,
}: {
  icon: typeof Plus;
  label: string;
  testID: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const { theme, styles } = useDesignerTheme();
  return (
    <Button
      variant="ghost"
      iconOnly
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={styles.iconAction}
      icon={<Icon size={18} color={destructive ? theme.overdue : theme.secondary} />}
    />
  );
}

function AddAction({
  icon: Icon, label, testID, onPress, disabled,
}: {
  icon: typeof Plus;
  label: string;
  testID: string;
  onPress: () => void;
  disabled: boolean;
}) {
  const { theme, styles } = useDesignerTheme();
  return (
    <Button
      variant="ghost"
      fullWidth
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={styles.addAction}
      icon={<Icon size={18} color={theme.plum} />}
    >
      <AppText variant="rowTitle" color={theme.plum}>{label}</AppText>
    </Button>
  );
}

function Toggle({
  label, hint, testID, value, onValueChange, disabled,
}: {
  label: string;
  hint?: string;
  testID: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled: boolean;
}) {
  const { theme, styles } = useDesignerTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={styles.flex}>
        <AppText variant="rowTitle">{label}</AppText>
        {hint ? <AppText variant="supporting">{hint}</AppText> : null}
      </View>
      <View style={styles.switchTarget}>
        <Switch
          accessibilityLabel={label}
          accessibilityHint={hint}
          testID={testID}
          value={value}
          onValueChange={onValueChange}
          disabled={disabled}
          hitSlop={8}
          trackColor={{ false: theme.track, true: theme.accent }}
        />
      </View>
    </View>
  );
}

function Choice({
  label, detail, selected, onPress, testID, disabled, multiple = false,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
  disabled: boolean;
  multiple?: boolean;
}) {
  const { theme, styles } = useDesignerTheme();
  return (
    <Pressable
      accessibilityRole={multiple ? "checkbox" : "radio"}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityState={{ checked: selected, disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.choice,
        selected && styles.choiceSelected,
        disabled && styles.disabled,
      ]}
      android_ripple={{ color: theme.track }}
    >
      <View style={styles.flex}>
        <AppText variant="rowTitle">{label}</AppText>
        {detail ? <AppText variant="supporting">{detail}</AppText> : null}
      </View>
      <View style={[
        styles.choiceMark, multiple && styles.squareMark, selected && styles.choiceMarkSelected,
      ]}>
        {selected ? <View style={styles.markDot} /> : null}
      </View>
    </Pressable>
  );
}

function FormulaSettings({
  field, sections, onPatch, disabled, id,
}: {
  field: FormField;
  sections: FormSection[];
  onPatch: (patch: Partial<FormField>) => void;
  disabled: boolean;
  id: string;
}) {
  const { styles } = useDesignerTheme();
  const calculation = field.calculation ?? { operation: "sum", fieldIds: [] };
  const fieldsById = new Map(sections.flatMap((section) => section.fields.map((item) => [item.id, item] as const)));
  const canSelect = (operation: Operation, candidate: FormField) =>
    candidate.id !== field.id && acceptsSource(operation, candidate.type)
    && (candidate.type !== "formula" || !referencesField(candidate.id, field.id, fieldsById));
  const sources = sections.flatMap((section, index) =>
    section.fields
      .filter((candidate) => canSelect(calculation.operation, candidate) || calculation.fieldIds.includes(candidate.id))
      .map((candidate) => ({
        field: candidate,
        sectionTitle: section.title.trim() || `Section ${index + 1}`,
      })),
  );

  function setOperation(operation: Operation) {
    if (operation === calculation.operation && field.calculation) return;
    onPatch({
      calculation: {
        operation,
        fieldIds: calculation.fieldIds.filter((id) => {
          const source = fieldsById.get(id);
          return source !== undefined && canSelect(operation, source);
        }),
      },
    });
  }

  return (
    <View style={styles.settings} testID={`${id}-formula`}>
      <AppText variant="rowTitle">Calculation</AppText>
      <View accessibilityRole="radiogroup" style={styles.segmentRow}>
        <Choice
          label="Sum"
          testID={`${id}-formula-sum`}
          selected={calculation.operation === "sum"}
          onPress={() => setOperation("sum")}
          disabled={disabled}
        />
        <Choice
          label="Count checked"
          testID={`${id}-formula-count-checked`}
          selected={calculation.operation === "count_checked"}
          onPress={() => setOperation("count_checked")}
          disabled={disabled}
        />
      </View>
      <AppText variant="rowTitle">Fields to include</AppText>
      {sources.length ? sources.map(({ field: source, sectionTitle }) => {
        const typeLabel = fieldTypeLabel(source.type);
        const checked = calculation.fieldIds.includes(source.id);
        return (
          <Choice
            key={source.id}
            label={source.label.trim() || `Untitled ${typeLabel.toLowerCase()}`}
            detail={`${sectionTitle} · ${typeLabel}`}
            testID={`${id}-formula-source-${source.id}`}
            selected={checked}
            multiple
            disabled={disabled}
            onPress={() => onPatch({
              calculation: {
                ...calculation,
                fieldIds: checked
                  ? calculation.fieldIds.filter((sourceId) => sourceId !== source.id)
                  : [...calculation.fieldIds, source.id],
              },
            })}
          />
        );
      }) : (
        <AppText variant="supporting">
          {calculation.operation === "sum"
            ? "Add a numeric field to use it in this calculation."
            : "Add a checkbox or Yes / No field to count checked or Yes answers."}
        </AppText>
      )}
    </View>
  );
}

function ImageListSettings({
  id, title, description, addLabel, max, images, onChange, disabled,
}: {
  id: string;
  title: string;
  description: string;
  addLabel: string;
  max: number;
  images: { label: string; url: string }[];
  onChange: (images: { label: string; url: string }[]) => void;
  disabled: boolean;
}) {
  const { styles } = useDesignerTheme();
  return (
    <View style={styles.settings}>
      <AppText variant="rowTitle">{title}</AppText>
      <AppText variant="supporting">{description}</AppText>
      {images.map((image, index) => {
        function updateImage(patch: Partial<(typeof images)[number]>) {
          onChange(images.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
        }
        const issue = image.url.trim() && !/^https:\/\/[^/@\s?#]+(?:[/?#]\S*)?$/i.test(image.url.trim())
          ? "Enter an HTTPS image URL."
          : undefined;
        return (
          <View key={index} style={styles.imageChoice} testID={`${id}-image-${index}`}>
            <View style={styles.cardHeading}>
              <AppText variant="rowTitle" style={styles.flex}>Image {index + 1}</AppText>
              <IconAction
                icon={Trash2}
                label={`Remove image ${index + 1}`}
                testID={`${id}-image-${index}-remove`}
                disabled={disabled}
                destructive
                onPress={() => onChange(images.filter((_, itemIndex) => itemIndex !== index))}
              />
            </View>
            <EditorInput
              label="Image label"
              accessibilityLabel={`Image ${index + 1} label`}
              testID={`${id}-image-${index}-label`}
              value={image.label}
              placeholder="Enter a label"
              maxLength={300}
              disabled={disabled}
              onChangeText={(label) => updateImage({ label })}
            />
            <EditorInput
              label="HTTPS image URL"
              accessibilityLabel={`Image ${index + 1} HTTPS URL`}
              testID={`${id}-image-${index}-url`}
              value={image.url}
              placeholder="https://…"
              maxLength={2048}
              autoCapitalize="none"
              autoCorrect={false}
              inputMode="url"
              disabled={disabled}
              issue={issue}
              onChangeText={(url) => updateImage({ url: url.trim() })}
            />
          </View>
        );
      })}
      <AddAction
        icon={Plus}
        label={addLabel}
        testID={`${id}-add-image`}
        disabled={disabled || images.length >= max}
        onPress={() => onChange([...images, { label: "", url: "" }])}
      />
    </View>
  );
}

function CompletionSettings({
  field, onPatch, disabled, id,
}: {
  field: FormField;
  onPatch: (patch: Partial<FormField>) => void;
  disabled: boolean;
  id: string;
}) {
  const { styles } = useDesignerTheme();
  const evidence = field.evidence ?? "none";
  const when = field.evidenceWhen ?? "checked";
  return (
    <View style={styles.editorStack}>
      <View style={styles.settings} testID={`${id}-evidence`}>
        <AppText variant="rowTitle">Evidence</AppText>
        <AppText variant="supporting">Ask for a note or a photo along with this item.</AppText>
        <View accessibilityRole="radiogroup" style={styles.segmentRow}>
          {(["none", "note", "photo"] as const).map((option) => (
            <Choice
              key={option}
              label={option === "none" ? "None" : option === "note" ? "Note" : "Photo"}
              testID={`${id}-evidence-${option}`}
              selected={evidence === option}
              disabled={disabled}
              onPress={() => onPatch(option === "none"
                ? { evidence: undefined, evidenceWhen: undefined, requireEvidence: undefined }
                : { evidence: option })}
            />
          ))}
        </View>
        {evidence !== "none" ? (
          <>
            <AppText variant="rowTitle">Ask when the item is</AppText>
            <View accessibilityRole="radiogroup" style={styles.segmentRow}>
              <Choice label="Completed" testID={`${id}-evidence-when-checked`} selected={when === "checked"}
                disabled={disabled} onPress={() => onPatch({ evidenceWhen: undefined })} />
              <Choice label="Not completed" testID={`${id}-evidence-when-unchecked`} selected={when === "unchecked"}
                disabled={disabled} onPress={() => onPatch({ evidenceWhen: "unchecked" })} />
            </View>
            <Toggle
              label="Require it"
              hint={when === "checked" ? "It can't be submitted without it." : "Explain why the item was skipped."}
              testID={`${id}-require-evidence`}
              value={field.requireEvidence ?? false}
              onValueChange={(requireEvidence) => onPatch({ requireEvidence })}
              disabled={disabled}
            />
          </>
        ) : null}
      </View>
      <View style={styles.settings} testID={`${id}-follow-up`}>
        <Toggle
          label="Create a follow-up task if not completed"
          hint="If someone submits without completing this item, a task is added to the Operations Agenda."
          testID={`${id}-follow-up-toggle`}
          value={field.followUpTask ?? false}
          onValueChange={(followUpTask) => onPatch({ followUpTask: followUpTask || undefined })}
          disabled={disabled}
        />
      </View>
      <ImageListSettings
        id={id} title="Reference images" description="Show people what done looks like. Add an image label and an HTTPS link."
        addLabel="Add reference image" max={10} disabled={disabled}
        images={field.images ?? []} onChange={(images) => onPatch({ images: images.length ? images : undefined })}
      />
    </View>
  );
}

function FieldSettings({
  field, sections, onPatch, disabled, id,
}: {
  field: FormField;
  sections: FormSection[];
  onPatch: (patch: Partial<FormField>) => void;
  disabled: boolean;
  id: string;
}) {
  const { styles } = useDesignerTheme();
  let settings: ReactNode = null;
  if (field.type === "dropdown") {
    const options = field.options ?? [];
    settings = (
      <View style={styles.settings}>
        <AppText variant="rowTitle">Answer choices</AppText>
        {!options.length ? <AppText variant="supporting">Add the choices people can select.</AppText> : null}
        {options.map((option, index) => (
          <View style={styles.inlineControl} key={index}>
            <View style={styles.flex}>
              <EditorInput
                label={`Choice ${index + 1}`}
                testID={`${id}-option-${index}`}
                value={option}
                placeholder="Enter choice"
                maxLength={300}
                disabled={disabled}
                onChangeText={(text) => onPatch({
                  options: options.map((item, itemIndex) => itemIndex === index ? text : item),
                })}
              />
            </View>
            <IconAction
              icon={Trash2}
              label={`Remove choice ${index + 1}`}
              testID={`${id}-option-${index}-remove`}
              disabled={disabled}
              destructive
              onPress={() => onPatch({ options: options.filter((_, itemIndex) => itemIndex !== index) })}
            />
          </View>
        ))}
        <AddAction
          icon={Plus}
          label="Add choice"
          testID={`${id}-add-option`}
          disabled={disabled || options.length >= 100}
          onPress={() => onPatch({ options: [...options, ""] })}
        />
      </View>
    );
  } else if (field.type === "image_selection") {
    settings = (
      <ImageListSettings
        id={id} title="Image choices" description="Add predefined images with a label and an HTTPS link."
        addLabel="Add image choice" max={100} disabled={disabled}
        images={field.images ?? []} onChange={(images) => onPatch({ images })}
      />
    );
  } else if (field.type === "completion") {
    settings = <CompletionSettings field={field} onPatch={onPatch} disabled={disabled} id={id} />;
  } else if (field.type === "formula") {
    settings = <FormulaSettings field={field} sections={sections} onPatch={onPatch} disabled={disabled} id={id} />;
  } else if (field.type === "yes_no") {
    settings = (
      <Toggle
        label="Require a note on No"
        hint="A No answer must include an explanation."
        testID={`${id}-require-note-on-no`}
        value={field.requireNoteOnNo ?? false}
        onValueChange={(requireNoteOnNo) => onPatch({ requireNoteOnNo })}
        disabled={disabled}
      />
    );
  } else if (field.type === "number" || field.type === "amount" || field.type === "slider" || field.type === "rating") {
    const rating = field.type === "rating";
    const slider = field.type === "slider";
    settings = (
      <View style={styles.settings}>
        <AppText variant="rowTitle">{rating ? "Rating scale" : "Number settings"}</AppText>
        <View style={styles.rangeRow}>
          <View style={styles.flex}>
            <NumericInput
              label="Minimum" value={field.min} testID={`${id}-min`} disabled={disabled}
              placeholder={rating ? "1" : slider ? "0" : undefined} onValue={(min) => onPatch({ min })}
            />
          </View>
          <View style={styles.flex}>
            <NumericInput
              label="Maximum" value={field.max} testID={`${id}-max`} disabled={disabled}
              placeholder={rating ? "5" : slider ? "100" : undefined} onValue={(max) => onPatch({ max })}
            />
          </View>
        </View>
        <NumericInput
          label="Step" value={field.step} testID={`${id}-step`} disabled={disabled}
          placeholder={slider ? "1" : undefined} onValue={(step) => onPatch({ step })}
        />
        {field.type === "amount" ? (
          <EditorInput
            label="Currency code"
            testID={`${id}-currency`}
            value={field.currency ?? ""}
            placeholder="e.g. USD"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={3}
            disabled={disabled}
            onChangeText={(text) => onPatch({ currency: text.toUpperCase().replace(/[^A-Z]/g, "") || undefined })}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.editorStack} testID={`${id}-settings`}>
      <EditorInput
        label={field.type === "description" ? "Description text" : field.type === "completion" ? "Item title" : "Field label"}
        testID={`${id}-label`}
        value={field.label}
        maxLength={300}
        multiline={field.type === "description"}
        placeholder={field.type === "description" ? "Add information for this section" : field.type === "completion" ? "e.g. Clean beverage counters" : "What should this field ask?"}
        disabled={disabled}
        onChangeText={(label) => onPatch({ label })}
      />
      <EditorInput
        label={field.type === "completion" ? "Instructions" : "Help text"}
        testID={`${id}-help-text`}
        value={field.helpText}
        maxLength={10000}
        placeholder={field.type === "completion" ? "Optional instructions for this item" : "Optional guidance"}
        multiline
        disabled={disabled}
        onChangeText={(helpText) => onPatch({ helpText })}
      />
      {field.type !== "description" && field.type !== "formula" ? (
        <Toggle
          label="Required"
          testID={`${id}-required`}
          value={field.required}
          onValueChange={(required) => onPatch({ required })}
          disabled={disabled}
        />
      ) : null}
      {settings}
    </View>
  );
}

function FieldPicker({
  disabled, onSelect,
}: {
  disabled: boolean;
  onSelect: (type: FormFieldType) => void;
}) {
  const { theme, styles } = useDesignerTheme();
  const { height } = useWindowDimensions();
  return (
    <ScrollView
      style={{ maxHeight: Math.round(height * 0.6) }}
      contentContainerStyle={styles.pickerContent}
      keyboardShouldPersistTaps="handled"
      testID="form-designer-picker-list"
    >
      {FIELD_GROUPS.map(({ label, icon: Icon, types }) => (
        <View key={label} style={styles.pickerGroup}>
          <AppText variant="sectionLabel" accessibilityRole="header">{label}</AppText>
          <View style={styles.pickerCard}>
            {types.map((type, index) => (
              <Pressable
                key={type}
                accessibilityRole="button"
                accessibilityLabel={`Add ${fieldTypeLabel(type)}`}
                accessibilityState={{ disabled }}
                disabled={disabled}
                testID={`form-designer-pick-${type.replace(/_/g, "-")}`}
                onPress={() => onSelect(type)}
                style={[styles.pickerItem, index > 0 && styles.rowDivider, disabled && styles.disabled]}
                android_ripple={{ color: theme.track }}
              >
                <View style={styles.typeIcon}><Icon color={theme.plum} size={16} /></View>
                <View style={styles.flex}>
                  <AppText variant="rowTitle">{fieldTypeLabel(type)}</AppText>
                  {FIELD_HINTS[type] ? <AppText variant="supporting">{FIELD_HINTS[type]}</AppText> : null}
                </View>
                <Plus color={theme.plum} size={18} />
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

function DocumentRow({
  icon: Icon, label, detail, required, testID, disabled, first, last, onOpen, onMove,
}: {
  icon: typeof Plus;
  label: string;
  detail: string;
  required?: boolean;
  testID: string;
  disabled: boolean;
  first: boolean;
  last: boolean;
  onOpen: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const { theme, styles } = useDesignerTheme();
  return (
    <View style={styles.documentRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${detail}${required ? ", required" : ""}`}
        accessibilityHint="Opens settings"
        testID={`${testID}-settings-open`}
        onPress={onOpen}
        style={styles.rowMain}
        android_ripple={{ color: theme.track }}
      >
        <View style={styles.typeIcon}><Icon color={theme.plum} size={16} /></View>
        <View style={styles.flex}>
          <AppText variant="rowTitle" numberOfLines={2}>{label}</AppText>
          <AppText variant="meta">
            {detail}{required ? <AppText variant="meta" color={theme.plum}> · Required</AppText> : null}
          </AppText>
        </View>
        <ChevronRight size={14} color={theme.muted} />
      </Pressable>
      <View style={styles.actions}>
        <IconAction icon={ArrowUp} label={`Move ${label} up`} testID={`${testID}-move-up`}
          disabled={disabled || first} onPress={() => onMove(-1)} />
        <IconAction icon={ArrowDown} label={`Move ${label} down`} testID={`${testID}-move-down`}
          disabled={disabled || last} onPress={() => onMove(1)} />
      </View>
    </View>
  );
}

function SettingsActions({
  id, entity, disabled, canDuplicate, onDuplicate, onDelete,
}: {
  id: string;
  entity: "field" | "section";
  disabled: boolean;
  canDuplicate: boolean;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { theme, styles } = useDesignerTheme();
  return (
    <View style={styles.settingsActions}>
      <Button variant="ghost" disabled={disabled || !canDuplicate}
        testID={`${id}-duplicate`} onPress={onDuplicate} icon={<Copy size={16} color={theme.plum} />}
        style={[styles.textAction, styles.sheetButton]}>
        <AppText variant="rowTitle" color={theme.plum}>{`Duplicate ${entity}`}</AppText>
      </Button>
      <Button variant="ghost" disabled={disabled}
        testID={`${id}-remove`} onPress={onDelete} icon={<Trash2 size={16} color={theme.overdue} />}
        style={styles.textAction}>
        <AppText variant="rowTitle" color={theme.overdue}>{`Delete ${entity}`}</AppText>
      </Button>
    </View>
  );
}

type Props = {
  definition: FormDefinition;
  onChange: (value: FormDefinition) => void;
  disabled?: boolean;
  /** The Schedule tab's content; the tab is hidden when it isn't provided. */
  schedule?: ReactNode;
};

type DesignerSheet =
  | { kind: "picker" | "section"; sectionId: string }
  | { kind: "field"; sectionId: string; fieldId: string };

export function FormDesigner(props: Props) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  return (
    <SchemeContext.Provider value={scheme}>
      <DesignerBody {...props} />
    </SchemeContext.Provider>
  );
}

function DesignerBody({ definition, onChange, disabled = false, schedule }: Props) {
  const { theme, styles } = useDesignerTheme();
  const [sheet, setSheet] = useState<DesignerSheet | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [tab, setTab] = useState<"build" | "schedule" | "settings">("build");
  const sections = definition.sections;
  const completionCount = sections.reduce((n, section) => n + section.fields.filter((field) => field.type === "completion").length, 0);
  // Earlier checklists keep their indicator until the setting is changed explicitly.
  const progressOn = definition.showProgress ?? definition.kind === "checklist";
  const fieldCount = countFormFields(sections);
  const maxFields = fieldCount >= MAX_FORM_FIELDS;
  const maxSections = sections.length >= MAX_FORM_SECTIONS;
  const activeSectionIndex = sections.findIndex((section) => section.id === sheet?.sectionId);
  const activeSection = sections[activeSectionIndex];
  const activeField = sheet?.kind === "field"
    ? activeSection?.fields.find((field) => field.id === sheet.fieldId)
    : undefined;
  const sheetVisible = !!sheet && !!activeSection && (sheet.kind !== "field" || !!activeField);

  function openSheet(next: DesignerSheet) {
    Keyboard.dismiss();
    setConfirmDelete(false);
    setSheet(next);
  }

  function closeSheet() {
    Keyboard.dismiss();
    setConfirmDelete(false);
    setSheet(null);
  }

  function changeSections(next: FormSection[]) {
    if (!disabled && next !== sections) onChange({ ...definition, sections: next });
  }

  function updateSection(id: string, update: (section: FormSection) => FormSection) {
    changeSections(sections.map((section) => section.id === id ? update(section) : section));
  }

  function deleteActiveItem() {
    if (!activeSection || disabled) return;
    const next = activeField
      ? sections.map((section) => section === activeSection
        ? { ...section, fields: section.fields.filter((field) => field.id !== activeField.id) }
        : section)
      : sections.filter((section) => section !== activeSection);
    const deletedFieldIds = activeField ? [activeField.id] : activeSection.fields.map((field) => field.id);
    changeSections(removeFormulaSources(next, new Set(deletedFieldIds)));
    closeSheet();
  }

  function duplicateActiveItem() {
    if (!activeSection || disabled) return;
    const next = activeField
      ? duplicateField(sections, activeSection.id, activeField.id, formId)
      : duplicateSection(sections, activeSection.id, formId);
    if (next !== sections) {
      changeSections(next);
      closeSheet();
    }
  }

  function addSection() {
    if (disabled || maxSections) return;
    const section: FormSection = { id: formId("section"), title: "", fields: [] };
    changeSections([...sections, section]);
    openSheet({ kind: "section", sectionId: section.id });
  }

  function addItem(sectionId: string) {
    if (disabled || maxFields) return;
    const field: FormField = { id: formId("field"), type: "completion", label: "", helpText: "", required: true };
    updateSection(sectionId, (section) => ({ ...section, fields: [...section.fields, field] }));
    openSheet({ kind: "field", sectionId, fieldId: field.id });
  }

  function setProgress(showProgress: boolean) {
    if (!disabled) onChange(normalizeDefinition({ ...definition, showProgress }));
  }

  function addField(type: FormFieldType) {
    if (!activeSection || sheet?.kind !== "picker" || disabled || maxFields) return;
    const field: FormField = { id: formId("field"), type, label: "", helpText: "", required: type === "completion" };
    if (type === "formula") field.calculation = { operation: "sum", fieldIds: [] };
    updateSection(activeSection.id, (section) => ({ ...section, fields: [...section.fields, field] }));
    openSheet({ kind: "field", sectionId: activeSection.id, fieldId: field.id });
  }

  const isPicker = sheet?.kind === "picker";
  const sectionName = activeSection?.title.trim() || `Section ${activeSectionIndex + 1}`;
  const activeType = activeField ? fieldTypeLabel(activeField.type) : undefined;
  const entity = activeField ? "field" : "section";
  const activeId = activeField ? `form-designer-field-${activeField.id}` : `form-designer-section-${activeSection?.id}`;
  const canDuplicate = activeField
    ? !maxFields
    : !maxSections && fieldCount + (activeSection?.fields.length ?? 0) <= MAX_FORM_FIELDS;
  const LeadingIcon = activeField ? fieldGroup(activeField.type)?.icon ?? Type : isPicker ? ListPlus : Layers;

  return (
    <View style={styles.root} testID="form-designer">
      <View accessibilityRole="tablist" style={styles.tabs} testID="form-designer-tabs">
        {([["build", "Build"], ...(schedule ? [["schedule", "Schedule"]] : []), ["settings", "Settings"]] as ["build" | "schedule" | "settings", string][]).map(([value, label]) => (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
            testID={`form-designer-tab-${value}`}
            onPress={() => { Keyboard.dismiss(); setTab(value); }}
            style={[styles.tab, tab === value && styles.tabSelected]}
          >
            <AppText variant="rowTitle" color={tab === value ? theme.plum : theme.secondary}>{label}</AppText>
          </Pressable>
        ))}
      </View>
      {tab === "schedule" && schedule ? schedule : tab === "settings" ? (
        <Card style={styles.formCard} testID="form-designer-settings">
          <AppText variant="sectionTitle" accessibilityRole="header">Completion</AppText>
          <Toggle
            label="Show completion progress"
            hint="Shows how many required items or fields are done while someone fills this in."
            testID="form-designer-show-progress"
            value={progressOn}
            onValueChange={setProgress}
            disabled={disabled}
          />
          <AppText variant="rowTitle">Summary</AppText>
          <AppText variant="supporting" testID="form-designer-summary">
            {sections.length} {sections.length === 1 ? "section" : "sections"} · {fieldCount} {fieldCount === 1 ? "item" : "items"}
            {completionCount ? ` · ${completionCount} completion ${completionCount === 1 ? "checkbox" : "checkboxes"}` : ""}
          </AppText>
        </Card>
      ) : (
      <>
      <Card style={styles.formCard}>
        <AppText variant="sectionTitle" accessibilityRole="header">Form details</AppText>
        <EditorInput
          label="Title"
          testID="form-designer-title"
          placeholder="Name this form"
          value={definition.title}
          maxLength={300}
          disabled={disabled}
          onChangeText={(title) => !disabled && onChange({ ...definition, title })}
        />
        <EditorInput
          label="Description"
          testID="form-designer-description"
          placeholder="Tell people what this is for"
          value={definition.description}
          maxLength={10000}
          multiline
          disabled={disabled}
          onChangeText={(description) => !disabled && onChange({ ...definition, description })}
        />
      </Card>

      <View style={styles.cardHeading}>
        <AppText variant="sectionTitle" accessibilityRole="header" style={styles.flex}>Sections</AppText>
        <AppText variant="meta" testID="form-designer-section-count">
          {sections.length} {sections.length === 1 ? "section" : "sections"}
        </AppText>
      </View>
      {!sections.length ? (
        <Card style={styles.formCard} testID="form-designer-empty">
          <AppText variant="rowTitle">Start with a section</AppText>
          <AppText variant="supporting">Sections group related questions and instructions.</AppText>
        </Card>
      ) : null}

      {sections.map((section, sectionIndex) => {
        const id = `form-designer-section-${section.id}`;
        return (
          <View key={section.id} style={styles.section} testID={id}>
            <View style={styles.sectionHeading}>
              <DocumentRow
                icon={Layers}
                label={section.title.trim() || "Untitled section"}
                detail={`Section ${sectionIndex + 1} · ${section.fields.length} ${section.fields.length === 1 ? "field" : "fields"}`}
                testID={id}
                disabled={disabled}
                first={sectionIndex === 0}
                last={sectionIndex === sections.length - 1}
                onOpen={() => openSheet({ kind: "section", sectionId: section.id })}
                onMove={(direction) => changeSections(moveItem(sections, sectionIndex, direction))}
              />
            </View>
            {section.fields.map((field, fieldIndex) => {
              const fieldId = `form-designer-field-${field.id}`;
              const typeLabel = fieldTypeLabel(field.type);
              const required = field.required && field.type !== "description" && field.type !== "formula";
              return (
                <View style={styles.rowDivider} key={field.id} testID={fieldId}>
                  <DocumentRow
                    icon={fieldGroup(field.type)?.icon ?? Type}
                    label={field.label.trim() || (field.type === "completion" ? "Untitled item" : "Untitled field")}
                    detail={field.type === "completion" && field.evidence && field.evidence !== "none"
                      ? `${typeLabel} · ${field.evidence === "photo" ? "Photo" : "Note"} evidence` : typeLabel}
                    required={required}
                    testID={fieldId}
                    disabled={disabled}
                    first={fieldIndex === 0}
                    last={fieldIndex === section.fields.length - 1}
                    onOpen={() => openSheet({ kind: "field", sectionId: section.id, fieldId: field.id })}
                    onMove={(direction) => updateSection(section.id, (current) => ({
                      ...current, fields: moveItem(current.fields, fieldIndex, direction),
                    }))}
                  />
                </View>
              );
            })}
            <View style={[styles.rowDivider, styles.sectionFooter, styles.footerRow]}>
              <Button variant="ghost" testID={`${id}-add-item`}
                icon={<ListChecks size={17} color={theme.plum} />}
                style={styles.textAction}
                disabled={disabled || maxFields}
                onPress={() => addItem(section.id)}>
                <AppText variant="rowTitle" color={theme.plum}>Add checkbox</AppText>
              </Button>
              <Button variant="ghost" testID={`${id}-add-field`}
                icon={<ListPlus size={17} color={theme.plum} />}
                style={styles.textAction}
                disabled={disabled || maxFields}
                onPress={() => openSheet({ kind: "picker", sectionId: section.id })}>
                <AppText variant="rowTitle" color={theme.plum}>Add field</AppText>
              </Button>
            </View>
          </View>
        );
      })}
      <AddAction
        icon={Plus}
        label="Add section"
        testID="form-designer-add-section"
        disabled={disabled || maxSections}
        onPress={addSection}
      />
      </>
      )}
      <AlenioBottomSheet
        visible={sheetVisible}
        title=""
        subtitleContent={(
          <>
            <AppText variant="sectionTitle" accessibilityRole="header">
              {confirmDelete ? `Delete ${entity}?` : isPicker ? "Add a field" : activeField ? "Field settings" : "Section settings"}
            </AppText>
            <AppText variant="supporting" numberOfLines={1}>
              {activeType ? `${activeType} · ${sectionName}` : sectionName}
            </AppText>
          </>
        )}
        headerLeading={<View style={styles.typeIcon}><LeadingIcon size={16} color={theme.plum} /></View>}
        headerRight={<IconAction icon={X} label="Close" testID="form-designer-close-sheet" onPress={closeSheet} />}
        sheetStyle={styles.sheet}
        testID={isPicker ? "form-designer-field-picker" : "form-designer-settings-sheet"}
        compact
        bodyHeightRatio={0.64}
        // The picker owns its scroll position so a selected type always opens
        // settings at the top, while the same native sheet stays presented.
        scrollEnabled={!isPicker}
        showScrollIndicator={!isPicker}
        onClose={closeSheet}
        footer={!isPicker && !confirmDelete && activeSection ? (
          <Button variant="ghost" fullWidth onPress={closeSheet} testID="form-designer-settings-done"
            style={[styles.textAction, styles.sheetButton]}>
            <AppText variant="rowTitle" color={theme.plum}>Done</AppText>
          </Button>
        ) : undefined}
      >
        {sheetVisible && activeSection ? (
          <View>
            {isPicker ? <FieldPicker disabled={disabled || maxFields} onSelect={addField} />
              : confirmDelete ? (
                <View style={styles.editorStack} testID={`${activeId}-confirm-delete`}>
                  <AppText variant="body">
                    {activeField
                      ? `“${activeField.label.trim() || "Untitled field"}” will be removed from this draft.`
                      : `“${sectionName}” and all its fields will be removed from this draft.`}
                  </AppText>
                  {activeField || activeSection.fields.length > 0 ? (
                    <AppText variant="supporting">Calculations will stop using any fields you delete.</AppText>
                  ) : null}
                  <View style={styles.settingsActions}>
                    <Button variant="ghost" onPress={() => setConfirmDelete(false)}
                      testID={`${activeId}-cancel-delete`} style={[styles.textAction, styles.sheetButton]}>
                      <AppText variant="rowTitle" color={theme.plum}>Cancel</AppText>
                    </Button>
                    <Button variant="destructive" label={`Delete ${entity}`} onPress={deleteActiveItem}
                      style={styles.textAction} disabled={disabled} testID={`${activeId}-delete`} />
                  </View>
                </View>
              ) : (
                <View style={styles.editorStack} key={activeId}>
                  <View style={styles.settingsToolbar}>
                    <SettingsActions id={activeId} entity={entity} disabled={disabled} canDuplicate={canDuplicate}
                      onDuplicate={duplicateActiveItem} onDelete={() => {
                        Keyboard.dismiss();
                        setConfirmDelete(true);
                      }} />
                  </View>
                  {activeField ? (
                    <FieldSettings
                      field={activeField}
                      sections={sections}
                      id={activeId}
                      disabled={disabled}
                      onPatch={(patch) => updateSection(activeSection.id, (current) => ({
                        ...current,
                        fields: current.fields.map((item) => item.id === activeField.id ? { ...item, ...patch } : item),
                      }))}
                    />
                  ) : (
                    <EditorInput
                      label="Section title"
                      testID={`${activeId}-title`}
                      value={activeSection.title}
                      maxLength={300}
                      placeholder="Name this section"
                      disabled={disabled}
                      onChangeText={(title) => updateSection(activeSection.id, (current) => ({ ...current, title }))}
                    />
                  )}
                </View>
              )}
          </View>
        ) : null}
      </AlenioBottomSheet>
    </View>
  );
}

const makeStyles = (theme: WorkspaceColors) => StyleSheet.create({
  root: { gap: space.md, alignSelf: "stretch" },
  card: { backgroundColor: theme.surface, borderColor: theme.border },
  formCard: { gap: space.md },
  cardHeading: { flexDirection: "row", alignItems: "center", gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  typeIcon: {
    width: 28, height: 28, borderRadius: radii.sm, backgroundColor: theme.soft,
    justifyContent: "center", alignItems: "center",
  },
  control: { gap: space.xs },
  input: {
    minHeight: 44, paddingHorizontal: space.md, paddingVertical: space.sm,
    fontSize: 14, color: theme.ink, backgroundColor: theme.control,
    borderWidth: 1, borderColor: theme.border, borderRadius: radii.md,
  },
  multiline: { minHeight: 68, textAlignVertical: "top" },
  invalidInput: { borderColor: theme.overdue },
  disabled: { opacity: 0.6 },
  actions: { flexDirection: "row", alignItems: "center" },
  iconAction: { height: 44, width: 44, paddingHorizontal: 0 },
  textAction: { height: undefined, minHeight: 44, paddingVertical: space.xs },
  sheetButton: { backgroundColor: theme.soft },
  addAction: {
    height: undefined, minHeight: 44, borderRadius: radii.md, paddingVertical: space.sm,
    backgroundColor: theme.soft,
  },
  section: {
    borderWidth: 1, borderColor: theme.border, borderRadius: radii.lg,
    backgroundColor: theme.surface, overflow: "hidden",
  },
  sectionHeading: { backgroundColor: theme.neutral },
  sectionFooter: { alignItems: "flex-start", paddingHorizontal: space.xs },
  footerRow: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  tabs: {
    flexDirection: "row", padding: 3, gap: 3, borderRadius: radii.md,
    backgroundColor: theme.soft,
  },
  tab: { flex: 1, minHeight: 36, alignItems: "center", justifyContent: "center", borderRadius: radii.sm },
  tabSelected: { backgroundColor: theme.surface },
  documentRow: { flexDirection: "row", alignItems: "center", paddingRight: space.xs },
  rowMain: {
    flex: 1, minWidth: 0, minHeight: 48, flexDirection: "row", alignItems: "center",
    paddingLeft: space.sm, paddingRight: space.xs, paddingVertical: space.xs, gap: space.xs,
  },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
  editorStack: { gap: space.md },
  settingsToolbar: { paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  settingsActions: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  toggleRow: { minHeight: 44, flexDirection: "row", gap: space.sm, alignItems: "center" },
  switchTarget: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  inlineControl: { flexDirection: "row", alignItems: "flex-end", gap: space.xs },
  settings: { gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderTopColor: theme.divider },
  imageChoice: { padding: space.sm, gap: space.sm, borderWidth: 1, borderColor: theme.border, borderRadius: radii.md },
  rangeRow: { flexDirection: "row", gap: space.sm },
  segmentRow: { flexDirection: "row", gap: space.sm },
  choice: {
    minHeight: 44, flexGrow: 1, flexDirection: "row", alignItems: "center", gap: space.xs,
    paddingHorizontal: space.sm, paddingVertical: space.sm,
    borderWidth: 1, borderColor: theme.border, borderRadius: radii.sm,
  },
  choiceSelected: { backgroundColor: theme.soft, borderColor: theme.track },
  choiceMark: {
    width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: theme.secondary,
    alignItems: "center", justifyContent: "center",
  },
  squareMark: { borderRadius: 4 },
  choiceMarkSelected: { backgroundColor: theme.plum, borderColor: theme.plum },
  markDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.surface },
  sheet: { backgroundColor: theme.surface },
  pickerContent: { gap: space.md },
  pickerGroup: { gap: space.sm },
  pickerCard: { overflow: "hidden", borderRadius: radii.md, borderWidth: 1, borderColor: theme.border },
  pickerItem: {
    minHeight: 49, flexDirection: "row", alignItems: "center", gap: space.md,
    paddingHorizontal: space.md, paddingVertical: space.sm,
  },
});

const themedStyles = {
  light: makeStyles(workspaceColors.light),
  dark: makeStyles(workspaceColors.dark),
};
