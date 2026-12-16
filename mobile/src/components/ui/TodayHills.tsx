import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

export const TODAY_HILLS_HEIGHT = 72;

/** Decorative lavender hills anchored to the bottom of a Today card. */
export function TodayHills({ height = TODAY_HILLS_HEIGHT, radius = 19 }: { height?: number; radius?: number }) {
  return (
    <View pointerEvents="none" style={[styles.hills, { height, borderBottomLeftRadius: radius, borderBottomRightRadius: radius }]}>
      <Svg width="100%" height="100%" viewBox="0 0 360 90" preserveAspectRatio="none">
        <Path
          d="M0 58 C40 46 70 70 120 62 C170 54 200 28 250 34 C300 40 330 58 360 48 L360 90 L0 90 Z"
          fill="#E7E0FF"
          opacity={0.85}
        />
        <Path
          d="M0 72 C50 60 90 78 150 70 C210 62 250 48 300 56 C330 62 348 68 360 64 L360 90 L0 90 Z"
          fill="#D9CFFF"
          opacity={0.7}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  hills: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
  },
});
