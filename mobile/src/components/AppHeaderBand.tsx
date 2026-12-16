import React, { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, Pattern, RadialGradient, Rect, Stop } from "react-native-svg";
import { useAdaptiveLayout } from "@/lib/adaptive-layout";
import { setDuoHeaderBleedHeight } from "@/lib/duo-header-bleed";
import { gradients, palette } from "@/theme";

type Props = {
  /** Full height of the band, from the top of the screen. */
  height: number;
  /** Optional hard cutoff where an inset sheet starts. */
  visibleHeight?: number;
  /** Colour of the page below the band, painted under the rest of the screen. */
  pageColor?: string;
  /**
   * Kept for call-site compatibility. Mountains are no longer drawn — the band
   * is one continuous purple field with a full left-to-right dot grid.
   */
  showMountain?: boolean;
};

/**
 * Purple header band: one continuous gradient and a full-bleed dot field.
 * Extends under the Duo status column. Remounts when the window width changes
 * so an open Duo does not keep a closed-width SVG cut off mid-screen.
 */
export function AppHeaderBand({
  height,
  visibleHeight,
  pageColor = palette.page,
}: Props) {
  const { width, sceneInsetLeft, sceneInsetRight, iconRailEdge } =
    useAdaptiveLayout();
  const bandHeight = Math.max(1, Math.round(height));
  // Keep the full gradient geometry even when the visible band is clipped.
  const artwork = [styles.artwork, { height: bandHeight + 2 }];
  const paintHeight = visibleHeight ?? bandHeight + 2;
  /**
   * Duo scenes are full-bleed; bleed into the status-column inset so purple
   * runs under the glass. Labeled iPad rails already sit on a full-width
   * scene, so no extra bleed is needed there.
   */
  const bleedLeft = iconRailEdge ? sceneInsetLeft : 0;
  const bleedRight = iconRailEdge ? sceneInsetRight : 0;
  const paintWidth = Math.max(1, Math.round(width + bleedLeft + bleedRight));
  const layoutKey = `${paintWidth}x${bandHeight}:${bleedLeft}:${bleedRight}`;

  useEffect(() => {
    // Next band screen replaces this height; avoid clearing on unmount so the
    // rail / Duo strip does not flash white between tab switches.
    setDuoHeaderBleedHeight(bandHeight);
  }, [bandHeight]);

  const dots = useMemo(
    () => (
      <Svg width={paintWidth} height={bandHeight}>
        <Defs>
          <RadialGradient id={`bandViolet-${layoutKey}`} cx="100%" cy="0%" rx="70%" ry="90%">
            <Stop offset="0" stopColor="#9333ea" stopOpacity="0.28" />
            <Stop offset="1" stopColor="#9333ea" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={`bandCyan-${layoutKey}`} cx="0%" cy="100%" rx="60%" ry="80%">
            <Stop offset="0" stopColor="#22d3ee" stopOpacity="0.12" />
            <Stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
          </RadialGradient>
          <Pattern
            id={`bandDots-${layoutKey}`}
            width="22"
            height="22"
            patternUnits="userSpaceOnUse"
          >
            <Circle cx="1" cy="1" r="1" fill="#fff" fillOpacity="0.08" />
          </Pattern>
        </Defs>
        <Rect
          width={paintWidth}
          height={bandHeight}
          fill={`url(#bandViolet-${layoutKey})`}
        />
        <Rect
          width={paintWidth}
          height={bandHeight}
          fill={`url(#bandCyan-${layoutKey})`}
        />
        <Rect
          width={paintWidth}
          height={bandHeight}
          fill={`url(#bandDots-${layoutKey})`}
        />
      </Svg>
    ),
    [bandHeight, paintWidth, layoutKey],
  );

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.host]}>
      {/**
       * Solid dusk across the full width (including the Duo column) so purple
       * never stops short with a white drop beside the header.
       */}
      <View
        style={[
          styles.bandFill,
          {
            height: paintHeight,
            left: -bleedLeft,
            right: -bleedRight,
          },
        ]}
      />
      <View
        style={[
          styles.pageFill,
          {
            top: visibleHeight ?? bandHeight,
            left: -bleedLeft,
            right: -bleedRight,
            backgroundColor: pageColor,
          },
        ]}
      />
      <View
        key={layoutKey}
        style={[
          styles.band,
          {
            height: paintHeight,
            left: -bleedLeft,
            right: -bleedRight,
          },
        ]}
      >
        <LinearGradient
          key={`grad-${layoutKey}`}
          colors={[...gradients.band]}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={artwork}
        />
        <LinearGradient
          key={`wash-${layoutKey}`}
          colors={[
            "rgba(49,44,71,0.4)",
            "rgba(49,44,71,0.1)",
            "rgba(60,48,97,0.3)",
          ]}
          locations={[0, 0.55, 1]}
          style={artwork}
        />
        <View style={StyleSheet.absoluteFill}>{dots}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    overflow: "visible",
  },
  bandFill: {
    position: "absolute",
    top: 0,
    backgroundColor: palette.dusk,
  },
  pageFill: {
    position: "absolute",
    bottom: 0,
  },
  artwork: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  band: {
    position: "absolute",
    top: 0,
    overflow: "hidden",
    backgroundColor: "transparent",
  },
});
