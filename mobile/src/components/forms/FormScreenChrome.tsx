import type { ReactNode } from "react";
import { Pressable, StyleSheet, useColorScheme, View } from "react-native";
import { ArrowLeft } from "lucide-react-native";
import { AppText, Button } from "@/components/ui";
import { workspaceColors, workspaceColorsFor } from "@/components/workspace/workspace-colors";

export function FormScreenHeader({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack?: () => void }) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  return <View style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
    <View style={styles.headerInner}>
      {onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} testID="forms-back" style={styles.back}>
        <ArrowLeft size={22} color={theme.plum} />
      </Pressable> : <View style={styles.back} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ArrowLeft size={22} color={theme.plum} />
      </View>}
      <View style={styles.title}>
        <AppText variant="sectionTitle" color={theme.ink} numberOfLines={2} style={{ fontSize: 15, lineHeight: 20 }}>{title}</AppText>
        {subtitle ? <AppText variant="supporting" color={theme.secondary} numberOfLines={2} style={{ fontSize: 11.5, lineHeight: 15 }}>{subtitle}</AppText> : null}
      </View>
    </View>
  </View>;
}

export function FormScreenFooter({ children }: { children: ReactNode }) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  return <View style={[styles.footer, { borderTopColor: theme.border, backgroundColor: theme.surface }]}>
    <View style={styles.footerInner}>{children}</View>
  </View>;
}

export function FormPrimaryButton({ label, onPress, disabled, loading, testID, fullWidth }: {
  label: string; onPress?: () => void; disabled?: boolean; loading?: boolean; testID: string; fullWidth?: boolean;
}) {
  return <Button label={label} onPress={onPress} disabled={disabled} loading={loading} variant="primary" size="md" testID={testID}
    fullWidth={fullWidth} style={{ backgroundColor: workspaceColors.light.accent, shadowOpacity: 0, elevation: 0 }} />;
}

export const formScreenContentStyle = StyleSheet.create({
  content: { width: "100%", maxWidth: 740, alignSelf: "center", padding: 16, gap: 20 },
}).content;

const styles = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  headerInner: { alignSelf: "center", width: "100%", maxWidth: 740, minHeight: 64, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, minWidth: 0 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
  footerInner: { width: "100%", maxWidth: 740, alignSelf: "center", paddingHorizontal: 16, paddingVertical: 10 },
});
