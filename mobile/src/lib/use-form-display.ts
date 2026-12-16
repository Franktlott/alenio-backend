import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { addHingeChangeListener, getHingeStatus } from "../../modules/alenio-hinge";
import { useAdaptiveLayout } from "./adaptive-layout";
import { isSpannedFormWindow } from "./form-phone-layout";

export function useFormDisplay() {
  const layout = useAdaptiveLayout();
  const [posture, setPosture] = useState(getHingeStatus);
  useEffect(() => {
    const subscription = addHingeChangeListener((event) => setPosture(event.status));
    setPosture(getHingeStatus());
    return () => subscription?.remove();
  }, []);
  const spanned = Platform.OS !== "web" && isSpannedFormWindow(
    layout.width, layout.height, posture, Boolean(layout.systemBarEdge || layout.iconRailEdge),
  );
  return { ...layout, spanned };
}
