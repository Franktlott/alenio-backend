import { useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, StyleSheet, useColorScheme, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useIsFocused } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { AlenioHeaderBrand } from "@/components/AlenioHeaderBrand";
import { AppHeaderBand } from "@/components/AppHeaderBand";
import { AppTabHeader, appTabHeaderHeight } from "@/components/AppTabHeader";
import { AppText } from "@/components/ui";
import { workspaceColorsFor } from "@/components/workspace/workspace-colors";
import { overviewChrome, overviewType } from "@/components/workspace/workspace-ui";
import { elevation } from "@/theme";

/**
 * Forms uses the same card language as the Operations Agenda: flat hairline card,
 * tinted header with an icon tile, a neutral band for controls, and a compact body.
 */

export function useFormCardTheme() {
  return workspaceColorsFor(useColorScheme() === "dark");
}

type Kind = Exclude<keyof typeof overviewType, "metric">;

/** Text on the Overview type scale (semibold headings, regular supporting copy). */
export function FormText({ kind = "supporting", style, ...props }: Omit<ComponentProps<typeof AppText>, "variant"> & { kind?: Kind }) {
  return <AppText {...props} variant="body" style={[overviewType[kind], style]} />;
}

export function FormCard({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const theme = useFormCardTheme();
  return <View testID={testID} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>{children}</View>;
}

export function FormCardHeader({ icon, title, meta, actions, testID }: {
  icon: ReactNode; title: string; meta?: ReactNode; actions?: ReactNode; testID?: string;
}) {
  const theme = useFormCardTheme();
  return <View style={[styles.headerSurface, { borderBottomColor: theme.border }]} testID={testID}>
    <LinearGradient colors={theme.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.header}>
      <View style={styles.headerTitle}>
        <View style={[styles.headerIcon, { backgroundColor: theme.control, borderColor: theme.border }]}>{icon}</View>
        <View style={styles.titleBlock}>
          <FormText kind="heading" color={theme.ink} accessibilityRole="header" numberOfLines={1}>{title}</FormText>
          {typeof meta === "string" ? <FormText kind="meta" color={theme.secondary} numberOfLines={2}>{meta}</FormText> : meta}
        </View>
      </View>
      {actions ? <View style={styles.headerActions}>{actions}</View> : null}
    </LinearGradient>
  </View>;
}

/** The neutral band under a header (Agenda's week row): search, filters, stats, tabs. */
export function FormCardStrip({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useFormCardTheme();
  return <View style={[styles.strip, { backgroundColor: theme.neutral, borderBottomColor: theme.border }, style]}>{children}</View>;
}

/** The bottom band of a card (actions like Publish), mirroring the neutral strip. */
export function FormCardFooter({ children }: { children: ReactNode }) {
  const theme = useFormCardTheme();
  return <View style={[styles.footer, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>{children}</View>;
}

/** The brand purple band shared by every Forms screen. */
export function FormScreenBand({ title = "Forms", onBack, testID }: { title?: string; onBack: () => void; testID?: string }) {
  const theme = useFormCardTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [height, setHeight] = useState(0);
  return <>
    {focused ? <StatusBar style="light" /> : null}
    <View onLayout={(event) => setHeight(Math.round(event.nativeEvent.layout.height))}>
      <AppHeaderBand height={height || appTabHeaderHeight(insets.top, true)} pageColor={theme.surface} />
      <AppTabHeader
        topInset={insets.top}
        title={title}
        tone="brand"
        transparent
        testID={testID}
        leftAction={<View style={styles.lead}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} testID="forms-back" style={styles.back}>
            <ArrowLeft size={21} color="#FFFFFF" />
          </Pressable>
          <AlenioHeaderBrand tone="dark" />
        </View>}
      />
    </View>
  </>;
}

export const formCardChrome = overviewChrome;

const styles = StyleSheet.create({
  card: {
    ...elevation.card,
    borderRadius: overviewChrome.cardRadius,
    overflow: "hidden",
  },
  headerSurface: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: overviewChrome.cardRadius,
    borderTopRightRadius: overviewChrome.cardRadius,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: overviewChrome.headerPadH,
    paddingVertical: overviewChrome.headerPadV,
  },
  headerTitle: { flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0, gap: 8 },
  headerIcon: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: overviewChrome.cardBorderWidth,
  },
  titleBlock: { flex: 1, minWidth: 0 },
  headerActions: { flexDirection: "row", alignItems: "center", flexShrink: 0, gap: 8 },
  lead: { flexDirection: "row", alignItems: "center", gap: 4 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  footer: { paddingHorizontal: overviewChrome.headerPadH + 2, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  strip: {
    paddingHorizontal: overviewChrome.headerPadH,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
