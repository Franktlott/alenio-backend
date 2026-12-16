import React, { useState } from "react";
import { Alert, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  HeaderCropSheet,
  type HeaderCropResult,
} from "@/components/profile/HeaderCropSheet";
import {
  cropHeaderPhoto,
  pickHeaderPhoto,
  saveProfileHeaderFile,
  type HeaderPhotoPick,
} from "@/lib/profile-header";
import {
  profileHeaderFrameAspect,
  type HeaderFocusPoint,
} from "@/lib/profile-header-frame";

function headerErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Please try again.";
}

/** Pick a header photo, frame it, and pin the hotspot kept in view across screens. */
export function useHeaderPhotoChooser(options: {
  onSaved: (url: string, focus: HeaderFocusPoint) => Promise<void> | void;
}) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const frameAspect = profileHeaderFrameAspect(window.width, insets.top);
  const [pending, setPending] = useState<HeaderPhotoPick | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    if (busy) return;
    try {
      const photo = await pickHeaderPhoto();
      if (!photo) return;
      setPending(photo);
    } catch (err) {
      Alert.alert("Could not update header", headerErrorMessage(err));
    }
  };

  const useCrop = async (result: HeaderCropResult) => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      const cropped = await cropHeaderPhoto(pending, result.crop);
      const url = await saveProfileHeaderFile(cropped, result.focus);
      setPending(null);
      await options.onSaved(url, result.focus);
    } catch (err) {
      Alert.alert("Could not update header", headerErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const sheet = (
    <HeaderCropSheet
      photo={pending}
      frameAspect={frameAspect}
      busy={busy}
      onCancel={() => {
        if (!busy) setPending(null);
      }}
      onUse={(result) => {
        void useCrop(result);
      }}
    />
  );

  return { choose, busy, sheet, frameAspect };
}
