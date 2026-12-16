import type { ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";
import { AppText } from "@/components/ui";
import type { WorkspaceColors } from "@/components/workspace/workspace-colors";
import { overviewChrome, overviewType, WS } from "@/components/workspace/workspace-ui";

export function FieldLabel({ label, required, theme }: { label: string; required?: boolean; theme: WorkspaceColors }) {
  return (
    <AppText
      variant="body"
      color={theme.ink}
      style={styles.label}
      accessibilityLabel={required ? `${label}, required` : undefined}
    >
      {label}
      {required ? <AppText variant="body" color={theme.accent} style={styles.required}>{" *"}</AppText> : null}
    </AppText>
  );
}

export function FieldTrigger({ testID, label, text, filled, leading, trailing, expanded, disabled, onPress, theme }: {
  testID: string; label: string; text: string; theme: WorkspaceColors;
  leading?: ReactNode; trailing?: ReactNode; filled?: boolean; expanded?: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={filled ? { text } : undefined}
      accessibilityState={{ expanded, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[fieldPresentation.frame, fieldPresentation.row, {
        backgroundColor: theme.control,
        borderColor: expanded ? theme.accent : theme.border,
      }, disabled && fieldPresentation.disabled]}
    >
      {leading}
      <AppText variant="body" color={filled ? theme.ink : theme.muted} style={[fieldPresentation.grow, fieldPresentation.value]}>{text}</AppText>
      {trailing}
    </Pressable>
  );
}

export const fieldPresentation = StyleSheet.create({
  frame: { minHeight: overviewChrome.touchMin, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  grow: { flex: 1, minWidth: 0 },
  value: { fontSize: WS.body, lineHeight: 15, fontWeight: "500" },
  disabled: { opacity: 0.68 },
});

const styles = StyleSheet.create({
  label: { alignSelf: "flex-start", ...overviewType.rowTitle, fontSize: WS.title, lineHeight: 17, fontWeight: "600" },
  required: { fontSize: WS.title, lineHeight: 17, fontWeight: "600" },
});
