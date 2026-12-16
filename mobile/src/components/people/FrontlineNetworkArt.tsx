import { useId } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

const ART_WIDTH = 320;
const ART_HEIGHT = 180;
const LOGO_SIZE = 42;
const PORTRAIT_SIZE = 48;
const ALENIO_ICON = require("@/assets/alenio-icon.png");

const PORTRAITS = [
  { label: "Quick service", x: 75, y: 35, labelY: 75, source: require("@/assets/frontline/quick-service.jpg") },
  { label: "Retail", x: 245, y: 35, labelY: 75, source: require("@/assets/frontline/retail.jpg") },
  { label: "Warehouse", x: 75, y: 129, labelY: 171, source: require("@/assets/frontline/warehouse.jpg") },
  { label: "Grocery", x: 245, y: 129, labelY: 171, source: require("@/assets/frontline/grocery.jpg") },
];

export function FrontlineNetworkArt() {
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const coreId = `frontline-core-${instanceId}`;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="The Alenio logo connects portraits of four frontline workers: a quick-service crew member, a retail associate, a warehouse teammate, and a grocery associate."
      style={styles.frame}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        <Svg width="100%" height="100%" viewBox={`0 0 ${ART_WIDTH} ${ART_HEIGHT}`}>
          <Defs>
            <LinearGradient id={coreId} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#fff" />
              <Stop offset="100%" stopColor="#f1e6ff" />
            </LinearGradient>
          </Defs>

          <Ellipse cx={160} cy={88} rx={105} ry={55} fill="#f1e8fe" />
          <Path
            d="M160 88 75 35M160 88 245 35M160 88 75 129M160 88 245 129"
            fill="none"
            stroke="#a678ec"
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray={[1, 5]}
          />
          <Rect x={129} y={57} width={62} height={62} rx={17} fill={`url(#${coreId})`} stroke="#e0cff9" />

          <G fill="#5b4b72" fontSize={12} fontWeight={650} textAnchor="middle">
            {PORTRAITS.map(({ label, x, y, labelY }) => (
              <G key={label}>
                <Circle cx={x} cy={y} r={PORTRAIT_SIZE / 2 + 2} fill="#fff" />
                <SvgText x={x} y={labelY}>{label}</SvgText>
              </G>
            ))}
          </G>
        </Svg>
        {PORTRAITS.map(({ label, x, y, source }) => (
          <Image
            key={label}
            source={source}
            resizeMode="cover"
            style={[
              styles.portrait,
              {
                left: `${((x - PORTRAIT_SIZE / 2) / ART_WIDTH) * 100}%`,
                top: `${((y - PORTRAIT_SIZE / 2) / ART_HEIGHT) * 100}%`,
              },
            ]}
          />
        ))}
        <Image source={ALENIO_ICON} resizeMode="contain" style={styles.logo} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    maxWidth: 330,
    aspectRatio: ART_WIDTH / ART_HEIGHT,
    alignSelf: "center",
  },
  // Match the SVG coordinates so the images scale with the surrounding art.
  portrait: {
    position: "absolute",
    width: `${(PORTRAIT_SIZE / ART_WIDTH) * 100}%`,
    height: `${(PORTRAIT_SIZE / ART_HEIGHT) * 100}%`,
    borderRadius: PORTRAIT_SIZE,
  },
  logo: {
    position: "absolute",
    left: `${(139 / ART_WIDTH) * 100}%`,
    top: `${(67 / ART_HEIGHT) * 100}%`,
    width: `${(LOGO_SIZE / ART_WIDTH) * 100}%`,
    height: `${(LOGO_SIZE / ART_HEIGHT) * 100}%`,
  },
});
