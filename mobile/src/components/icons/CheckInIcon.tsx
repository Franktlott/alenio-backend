import Svg, { Circle, G, Path } from "react-native-svg";

type Props = {
  size?: number;
  color?: string;
  strokeWidth?: number;
};

/**
 * Check-in mark: two people with a three-dot speech bubble.
 * Stroke widths use Lucide's 24-unit scale.
 */
export function CheckInIcon({
  size = 24,
  color = "#0F172A",
  strokeWidth = 1.5,
}: Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <G
        fill="none"
        stroke={color}
        strokeWidth={(strokeWidth * 40) / 24}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Path d="M13.5 4.5h13a3 3 0 0 1 3 3v5.3a3 3 0 0 1-3 3h-5.4l-4.3 3.7v-3.7h-3.3a3 3 0 0 1-3-3V7.5a3 3 0 0 1 3-3Z" />
        <Circle cx={10} cy={23} r={4.2} />
        <Circle cx={30} cy={23} r={4.2} />
        <Path d="M2.5 35.5c.5-5.2 3.3-8.3 7.5-8.3s7 3.1 7.5 8.3m5 0c.5-5.2 3.3-8.3 7.5-8.3s7 3.1 7.5 8.3" />
      </G>
      <Circle cx={16} cy={10} r={0.85} fill={color} />
      <Circle cx={20} cy={10} r={0.85} fill={color} />
      <Circle cx={24} cy={10} r={0.85} fill={color} />
    </Svg>
  );
}
