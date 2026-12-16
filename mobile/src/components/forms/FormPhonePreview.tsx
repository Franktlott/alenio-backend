import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, useColorScheme, useWindowDimensions, View } from "react-native";
import { BatteryFull, RotateCcw, Signal, Wifi } from "lucide-react-native";
import { AppText } from "@/components/ui";
import { workspaceColorsFor } from "@/components/workspace/workspace-colors";
import { FORM_PHONE_BEZEL, FORM_PHONE_HEIGHT, FORM_PHONE_WIDTH, formPhoneLayout } from "@/lib/form-phone-layout";
import { applyAnswer } from "@/lib/form-answers";
import type { FormAnswers, FormDefinition } from "@/lib/forms";
import { FormTakingActions, FormTakingBody } from "./FormTaking";
import { FormScrollLockProvider, useFormScrollLockState } from "./form-scroll-lock";
import { FormPrimaryButton, FormScreenFooter, FormScreenHeader, formScreenContentStyle } from "./FormScreenChrome";

/**
 * A phone-shaped frame that renders the same answer fields members see. Answers
 * are local to the preview and are never saved or uploaded.
 */
export function FormPhonePreview({ teamId, definition, maxPaneWidth }: { teamId: string; definition: FormDefinition; maxPaneWidth?: number }) {
  const dark = useColorScheme() === "dark";
  const theme = workspaceColorsFor(dark);
  const { width } = useWindowDimensions();
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [resetCount, setResetCount] = useState(0);
  const { scrollEnabled, setLocked } = useFormScrollLockState();
  const [availableHeight, setAvailableHeight] = useState(0);
  const { paneWidth, width: frameWidth, height: frameHeight, scale } = formPhoneLayout(width, availableHeight, maxPaneWidth);
  const rimColor = dark ? "#535465" : "#353543";

  return (
    <View style={[styles.wrap, { width: paneWidth }]} testID="form-phone-preview">
      <View style={styles.toolbar}>
        <AppText variant="sectionLabel" color={theme.secondary} style={styles.toolbarLabel}>Mobile preview</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reset preview answers"
          onPress={() => { setAnswers({}); setResetCount((count) => count + 1); }}
          style={styles.reset}
          testID="form-phone-preview-reset"
        >
          <RotateCcw size={14} color={theme.accent} />
          <AppText variant="supporting" color={theme.accent}>Reset preview</AppText>
        </Pressable>
      </View>
      <View style={styles.slot} onLayout={(event) => setAvailableHeight(Math.floor(event.nativeEvent.layout.height))}>
        <View style={[styles.frame, { width: frameWidth, height: frameHeight }]}
          pointerEvents={scale ? "auto" : "none"} accessibilityElementsHidden={!scale}
          importantForAccessibility={scale ? "auto" : "no-hide-descendants"}>
          <View style={[styles.phone, {
            borderColor: rimColor, backgroundColor: theme.surface,
            transform: [{ scale: scale || 0.001 }],
          }]}>
            <View style={styles.status} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <AppText variant="meta" color={theme.ink} numberOfLines={1} maxFontSizeMultiplier={1}>9:41</AppText>
              <View style={styles.notch} />
              <View style={styles.indicators}>
                <Signal size={15} color={theme.ink} />
                <Wifi size={15} color={theme.ink} />
                <BatteryFull size={21} color={theme.ink} />
              </View>
            </View>
            <FormScreenHeader title="Forms" subtitle="Preview only" />
            <FormScrollLockProvider setLocked={setLocked}>
            <ScrollView
              scrollEnabled={scrollEnabled}
              style={[styles.screen, { backgroundColor: theme.surface }]}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
            >
              <View style={formScreenContentStyle}>
                <FormTakingBody
                  key={resetCount}
                  teamId={teamId}
                  definition={definition}
                  answers={answers}
                  onChange={(field, value) => setAnswers((current) => applyAnswer(definition, current, field, value))}
                  preview
                />
              </View>
            </ScrollView>
            </FormScrollLockProvider>
            <FormScreenFooter>
              <FormTakingActions definition={definition} answers={answers}>
                <FormPrimaryButton label="Submit response" fullWidth disabled testID="form-preview-submit" />
              </FormTakingActions>
            </FormScreenFooter>
            <View style={styles.homeArea} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={[styles.home, { backgroundColor: theme.ink }]} />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 0 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  toolbarLabel: { flex: 1 },
  slot: { flex: 1, minHeight: 0, alignItems: "center" },
  frame: { overflow: "hidden" },
  phone: {
    position: "absolute",
    top: 0,
    left: 0,
    width: FORM_PHONE_WIDTH,
    height: FORM_PHONE_HEIGHT,
    transformOrigin: "top left",
    borderWidth: FORM_PHONE_BEZEL,
    borderRadius: 52,
    overflow: "hidden",
  },
  status: { height: 48, paddingHorizontal: 29, alignItems: "center", justifyContent: "space-between", flexDirection: "row" },
  notch: { position: "absolute", alignSelf: "center", left: "50%", marginLeft: -44, width: 88, height: 23, borderRadius: 12, backgroundColor: "#17171C" },
  indicators: { flexDirection: "row", alignItems: "center", gap: 4 },
  screen: { flex: 1, minHeight: 0 },
  homeArea: { height: 25, alignItems: "center", justifyContent: "center" },
  home: { width: "34%", height: 5, borderRadius: 3 },
  reset: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 44, paddingHorizontal: 8 },
});
