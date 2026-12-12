import { StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";
import type {
  StarsJourneyIconKey,
  StarsJourneyStatus,
  StarsMetal,
} from "@/lib/stars";
import { STARS_METAL_PALETTE } from "@/lib/stars";

type Props = {
  metal: StarsMetal;
  iconKey: StarsJourneyIconKey;
  status: StarsJourneyStatus;
  size?: number;
  testID?: string;
};

/**
 * Layered metallic medal — engraved glyph, rim, and soft depth.
 * Locked finishes stay muted metal, not washed-out grey.
 */
export function StarsAchievementEmblem({
  metal,
  iconKey,
  status,
  size = 52,
  testID,
}: Props) {
  const palette = STARS_METAL_PALETTE[metal];
  const locked = status === "locked";
  const earned = status === "completed";
  const rim = locked ? palette.mutedRim : palette.rim;
  const face = locked ? palette.mutedFace : palette.face;
  const shine = locked ? palette.mutedShine : palette.shine;
  const ink = locked ? palette.mutedInk : palette.ink;
  const gid = `${metal}-${status}-${size}`;

  return (
    <View style={[styles.wrap, { width: size, height: size }]} testID={testID}>
      <Svg width={size} height={size} viewBox="0 0 56 56">
        <Defs>
          <LinearGradient id={`rim-${gid}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={shine} />
            <Stop offset="0.55" stopColor={face} />
            <Stop offset="1" stopColor={rim} />
          </LinearGradient>
          <LinearGradient id={`face-${gid}`} x1="0.15" y1="0" x2="0.9" y2="1">
            <Stop offset="0" stopColor={shine} />
            <Stop offset="0.4" stopColor={face} />
            <Stop offset="1" stopColor={rim} />
          </LinearGradient>
          <LinearGradient id={`ribbon-l-${gid}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={face} />
            <Stop offset="1" stopColor={rim} />
          </LinearGradient>
          <LinearGradient id={`ribbon-r-${gid}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={shine} />
            <Stop offset="1" stopColor={face} />
          </LinearGradient>
        </Defs>

        {/* Ribbon tails */}
        <Path
          d="M18 44 L22.5 33.5 L27 44 Z"
          fill={`url(#ribbon-l-${gid})`}
          opacity={locked ? 0.72 : 0.95}
        />
        <Path
          d="M29 44 L33.5 33.5 L38 44 Z"
          fill={`url(#ribbon-r-${gid})`}
          opacity={locked ? 0.65 : 0.9}
        />

        {/* Outer metallic rim */}
        <Circle cx="28" cy="24" r="18.5" fill={`url(#rim-${gid})`} />
        {/* Inner face */}
        <Circle cx="28" cy="24" r="15.2" fill={`url(#face-${gid})`} />
        {/* Engraved ring */}
        <Circle
          cx="28"
          cy="24"
          r="13.4"
          fill="none"
          stroke={rim}
          strokeOpacity={locked ? 0.35 : 0.45}
          strokeWidth="1.1"
        />
        {/* Highlight arc */}
        <Ellipse
          cx="23"
          cy="17.5"
          rx="7.5"
          ry="3.2"
          fill={shine}
          opacity={locked ? 0.22 : earned ? 0.42 : 0.34}
        />
        {/* Inner plate */}
        <Circle
          cx="28"
          cy="24"
          r="11.2"
          fill={face}
          opacity={locked ? 0.55 : 0.35}
        />

        <EmblemGlyph iconKey={iconKey} ink={ink} />
      </Svg>
    </View>
  );
}

function EmblemGlyph({
  iconKey,
  ink,
}: {
  iconKey: StarsJourneyIconKey;
  ink: string;
}) {
  if (iconKey === "bolt") {
    return (
      <Path
        d="M31.2 13.8 L21.4 26.4 H27.2 L23.8 34.6 L34.2 21.8 H28.4 Z"
        fill={ink}
      />
    );
  }
  if (iconKey === "mountain") {
    return (
      <Path
        d="M14.8 33.2 L23.4 19.2 L27.2 25.2 L31.6 18.4 L41.2 33.2 Z"
        fill={ink}
      />
    );
  }
  if (iconKey === "trophy") {
    return (
      <Path
        d="M20.2 16.2 H35.8 V19.6 C35.8 23.8 32.6 27.2 28.6 27.8 V30 H32 V33 H24 V30 H27.4 V27.8 C23.4 27.2 20.2 23.8 20.2 19.6 V16.2 Z M18.2 17 V20.2 C18.2 22.4 19.4 24.4 21.2 25.4 C20.6 23.8 20.2 22.1 20.2 20.2 V17 H18.2 Z M37.8 17 H35.8 V20.2 C35.8 22.1 35.4 23.8 34.8 25.4 C36.6 24.4 37.8 22.4 37.8 20.2 V17 Z"
        fill={ink}
      />
    );
  }
  if (iconKey === "impact") {
    return (
      <Path
        d="M28 14.2 L30.2 21.2 H37.4 L31.6 25.4 L33.8 32.6 L28 28.2 L22.2 32.6 L24.4 25.4 L18.6 21.2 H25.8 Z"
        fill={ink}
      />
    );
  }
  if (iconKey === "standard") {
    return (
      <Path
        d="M28 13.5 L31.8 22.2 H41 L34.1 27.8 L37 37 L28 31.2 L19 37 L21.9 27.8 L15 22.2 H24.2 Z"
        fill={ink}
      />
    );
  }
  if (iconKey === "excellence") {
    return (
      <Path
        d="M28 14 L34.8 18.2 V26.2 L28 30.4 L21.2 26.2 V18.2 Z M28 18.2 L24.4 20.4 V24.2 L28 26.4 L31.6 24.2 V20.4 Z"
        fill={ink}
      />
    );
  }
  if (iconKey === "leader") {
    return (
      <Path
        d="M20 33.2 L28 14.5 L36 33.2 H31.6 L28 24.8 L24.4 33.2 Z"
        fill={ink}
      />
    );
  }
  if (iconKey === "legacy") {
    return (
      <Path
        d="M17.5 31.5 L28 15.2 L38.5 31.5 H33.2 L28 23.4 L22.8 31.5 Z M22 33.5 H34 V35.8 H22 Z"
        fill={ink}
      />
    );
  }
  if (iconKey === "legend") {
    return (
      <Path
        d="M28 13.8 L30.4 20.6 H37.6 L31.8 24.8 L34.2 31.8 L28 27.4 L21.8 31.8 L24.2 24.8 L18.4 20.6 H25.6 Z M22.5 34 H33.5 V36.2 H22.5 Z"
        fill={ink}
      />
    );
  }
  return (
    <Path
      d="M28 13.6 L30.8 20.8 L38.6 21.6 L32.8 26.8 L34.6 34.4 L28 30.6 L21.4 34.4 L23.2 26.8 L17.4 21.6 L25.2 20.8 Z"
      fill={ink}
    />
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
});
