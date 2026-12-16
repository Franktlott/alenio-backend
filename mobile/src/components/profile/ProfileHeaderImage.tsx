import { Image, type ImageStyle, type StyleProp } from "expo-image";
import {
  headerContentPosition,
  resolveHeaderFocus,
  type HeaderFocusPoint,
} from "@/lib/profile-header-frame";

/** Cover photo that keeps the saved hotspot in view when the frame aspect changes. */
export function ProfileHeaderImage({
  uri,
  focus,
  focusX,
  focusY,
  style,
  testID,
}: {
  uri: string;
  focus?: HeaderFocusPoint | null;
  focusX?: number | null;
  focusY?: number | null;
  style?: StyleProp<ImageStyle>;
  testID?: string;
}) {
  const point = resolveHeaderFocus(focus?.x ?? focusX, focus?.y ?? focusY);
  return (
    <Image
      source={{ uri }}
      style={style}
      contentFit="cover"
      contentPosition={headerContentPosition(point)}
      accessibilityIgnoresInvertColors
      testID={testID}
    />
  );
}
