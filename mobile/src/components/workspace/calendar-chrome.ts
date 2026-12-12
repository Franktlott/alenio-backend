import { StyleSheet } from "react-native";
import { workspaceColorsFor, workspaceSelection } from "./workspace-colors";
import { overviewChrome } from "./workspace-ui";

export function calendarChrome(isDark: boolean) {
  const theme = workspaceColorsFor(isDark);
  return {
    ...theme,
    tile: theme.soft,
    selected: theme.soft,
  };
}

export const calendarSelectionGradient = workspaceSelection.gradient;

export const calendarStyles = StyleSheet.create({
  card: {
    borderRadius: overviewChrome.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
    paddingHorizontal: overviewChrome.headerPadH,
    paddingVertical: overviewChrome.headerPadV,
  },
  attachedHeader: {
    borderRadius: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tile: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  action: {
    minHeight: overviewChrome.touchMin,
    borderRadius: 999,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    flexShrink: 0,
  },
});
