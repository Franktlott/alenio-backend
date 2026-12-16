import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { FileText, ListChecks } from "lucide-react-native";
import { completionProgress, hasCompletionFields } from "@/lib/form-answers";
import type { FormAnswers, FormDefinition } from "@/lib/forms";
import { FormAnswerFields } from "./FormAnswerFields";
import { FormText, useFormCardTheme } from "./FormCard";

function progressCopy(definition: FormDefinition, answers: FormAnswers) {
  const progress = completionProgress(definition, answers, true);
  return { ...progress, label: `${progress.done} of ${progress.total} completed` };
}

/** Shared by every live completion and both sizes of editor preview. */
export function FormTakingBody(props: ComponentProps<typeof FormAnswerFields>) {
  const theme = useFormCardTheme();
  const { definition, answers } = props;
  const Icon = hasCompletionFields(definition) ? ListChecks : FileText;
  const progress = progressCopy(definition, answers);
  const description = definition.description.trim();
  return <View style={styles.body}>
    <View style={[styles.intro, { backgroundColor: theme.neutral, borderColor: theme.border }]}>
      <View style={styles.heading}>
        <View style={[styles.icon, { backgroundColor: theme.soft }]}><Icon size={21} color={theme.accent} /></View>
        <View style={styles.copy}>
          <FormText kind="heading" color={theme.ink} style={styles.title} accessibilityRole="header">
            {definition.title.trim() || "Untitled form"}
          </FormText>
        </View>
      </View>
      {description ? <FormText kind="supporting" color={theme.secondary}>{description}</FormText> : null}
      {definition.showProgress !== false && progress.total > 0 ? <View style={styles.progress}>
        <FormText kind="meta" color={theme.secondary}>{progress.label}</FormText>
        <View style={[styles.track, { backgroundColor: theme.track }]} accessibilityRole="progressbar"
          accessibilityLabel="Form completion" accessibilityValue={{ min: 0, max: progress.total, now: progress.done, text: progress.label }}>
          <View style={[styles.fill, { width: `${progress.percent}%`, backgroundColor: theme.accent }]} />
        </View>
      </View> : null}
    </View>
    <FormAnswerFields {...props} hideIntro />
  </View>;
}

export function FormTakingActions({ definition, answers, children, notice, wide = false }: {
  definition: FormDefinition; answers: FormAnswers; children: ReactNode; notice?: ReactNode; wide?: boolean;
}) {
  const theme = useFormCardTheme();
  const progress = progressCopy(definition, answers);
  return <View style={[styles.footer, wide && styles.footerWide]}>
    <View style={styles.copy}>
      {progress.total > 0 ? <FormText kind="meta" color={theme.ink} style={styles.count}>{progress.label}</FormText> : null}
      {notice}
    </View>
    <View style={wide ? styles.actionWide : undefined}>{children}</View>
  </View>;
}

const styles = StyleSheet.create({
  body: { width: "100%", gap: 20 },
  intro: { gap: 12, padding: 16, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  heading: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 42, height: 42, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  copy: { flexShrink: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 21, lineHeight: 27, fontWeight: "600" },
  progress: { gap: 6 },
  track: { height: 4, borderRadius: 2, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 2 },
  footer: { gap: 8 },
  footerWide: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20 },
  actionWide: { minWidth: 180, maxWidth: "50%", flexShrink: 0 },
  count: { fontWeight: "600" },
});
