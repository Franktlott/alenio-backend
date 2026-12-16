import React, { useCallback, useState } from "react";
import { View, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { useFocusEffect } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import { AppTabHeader } from "@/components/AppTabHeader";
import { AppHeaderBand } from "@/components/AppHeaderBand";
import { useAdaptiveLayout } from "@/lib/adaptive-layout";
import { setChromeHeaderBleedHeight } from "@/lib/duo-header-bleed";
import { palette } from "@/theme";

/** Shared curve so Chat / Workspace / Activity / Team / Settings stay consistent. */
export const CURVED_HEADER_OVERLAP = 48;
export const CURVED_SHEET_RADIUS = 16;
export const CURVED_SEARCH_DOCK_HEIGHT = 40;
/** Purple-band tabs span straight across — no rounded sheet corner. */
const BAND_SHEET_RADIUS = 0;

type Props = {
  topInset: number;
  title: string;
  workspaceTitleSelector?: boolean;
  testID?: string;
  headerTestID?: string;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
  showNotifications?: boolean;
  notificationsSize?: "default" | "large";
  hideHeaderTitle?: boolean;
  children: React.ReactNode;
  /** Search field pinned to the top of the sheet, clear of the curve. */
  searchSlot?: React.ReactNode;
  /** Extra nodes rendered outside the curved sheet (modals, absolute overlays). */
  overlays?: React.ReactNode;
  /** Optional centered element straddling the gradient and curved sheet. */
  headerBridge?: React.ReactNode;
  /** Rendered bridge diameter/height, used to center it on the sheet boundary. */
  headerBridgeSize?: number;
  /** Additional gradient depth for screens whose bridge needs title clearance. */
  headerExtraHeight?: number;
  /** Override the shared top radius for a screen-specific flat transition. */
  sheetTopRadius?: number;
  headerTone?: "brand" | "light";
  /** Full-bleed node painted behind the header and sheet (e.g. a hero photo). */
  backdrop?: React.ReactNode;
  /** Header and sheet render transparent so the backdrop shows through. */
  backdropVisible?: boolean;
  /**
   * The website's purple band behind the header, with the warm sheet rising
   * over it. Header icons and the status bar switch to their light versions.
   */
  band?: boolean;
  /** Sheet fill. Band tabs default to the warm page so white cards can lift off it. */
  sheetColor?: string;
  headerTitlePlacement?: "center" | "leading";
  showWorkspaceSubtitle?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * AppTabHeader + white sheet with rounded top corners overlapping the header.
 * Use on main tab screens; keep modals in `overlays` so they sit above the sheet.
 */
export function CurvedTabLayout({
  topInset,
  title,
  workspaceTitleSelector,
  testID,
  headerTestID,
  leftAction,
  rightAction,
  showNotifications,
  notificationsSize,
  hideHeaderTitle,
  children,
  searchSlot,
  overlays,
  headerBridge,
  headerBridgeSize = 84,
  headerExtraHeight = 0,
  sheetTopRadius,
  headerTone = "light",
  backdrop,
  backdropVisible = false,
  band = false,
  sheetColor,
  headerTitlePlacement = "leading",
  showWorkspaceSubtitle = false,
  style,
}: Props) {
  const [headerHeight, setHeaderHeight] = useState(0);
  const {
    sceneInsetLeft,
    sceneInsetRight,
    iconRailEdge,
    showRail,
  } = useAdaptiveLayout();
  useFocusEffect(
    useCallback(() => {
      if (!band) return undefined;
      setStatusBarStyle("light");
      return () => setStatusBarStyle("dark");
    }, [band]),
  );
  const radius = sheetTopRadius ?? (band ? BAND_SHEET_RADIUS : CURVED_SHEET_RADIUS);
  const fill = sheetColor ?? (band ? palette.page : "#FFFFFF");
  const bandHeight = headerHeight > 0 ? headerHeight : topInset + 120;
  // The inset sheet covers the overlap in the content area, but not under
  // the Duo clock. End the paint at the same edge on that exposed side.
  const duoBandCutoff = iconRailEdge
    ? Math.max(1, bandHeight - CURVED_HEADER_OVERLAP)
    : undefined;
  /** Home paints its own band via `backdrop`; keep the sheet clear so white greeting text stays readable. */
  const sheetClear = backdropVisible && !band;
  /**
   * Scenes stay full-bleed so the purple band can paint under Duo glass and
   * the labeled iPad rail. Pad the sheet for rails — except when a tall
   * backdrop band is showing: those screens clear the dock in their content.
   */
  const spanStraight = band || backdropVisible;
  const clearRail = iconRailEdge != null || showRail;
  /**
   * Band headers need the sheet box itself to stop before the rail — padding
   * still paints white under the nav and cuts the purple short. Non-band tabs
   * can keep padding (no purple to protect).
   */
  const sheetInset =
    clearRail && !sheetClear
      ? band
        ? {
            marginLeft: sceneInsetLeft,
            marginRight: sceneInsetRight,
          }
        : {
            paddingLeft: sceneInsetLeft,
            paddingRight: sceneInsetRight,
          }
      : null;

  return (
    <View
      style={[
        styles.screen,
        sheetClear || spanStraight ? styles.screenBleed : null,
        { backgroundColor: sheetClear ? "transparent" : fill },
        style,
      ]}
      testID={testID}
    >
      {band ? (
        <AppHeaderBand
          height={bandHeight}
          visibleHeight={duoBandCutoff}
          pageColor={fill}
        />
      ) : backdrop ? (
        /**
         * Keep the band in a full-bleed layer so sheet rail padding cannot
         * leave a white drop beside the purple on Duo / tablet.
         */
        <View pointerEvents="none" style={styles.backdropLayer}>
          {backdrop}
        </View>
      ) : null}
      <View
        onLayout={(event) => {
          const next = event.nativeEvent.layout.height;
          setHeaderHeight(next);
          // Chrome only — labeled rail must not follow Home’s tall hero band.
          setChromeHeaderBleedHeight(next);
        }}
      >
        <AppTabHeader
          topInset={topInset}
          testID={headerTestID}
          title={title}
          leftAction={leftAction}
          workspaceTitleSelector={workspaceTitleSelector}
          hideCenterContent={hideHeaderTitle}
          overlapPad={CURVED_HEADER_OVERLAP + Math.max(0, headerExtraHeight)}
          rightAction={rightAction}
          showNotifications={showNotifications}
          notificationsSize={notificationsSize}
          tone={band ? "brand" : headerTone}
          transparent={band || backdropVisible}
          titlePlacement={headerTitlePlacement}
          showWorkspaceSubtitle={showWorkspaceSubtitle}
        />
      </View>
      <View style={styles.body}>
        <View
          style={[
            styles.sheet,
            {
              borderTopLeftRadius: radius,
              borderTopRightRadius: radius,
              backgroundColor: sheetClear ? "transparent" : fill,
            },
            sheetInset,
          ]}
        >
          {searchSlot ? <View style={styles.searchDock}>{searchSlot}</View> : null}
          {children}
        </View>
        {headerBridge ? (
          <View
            pointerEvents="box-none"
            style={[
              styles.headerBridge,
              { top: -CURVED_HEADER_OVERLAP - headerBridgeSize / 2 },
            ]}
          >
            {headerBridge}
          </View>
        ) : null}
      </View>
      {overlays}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    position: "relative",
    backgroundColor: "#FFFFFF",
  },
  /** Home's purple band must paint into the Duo status column inset. */
  screenBleed: {
    overflow: "visible",
  },
  backdropLayer: {
    ...StyleSheet.absoluteFill,
    overflow: "visible",
    zIndex: 0,
  },
  body: {
    flex: 1,
    minHeight: 0,
    position: "relative",
  },
  searchDock: {
    height: CURVED_SEARCH_DOCK_HEIGHT,
    marginTop: 12,
    marginHorizontal: 20,
    marginBottom: 6,
  },
  sheet: {
    flex: 1,
    minHeight: 0,
    marginTop: -CURVED_HEADER_OVERLAP,
    zIndex: 1,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  headerBridge: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 2,
    elevation: 2,
    alignItems: "center",
  },
});
