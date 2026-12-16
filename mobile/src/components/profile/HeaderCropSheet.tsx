import React, { useMemo } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  clampHeaderOffset,
  coverHeaderPlacement,
  HEADER_SIZE_NOTE,
  headerCropRect,
  type HeaderCropRect,
  type HeaderFocusPoint,
} from "@/lib/profile-header-frame";
import { MODAL_SUPPORTED_ORIENTATIONS } from "@/lib/modal-supported-orientations";

const BRAND = "#4361EE";
const PIN = 28;

type HeaderPhoto = {
  uri: string;
  width: number;
  height: number;
};

export type HeaderCropResult = {
  crop: HeaderCropRect;
  focus: HeaderFocusPoint;
};

type Props = {
  photo: HeaderPhoto | null;
  frameAspect: number;
  busy?: boolean;
  onCancel: () => void;
  onUse: (result: HeaderCropResult) => void;
};

export function HeaderCropSheet({
  photo,
  frameAspect,
  busy = false,
  onCancel,
  onUse,
}: Props) {
  return (
    <Modal
      visible={photo != null}
      animationType="slide"
      presentationStyle="fullScreen"
      supportedOrientations={[...MODAL_SUPPORTED_ORIENTATIONS]}
      statusBarTranslucent
      onRequestClose={busy ? undefined : onCancel}
    >
      {photo ? (
        <CropEditor
          key={photo.uri}
          photo={photo}
          frameAspect={frameAspect}
          busy={busy}
          onCancel={onCancel}
          onUse={onUse}
        />
      ) : null}
    </Modal>
  );
}

function CropEditor({
  photo,
  frameAspect,
  busy,
  onCancel,
  onUse,
}: {
  photo: HeaderPhoto;
  frameAspect: number;
  busy: boolean;
  onCancel: () => void;
  onUse: (result: HeaderCropResult) => void;
}) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const frame = useMemo(() => {
    const maxWidth = Math.max(1, window.width - 32);
    const maxHeight = Math.max(120, window.height - insets.top - insets.bottom - 168);
    let width = maxWidth;
    let height = width / frameAspect;
    if (height > maxHeight) {
      height = maxHeight;
      width = height * frameAspect;
    }
    return { width, height };
  }, [frameAspect, insets.bottom, insets.top, window.height, window.width]);
  const initial = useMemo(
    () => coverHeaderPlacement(photo.width, photo.height, frame.width, frame.height),
    [frame.height, frame.width, photo.height, photo.width],
  );
  const offsetX = useSharedValue(initial.offsetX);
  const offsetY = useSharedValue(initial.offsetY);
  const displayWidth = useSharedValue(initial.displayWidth);
  const displayHeight = useSharedValue(initial.displayHeight);
  const savedX = useSharedValue(initial.offsetX);
  const savedY = useSharedValue(initial.offsetY);
  const savedWidth = useSharedValue(initial.displayWidth);
  const savedHeight = useSharedValue(initial.displayHeight);
  const focusX = useSharedValue(0.5);
  const focusY = useSharedValue(0.5);
  const savedFocusX = useSharedValue(0.5);
  const savedFocusY = useSharedValue(0.5);
  const minWidth = initial.displayWidth;

  const pan = Gesture.Pan()
    .onStart(() => {
      savedX.value = offsetX.value;
      savedY.value = offsetY.value;
    })
    .onUpdate((event) => {
      offsetX.value = clampHeaderOffset(
        savedX.value + event.translationX,
        displayWidth.value,
        frame.width,
      );
      offsetY.value = clampHeaderOffset(
        savedY.value + event.translationY,
        displayHeight.value,
        frame.height,
      );
    });

  const pinch = Gesture.Pinch()
    .onStart(() => {
      savedX.value = offsetX.value;
      savedY.value = offsetY.value;
      savedWidth.value = displayWidth.value;
      savedHeight.value = displayHeight.value;
    })
    .onUpdate((event) => {
      const nextWidth = Math.min(
        minWidth * 4,
        Math.max(minWidth, savedWidth.value * event.scale),
      );
      const nextHeight = nextWidth * (photo.height / photo.width);
      const imageX = (event.focalX - savedX.value) / savedWidth.value;
      const imageY = (event.focalY - savedY.value) / savedHeight.value;
      offsetX.value = clampHeaderOffset(
        event.focalX - imageX * nextWidth,
        nextWidth,
        frame.width,
      );
      offsetY.value = clampHeaderOffset(
        event.focalY - imageY * nextHeight,
        nextHeight,
        frame.height,
      );
      displayWidth.value = nextWidth;
      displayHeight.value = nextHeight;
    });

  const pinPan = Gesture.Pan()
    .onStart(() => {
      savedFocusX.value = focusX.value;
      savedFocusY.value = focusY.value;
    })
    .onUpdate((event) => {
      focusX.value = Math.min(
        0.95,
        Math.max(0.05, savedFocusX.value + event.translationX / frame.width),
      );
      focusY.value = Math.min(
        0.95,
        Math.max(0.05, savedFocusY.value + event.translationY / frame.height),
      );
    });

  const imageStyle = useAnimatedStyle(() => ({
    width: displayWidth.value,
    height: displayHeight.value,
    transform: [
      { translateX: offsetX.value },
      { translateY: offsetY.value },
    ],
  }));

  const pinStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: focusX.value * frame.width - PIN / 2 },
      { translateY: focusY.value * frame.height - PIN / 2 },
    ],
  }));

  const usePhoto = () => {
    onUse({
      crop: headerCropRect({
        imageWidth: photo.width,
        imageHeight: photo.height,
        frameWidth: frame.width,
        frameHeight: frame.height,
        offsetX: offsetX.value,
        offsetY: offsetY.value,
        displayWidth: displayWidth.value,
        displayHeight: displayHeight.value,
      }),
      focus: { x: focusX.value, y: focusY.value },
    });
  };

  return (
    <GestureHandlerRootView style={styles.root}>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.title}>Choose your header</Text>
        <Text style={styles.subtitle}>
          Drag and pinch to frame the banner, then drag the pin onto the spot
          that should stay visible on every screen.
        </Text>
      </View>
      <View style={styles.stage}>
        <View style={[styles.frame, { width: frame.width, height: frame.height }]}>
          <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
            <Animated.View style={[styles.photo, imageStyle]}>
              <Image
                source={{ uri: photo.uri }}
                style={StyleSheet.absoluteFill}
                contentFit="fill"
              />
            </Animated.View>
          </GestureDetector>
          <GestureDetector gesture={pinPan}>
            <Animated.View
              style={[styles.pin, pinStyle]}
              accessibilityRole="adjustable"
              accessibilityLabel="Header focus point"
              testID="header-crop-focus-pin"
            >
              <View style={styles.pinRing} />
              <View style={styles.pinDot} />
            </Animated.View>
          </GestureDetector>
        </View>
        <Text style={styles.sizeNote} testID="header-crop-size-note">
          {HEADER_SIZE_NOTE}
        </Text>
      </View>
      <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Pressable
          onPress={onCancel}
          disabled={busy}
          style={styles.cancel}
          accessibilityRole="button"
          testID="header-crop-cancel"
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={usePhoto}
          disabled={busy}
          style={styles.use}
          accessibilityRole="button"
          testID="header-crop-use"
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.useText}>Use photo</Text>
          )}
        </Pressable>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0E1320",
  },
  top: {
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "700",
  },
  subtitle: {
    marginTop: 6,
    color: "rgba(255,255,255,0.72)",
    fontSize: 15,
    lineHeight: 21,
  },
  stage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  frame: {
    overflow: "hidden",
    borderRadius: 18,
    backgroundColor: "#1C2433",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.9)",
  },
  photo: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  pin: {
    position: "absolute",
    left: 0,
    top: 0,
    width: PIN,
    height: PIN,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  pinRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: PIN / 2,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    backgroundColor: "rgba(67,97,238,0.28)",
  },
  pinDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FFFFFF",
  },
  sizeNote: {
    marginTop: 16,
    maxWidth: 420,
    textAlign: "center",
    color: "rgba(255,255,255,0.68)",
    fontSize: 13,
    lineHeight: 18,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  cancel: {
    flex: 1,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  cancelText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  use: {
    flex: 1.4,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND,
  },
  useText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
});
