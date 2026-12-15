import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { TriangleAlert, ChevronLeft, ChevronRight, Droplets, FilePlus, LayoutTemplate, Moon, Sunrise, Wrench } from "lucide-react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { SenecaIcon } from "@/components/seneca/SenecaIcon";
import { FORM_TEMPLATES, type FormTemplate, type FormTemplateIcon } from "@/lib/form-templates";
import type { FormDefinition } from "@/lib/forms";
import { starterForm } from "@/lib/forms";
import { FormText, formCardChrome, useFormCardTheme } from "./FormCard";

/** Seneca's own mark, shaped like a row icon. */
const SenecaMark = ({ size }: { size?: number | string; color?: string }) => <SenecaIcon size={Number(size) || 18} />;

const TEMPLATE_ICONS: Record<FormTemplateIcon, typeof Wrench> = {
  alert: TriangleAlert, wrench: Wrench, sunrise: Sunrise, droplets: Droplets, moon: Moon,
};

/**
 * One sheet for every "new" action. There is one kind of thing to create: pick a blank start or a
 * template, or ask Seneca to draft a checklist, then add the fields that make it a survey, a report
 * or a routine.
 */
export function FormCreateSheet({ visible, busy, startAt = "start", onClose, onPick, onSeneca }: {
  visible: boolean;
  busy?: boolean;
  /** Which step opens first. "templates" is for the Browse templates shortcut. */
  startAt?: "start" | "templates";
  onClose: () => void;
  onPick: (definition: FormDefinition) => void;
  /** Opens Seneca to draft a checklist. Omitted where Seneca isn't available. */
  onSeneca?: () => void;
}) {
  const theme = useFormCardTheme();
  const [step, setStep] = useState<"start" | "templates">("start");
  useEffect(() => { setStep(visible ? startAt : "start"); }, [visible, startAt]);

  const row = (key: string, title: string, body: string, Icon: typeof Wrench | typeof SenecaMark, onPress: () => void, first: boolean, chevron = true) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={body}
      disabled={busy} onPress={onPress}
      style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]}
      testID={`forms-create-${key}`}>
      {Icon === SenecaMark
        // Seneca's mark is a full-colour disc: let it fill the tile instead of sitting small on a tint.
        ? <View style={styles.tile}><SenecaMark size={formCardChrome.headerIcon + 4} /></View>
        : <View style={[styles.tile, { backgroundColor: theme.soft }]}><Icon size={18} color={theme.plum} /></View>}
      <View style={styles.copy}>
        <FormText kind="rowTitle" color={theme.ink}>{title}</FormText>
        <FormText kind="supporting" color={theme.secondary}>{body}</FormText>
      </View>
      {chevron ? <ChevronRight size={16} color={theme.secondary} /> : null}
    </Pressable>
  );

  return (
    <AlenioBottomSheet visible={visible} title={step === "start" ? "Create" : "Use a template"} compact showCloseButton onClose={onClose} testID="forms-create-sheet">
      {step === "start" ? (
        <View style={styles.list}>
          {row("scratch", "Start from scratch", "Build your own with any mix of questions and checkboxes.", FilePlus, () => onPick(starterForm()), true)}
          {row("template", "Use a template", "Start from a ready-made form or routine and change anything.", LayoutTemplate, () => setStep("templates"), false)}
          {onSeneca ? row("seneca", "Build with Seneca", "Describe a routine and Seneca drafts a checklist for you to review.", SenecaMark, onSeneca, false) : null}
        </View>
      ) : (
        <View style={styles.list}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setStep("start")} style={styles.back} testID="forms-create-back">
            <ChevronLeft size={16} color={theme.secondary} />
            <FormText kind="meta" color={theme.secondary}>Back</FormText>
          </Pressable>
          {FORM_TEMPLATES.map((template: FormTemplate, index) =>
            row(`template-${template.id}`, template.title, `${template.description} ${template.hint}.`, TEMPLATE_ICONS[template.icon], () => onPick(template.build()), index === 0))}
        </View>
      )}
    </AlenioBottomSheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 12 },
  tile: { width: formCardChrome.headerIcon + 4, height: formCardChrome.headerIcon + 4, borderRadius: formCardChrome.headerIconRadius, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  back: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36 },
});
