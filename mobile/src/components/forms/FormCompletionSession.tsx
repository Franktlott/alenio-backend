import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Pressable, ScrollView, StyleSheet, useColorScheme, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useIsFocused } from "expo-router";
import { Check, Circle, FileText, ListChecks, Lock, X } from "lucide-react-native";
import { AlenioHeaderBrand } from "@/components/AlenioHeaderBrand";
import { AppHeaderBand } from "@/components/AppHeaderBand";
import { AppTabHeader, appTabHeaderHeight } from "@/components/AppTabHeader";
import { AppText, Button } from "@/components/ui";
import { workspaceColors, workspaceColorsFor } from "@/components/workspace/workspace-colors";
import { completionProgress, hasCompletionFields } from "@/lib/form-answers";
import { fitsFormPhoneSplit, formHingeSplit } from "@/lib/form-phone-layout";
import { SafeKeyboardAvoidingView } from "@/lib/safe-keyboard-controller";
import { useFormDisplay } from "@/lib/use-form-display";
import type { FormAnswers, FormDefinition, FormSection } from "@/lib/forms";
import { FormAnswerFields } from "./FormAnswerFields";
import { FormPrimaryButton } from "./FormScreenChrome";
import { FormScrollLockProvider, useFormScrollLockState } from "./form-scroll-lock";
import { FormText } from "./FormCard";

type SectionState = "complete" | "in_progress" | "not_started";

function fieldDone(field: FormSection["fields"][number], answers: FormAnswers) {
  const value = answers[field.id];
  if (field.type === "description" || field.type === "formula") return true;
  if (field.type === "completion") return value === true;
  return value !== undefined && !(typeof value === "string" && !value.trim());
}

function sectionState(section: FormSection, answers: FormAnswers): SectionState {
  const countable = section.fields.filter((field) => field.type !== "description" && field.type !== "formula");
  if (!countable.length) return "complete";
  const done = countable.filter((field) => fieldDone(field, answers)).length;
  if (done === 0) return "not_started";
  if (done === countable.length) return "complete";
  return "in_progress";
}

/** Named sections the creator actually defined — never invent placeholders. */
function navSections(definition: FormDefinition) {
  return definition.sections.filter((section) => section.title.trim().length > 0);
}

export function FormCompletionSession({
  teamId, definition, answers, onChange, onCaptureBusy, disabled, notice, footerMessage, leaveNotice,
  onClose, onSubmit, submitLabel, submitDisabled, submitLoading, secondaryAction, reloadAction,
}: {
  teamId: string;
  definition: FormDefinition;
  answers: FormAnswers;
  onChange: (field: string, value: import("@/lib/forms").FormAnswer | undefined) => void;
  onCaptureBusy: (field: string, busy: boolean) => void;
  disabled?: boolean;
  notice?: ReactNode;
  footerMessage?: string;
  leaveNotice?: ReactNode;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  submitDisabled?: boolean;
  submitLoading?: boolean;
  /** Only when progress/resume already exists (checklists / scheduled work). */
  secondaryAction?: { label: string; onPress: () => void };
  reloadAction?: { label: string; onPress: () => void; disabled?: boolean };
}) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const { width, height } = useWindowDimensions();
  const { hingeX, spanned, sceneInsetLeft, sceneInsetRight } = useFormDisplay();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { scrollEnabled, setLocked } = useFormScrollLockState();
  const scrollRef = useRef<ScrollView>(null);
  const sectionOffsets = useRef<Record<string, number>>({});
  const fieldsTop = useRef(0);
  const [activeSection, setActiveSection] = useState<string>();
  const [bandHeight, setBandHeight] = useState(0);

  const wide = width >= 760 || fitsFormPhoneSplit(width, height);
  const scenePad = { paddingLeft: sceneInsetLeft, paddingRight: sceneInsetRight };
  const panesRef = useRef<View>(null);
  const [paneFrame, setPaneFrame] = useState<{ x: number; width: number }>();
  const measurePanes = useCallback(() => {
    panesRef.current?.measureInWindow((x, _y, paneWidth) => {
      if (paneWidth > 0) setPaneFrame((previous) => previous?.x === x && previous.width === paneWidth ? previous : { x, width: paneWidth });
    });
  }, []);
  useLayoutEffect(() => {
    if (!spanned) return;
    const frame = requestAnimationFrame(measurePanes);
    return () => cancelAnimationFrame(frame);
  }, [spanned, width, height, hingeX, measurePanes]);
  const hingePanes = spanned && paneFrame ? formHingeSplit(paneFrame.x, paneFrame.width, hingeX, 1) : undefined;
  const split = wide;
  const title = definition.title.trim() || "Untitled form";
  const description = definition.description.trim();
  const progress = completionProgress(definition, answers, true);
  const Glyph = hasCompletionFields(definition) ? ListChecks : FileText;
  const sections = navSections(definition);
  const showSectionNav = sections.length > 1;
  const progressLabel = progress.required
    ? `${progress.done} of ${progress.total} required fields completed`
    : `${progress.done} of ${progress.total} completed`;

  const sectionY = (sectionId: string) => {
    const raw = sectionOffsets.current[sectionId];
    return raw == null ? undefined : fieldsTop.current + raw;
  };

  const scrollToSection = (sectionId: string) => {
    setActiveSection(sectionId);
    const y = sectionY(sectionId);
    if (y == null) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
  };

  const onSectionLayout = (sectionId: string, y: number) => {
    sectionOffsets.current[sectionId] = y;
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!showSectionNav) return;
    const y = event.nativeEvent.contentOffset.y + 24;
    let current = sections[0]?.id;
    for (const section of sections) {
      const top = sectionY(section.id);
      if (top != null && top <= y) current = section.id;
    }
    if (current && current !== activeSection) setActiveSection(current);
  };

  const overview = (
    <View style={styles.overview} testID="forms-completion-overview">
      <View style={[styles.overviewIcon, { backgroundColor: theme.soft }]}>
        <Glyph size={22} color={theme.accent} />
      </View>
      <FormText kind="heading" color={theme.ink} accessibilityRole="header" style={styles.overviewTitle}>{title}</FormText>
      {description ? <FormText kind="supporting" color={theme.secondary} style={styles.overviewCopy}>{description}</FormText> : null}
      {progress.total > 0 ? <View style={styles.progressBlock} testID="forms-completion-progress">
        <FormText kind="heading" color={theme.ink} style={styles.percent}>{`${progress.percent}%`}</FormText>
        <FormText kind="meta" color={theme.secondary}>{progressLabel}</FormText>
        <View style={[styles.track, { backgroundColor: theme.track }]} accessibilityRole="progressbar"
          accessibilityLabel="Form completion" accessibilityValue={{ min: 0, max: progress.total, now: progress.done, text: progressLabel }}>
          <View style={[styles.fill, { width: `${progress.percent}%`, backgroundColor: theme.accent }]} />
        </View>
      </View> : null}
      {showSectionNav ? <View style={styles.sectionNav} accessibilityRole="menu">
        <FormText kind="meta" color={theme.secondary} style={styles.sectionNavLabel}>Form sections</FormText>
        {sections.map((section) => {
          const state = sectionState(section, answers);
          const selected = (activeSection ?? sections[0]?.id) === section.id;
          return <Pressable key={section.id} accessibilityRole="menuitem" accessibilityState={{ selected }}
            onPress={() => scrollToSection(section.id)}
            style={[styles.sectionRow, selected && { backgroundColor: theme.soft }]}
            testID={`forms-completion-section-${section.id}`}>
            <SectionGlyph state={state} selected={selected} />
            <FormText kind="rowTitle" color={theme.ink} style={styles.sectionRowTitle} numberOfLines={2}>{section.title}</FormText>
          </Pressable>;
        })}
      </View> : null}
      <View style={styles.overviewFooter}>
        <Lock size={12} color={theme.secondary} />
        <FormText kind="meta" color={theme.secondary}>Workspace submission</FormText>
      </View>
    </View>
  );

  const mobileIntro = !split ? (
    <View style={styles.mobileIntro} testID="forms-completion-intro">
      <FormText kind="heading" color={theme.ink} accessibilityRole="header" style={styles.mobileTitle}>{title}</FormText>
      {description ? <FormText kind="supporting" color={theme.secondary}>{description}</FormText> : null}
      {progress.total > 0 ? <View style={styles.mobileProgress}>
        <View style={styles.mobileProgressLine}>
          <FormText kind="meta" color={theme.secondary}>{progress.required ? "Required fields" : "Progress"}</FormText>
          <FormText kind="meta" color={theme.ink} style={styles.mobileProgressCount}>{`${progress.done} of ${progress.total}`}</FormText>
        </View>
        <View style={[styles.track, { backgroundColor: theme.track }]} accessibilityRole="progressbar"
          accessibilityLabel="Form completion" accessibilityValue={{ min: 0, max: progress.total, now: progress.done }}>
          <View style={[styles.fill, { width: `${progress.percent}%`, backgroundColor: theme.accent }]} />
        </View>
      </View> : null}
    </View>
  ) : null;

  const footer = (
    <View style={[styles.footer, { borderTopColor: theme.border, backgroundColor: theme.surface }, split && styles.footerWide]} testID="forms-completion-footer">
      <View style={styles.footerCopy}>
        {notice}
        {footerMessage ? <AppText variant="meta" color={theme.secondary}>{footerMessage}</AppText> : null}
      </View>
      <View style={[styles.footerActions, split && styles.footerActionsWide]}>
        {reloadAction ? <Button variant="secondary" label={reloadAction.label} onPress={reloadAction.onPress}
          disabled={reloadAction.disabled} fullWidth={!split} testID="forms-load-latest-version" /> : <>
          {secondaryAction ? <Pressable accessibilityRole="button" accessibilityLabel={secondaryAction.label}
            onPress={secondaryAction.onPress} style={[styles.secondary, split && styles.secondaryWide, { borderColor: theme.border }]}
            testID="forms-save-exit">
            <AppText variant="body" color={theme.accent} style={styles.secondaryLabel}>{secondaryAction.label}</AppText>
          </Pressable> : null}
          <View style={split ? styles.submitWide : undefined}>
            <FormPrimaryButton label={submitLabel} onPress={onSubmit} disabled={submitDisabled} loading={submitLoading}
              fullWidth={!split} testID="forms-submit" />
          </View>
        </>}
      </View>
    </View>
  );

  const fields = (
    <View collapsable={false} onLayout={(event) => { fieldsTop.current = event.nativeEvent.layout.y; }}>
      <FormAnswerFields teamId={teamId} definition={definition} answers={answers} onChange={onChange}
        onCaptureBusy={onCaptureBusy} disabled={disabled} hideIntro onSectionLayout={onSectionLayout} />
    </View>
  );

  return <FormScrollLockProvider setLocked={setLocked}>
    <SafeAreaView edges={["bottom"]} style={[styles.screen, { backgroundColor: theme.surface }]} testID="workspace-forms-screen">
      {focused ? <StatusBar style="light" /> : null}
      <View onLayout={(event) => setBandHeight(Math.round(event.nativeEvent.layout.height))}>
        <AppHeaderBand height={bandHeight || appTabHeaderHeight(insets.top, true)} pageColor={theme.surface} />
        <AppTabHeader topInset={insets.top} title="Complete form" tone="brand" transparent titlePlacement="leading"
          testID="forms-completion-header"
          leftAction={<View style={styles.headerLead}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close form" onPress={onClose} testID="forms-back" style={styles.close}>
              <X size={22} color="#FFFFFF" />
            </Pressable>
            <AlenioHeaderBrand tone="dark" />
          </View>}
          rightAction={split ? <AppText variant="body" color="#FFFFFF" numberOfLines={1} style={styles.headerTitle}>{title}</AppText> : undefined}
        />
      </View>

      <SafeKeyboardAvoidingView behavior="padding" automaticOffset style={[styles.flex, scenePad]}>
        {leaveNotice}
        {split ? (
          <View ref={panesRef} collapsable={false} onLayout={spanned ? measurePanes : undefined}
            style={[styles.split, { backgroundColor: theme.surface }]} testID="forms-completion-split">
            <View style={[
              styles.overviewShell,
              hingePanes
                ? { flexGrow: 0, flexShrink: 0, width: hingePanes.library, maxWidth: hingePanes.library }
                : styles.overviewWidth,
              { backgroundColor: theme.neutral, borderRightColor: theme.border },
            ]}>
              <ScrollView style={styles.flex} contentContainerStyle={styles.overviewScroll} keyboardShouldPersistTaps="handled">
                {overview}
              </ScrollView>
            </View>
            <View style={[
              styles.completionPane,
              hingePanes
                ? { flexGrow: 0, flexShrink: 0, width: hingePanes.details, maxWidth: hingePanes.details }
                : styles.completionWidth,
              { backgroundColor: theme.surface },
            ]}>
              <ScrollView ref={scrollRef} style={styles.flex} contentContainerStyle={styles.completionScroll}
                scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
                onScroll={onScroll} scrollEventThrottle={16} testID="forms-completion">
                {fields}
              </ScrollView>
              {footer}
            </View>
          </View>
        ) : (
          <>
            <ScrollView ref={scrollRef} style={styles.flex} contentContainerStyle={styles.mobileScroll}
              scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
              onScroll={onScroll} scrollEventThrottle={16} testID="forms-completion">
              {mobileIntro}
              {fields}
            </ScrollView>
            {footer}
          </>
        )}
      </SafeKeyboardAvoidingView>
    </SafeAreaView>
  </FormScrollLockProvider>;
}

function SectionGlyph({ state, selected }: { state: SectionState; selected: boolean }) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  if (state === "complete") {
    return <View style={[styles.glyph, { backgroundColor: theme.successInk }]}>
      <Check size={12} color="#FFFFFF" />
    </View>;
  }
  if (state === "in_progress" || selected) {
    return <View style={[styles.glyph, { borderColor: theme.accent, borderWidth: 2 }]}>
      <View style={[styles.glyphDot, { backgroundColor: theme.accent }]} />
    </View>;
  }
  return <Circle size={18} color={theme.track} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1, minHeight: 0, minWidth: 0 },
  headerLead: { flexDirection: "row", alignItems: "center", gap: 4 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { maxWidth: 220, fontSize: 13, lineHeight: 16, fontWeight: "600", opacity: 0.92 },
  split: { flex: 1, flexDirection: "row", minHeight: 0 },
  overviewShell: { minWidth: 0, minHeight: 0, borderRightWidth: 1 },
  overviewWidth: { flexGrow: 0, flexShrink: 0, flexBasis: "30%", width: "30%", maxWidth: "30%" },
  completionPane: { flex: 1, minWidth: 0, minHeight: 0 },
  completionWidth: { flexGrow: 1, flexShrink: 1, flexBasis: "70%", width: "70%", maxWidth: "70%" },
  overviewScroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
  overview: { flexGrow: 1, gap: 12 },
  overviewIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  overviewTitle: { fontSize: 20, lineHeight: 26, fontWeight: "700" },
  overviewCopy: { fontSize: 13, lineHeight: 18 },
  progressBlock: { gap: 6, marginTop: 4 },
  percent: { fontSize: 28, lineHeight: 34, fontWeight: "700", fontVariant: ["tabular-nums"] },
  track: { height: 4, borderRadius: 2, overflow: "hidden", marginTop: 4 },
  fill: { height: "100%", borderRadius: 2 },
  sectionNav: { gap: 4, marginTop: 16 },
  sectionNavLabel: { fontWeight: "700", fontSize: 10, lineHeight: 13, letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 4 },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10 },
  sectionRowTitle: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 18, fontWeight: "600" },
  glyph: { width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  glyphDot: { width: 7, height: 7, borderRadius: 4 },
  overviewFooter: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: "auto", paddingTop: 24 },
  completionScroll: { paddingHorizontal: 28, paddingTop: 16, paddingBottom: 32, gap: 16 },
  mobileScroll: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24, gap: 16 },
  mobileIntro: { gap: 8 },
  mobileTitle: { fontSize: 22, lineHeight: 28, fontWeight: "700" },
  mobileProgress: { gap: 6, marginTop: 4 },
  mobileProgressLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  mobileProgressCount: { fontWeight: "600", fontVariant: ["tabular-nums"] },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  footerWide: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, gap: 16 },
  footerCopy: { flex: 1, minWidth: 0, gap: 4 },
  footerActions: { gap: 8 },
  footerActionsWide: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 0 },
  secondary: { minHeight: 44, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  secondaryWide: { minWidth: 112 },
  secondaryLabel: { fontSize: 14, lineHeight: 18, fontWeight: "600", color: workspaceColors.light.accent },
  submitWide: { minWidth: 168 },
});
