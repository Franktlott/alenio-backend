import { useMutation } from "@tanstack/react-query";
import { CameraView, useCameraPermissions, type BarcodeSettings } from "expo-camera";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  AudioLines, Camera, Check, ChevronRight, Download, File, ImageIcon, MapPin, Mic, ScanBarcode, Signature, Video,
} from "lucide-react-native";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, AppState, Image, Modal, Platform, Pressable, StyleSheet, View, useColorScheme,
  type GestureResponderEvent, type LayoutChangeEvent, type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Polyline } from "react-native-svg";
import { AppText, Button } from "@/components/ui";
import { workspaceColorsFor, type WorkspaceColors } from "@/components/workspace/workspace-colors";
import { loadExpoAudio, type ExpoAudioApi } from "@/lib/expo-audio-module";
import { useFormScrollLock } from "./form-scroll-lock";
import { FieldTrigger, fieldPresentation } from "./FormFieldPresentation";
import {
  captureFormLocation, deleteCaptureFile, loadFormAsset, pickFormAttachment, recordingAttachment,
  saveFormAsset, uploadFormAttachment, type AttachmentAnswer, type AttachmentType,
  type Coordinates, type LocalFormAsset, type PickedAttachment,
} from "./FormCaptureIO";

type Point = { x: number; y: number };
type Strokes = Point[][];

export type FormCaptureValue = string | Coordinates | AttachmentAnswer | Strokes;
type CaptureType = "scanner" | "location" | "signature" | AttachmentType;
type FieldProps = {
  teamId: string;
  fieldId: string;
  type: CaptureType;
  value: unknown;
  onChange: (value: FormCaptureValue) => void;
  onBusyChange?: (busy: boolean) => void;
  preview?: boolean;
  disabled?: boolean;
};
type FieldContext = FieldProps & { id: string; theme: WorkspaceColors };

const barcodeSettings: BarcodeSettings = {
  barcodeTypes: ["qr", "ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93",
    "itf14", "datamatrix", "pdf417", "aztec", "codabar"],
};
const webPadStyle: ViewStyle & { touchAction: "none" } = { touchAction: "none" };

const config = {
  scanner: { icon: ScanBarcode, label: "Barcode", hint: "Scan a barcode or QR code." },
  location: { icon: MapPin, label: "Location", hint: "Use your device’s current location." },
  signature: { icon: Signature, label: "Signature", hint: "Draw your signature in the box." },
  file: { icon: File, label: "File", hint: "Choose a file up to 10 MB." },
  image: { icon: ImageIcon, label: "Image", hint: "Add an image up to 10 MB." },
  video: { icon: Video, label: "Video", hint: "Add a video up to 10 MB." },
  audio: { icon: AudioLines, label: "Audio", hint: "Record or choose audio up to 10 MB." },
} as const;

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;
}

function asAttachment(value: unknown): AttachmentAnswer | undefined {
  const answer = asRecord(value);
  if (typeof answer?.assetId === "string" && answer.assetId && typeof answer.name === "string") {
    return { assetId: answer.assetId, name: answer.name };
  }
}

function asCoordinates(value: unknown): Coordinates | undefined {
  const coordinates = asRecord(value);
  const { latitude, longitude } = coordinates ?? {};
  if (typeof latitude === "number" && Math.abs(latitude) <= 90 &&
      typeof longitude === "number" && Math.abs(longitude) <= 180) {
    return { latitude, longitude };
  }
}

function isPoint(value: unknown): value is Point {
  const point = asRecord(value);
  return typeof point?.x === "number" && point.x >= 0 && point.x <= 1 &&
    typeof point.y === "number" && point.y >= 0 && point.y <= 1;
}

function asStrokes(value: unknown): Strokes {
  return Array.isArray(value)
    ? value.filter(Array.isArray).map((stroke) => stroke.filter(isPoint)).filter((stroke) => stroke.length > 0)
    : [];
}

function useCaptureTask() {
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const { mutateAsync } = useMutation({
    mutationFn: (job: () => Promise<void>) => job(),
    networkMode: "always",
    gcTime: 0,
  });
  useLayoutEffect(() => () => { current.current?.abort(); }, []);

  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setBusy(false);
    setError(null);
  }, []);

  const run = useCallback((job: (signal: AbortSignal) => Promise<void>) => {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setError(null);
    setBusy(true);
    void mutateAsync(async () => {
      if (!controller.signal.aborted) await job(controller.signal);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error && reason.message ? reason.message : "Something went wrong. Please try again.");
      }
    }).finally(() => {
      if (current.current === controller && !controller.signal.aborted) {
        current.current = null;
        setBusy(false);
      }
    });
  }, [mutateAsync]);
  return { busy, error, cancel, run };
}

function useReportCaptureBusy(busy: boolean, onBusyChange?: FieldProps["onBusyChange"]) {
  const callback = useRef(onBusyChange);
  const subscribed = !!onBusyChange;
  useLayoutEffect(() => {
    if (!onBusyChange) callback.current?.(false);
    callback.current = onBusyChange;
  }, [onBusyChange]);
  // Parents may pass a new inline callback on each render. Report state
  // transitions without treating a callback identity change as a transition.
  useLayoutEffect(() => {
    if (subscribed) callback.current?.(busy);
  }, [busy, subscribed]);
  useLayoutEffect(() => () => { callback.current?.(false); }, []);
}

function Action({ id, label, theme, onPress, disabled, subdued, icon }: {
  id: string;
  label: string;
  theme: WorkspaceColors;
  onPress: () => void;
  disabled?: boolean;
  subdued?: boolean;
  icon?: ReactNode;
}) {
  return (
    <Button
      testID={id}
      accessibilityLabel={label}
      size="md"
      variant="ghost"
      disabled={disabled}
      onPress={onPress}
      icon={icon}
      style={{
        backgroundColor: subdued ? theme.control : theme.soft,
        borderWidth: 1, borderColor: theme.border, borderRadius: 10, minHeight: 44, elevation: 0, gap: 6,
      }}
    >
      <AppText variant="supporting" color={subdued ? theme.secondary : theme.ink}>{label}</AppText>
    </Button>
  );
}

function Status({ id, theme, busy, error, label }: {
  id: string; theme: WorkspaceColors; busy?: boolean; error?: string | null; label?: string;
}) {
  if (busy) {
    return (
      <View style={styles.line} testID={`${id}-loading`} accessibilityLiveRegion="polite">
        <ActivityIndicator color={theme.accent} />
        <AppText variant="supporting" color={theme.secondary}>{label ?? "Working…"}</AppText>
      </View>
    );
  }
  return error ? (
    <AppText testID={`${id}-error`} accessibilityRole="alert" accessibilityLiveRegion="assertive"
      variant="supporting" color={theme.overdue}>{error}</AppText>
  ) : null;
}

function CaptureModal({ id, title, theme, close, children }: {
  id: string; title: string; theme: WorkspaceColors; close: () => void; children: ReactNode;
}) {
  return (
    <Modal visible onRequestClose={close} animationType="slide" presentationStyle="fullScreen">
      <SafeAreaView testID={id} style={[styles.modal, { backgroundColor: theme.surface }]}>
        <View style={styles.modalHeader}>
          <AppText accessibilityRole="header" variant="sectionTitle" color={theme.ink}
            style={styles.flex} numberOfLines={2}>{title}</AppText>
          <Action id={`${id}-close`} label="Close" theme={theme} onPress={close} subdued />
        </View>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

export function FormCaptureField(props: FieldProps) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const id = `form-capture-${props.fieldId}`;
  return <CaptureField key={JSON.stringify([props.teamId, props.fieldId, props.type, props.preview, props.disabled])}
    {...props} theme={theme} id={id} />;
}

function CaptureField(props: FieldContext) {
  const { type, theme, id, preview } = props;
  const { icon: Icon, label } = config[type];
  return (
    <View testID={id} style={styles.capture}>
      {preview && type !== "signature" ? (
        <View style={[fieldPresentation.frame, fieldPresentation.row,
          type !== "location" && type !== "scanner" && styles.dashed,
          { borderColor: theme.border, backgroundColor: theme.neutral }]}>
          <Icon size={19} color={theme.accent} />
          <AppText style={fieldPresentation.grow} variant="supporting" color={theme.muted}>
            {`${label} capture is available in the live form.`}
          </AppText>
        </View>
      ) : type === "scanner" ? <ScannerField {...props} />
        : type === "location" ? <LocationField {...props} />
        : type === "signature" ? <SignatureField {...props} />
        : <AttachmentField {...props} type={type} />}
    </View>
  );
}

function ScannerField({ id, theme, disabled, value, onChange }: FieldContext) {
  const [permission, requestPermission] = useCameraPermissions();
  const [open, setOpen] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const consumed = useRef<boolean>(false);
  const task = useCaptureTask();
  const code = typeof value === "string" ? value : "";

  const close = useCallback(() => {
    consumed.current = true;
    setOpen(false);
    setCameraError(null);
    setScanError(null);
  }, []);

  useEffect(() => {
    if (!open) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") close();
    });
    return () => sub.remove();
  }, [close, open]);

  return (
    <>
      {code ? (
        <View style={[fieldPresentation.frame, fieldPresentation.row, { borderColor: theme.border, backgroundColor: theme.neutral }]}>
          <ScanBarcode size={19} color={theme.accent} />
          <AppText style={fieldPresentation.grow} testID={`${id}-value`} selectable color={theme.ink}>{code}</AppText>
        </View>
      ) : null}
      <View style={styles.actions}>
        <Action id={`${id}-scan`} label={code ? "Scan again" : "Scan barcode"} theme={theme} disabled={disabled || task.busy}
          icon={<ScanBarcode size={17} color={theme.accent} />}
          onPress={() => task.run(async (signal) => {
            const next = permission?.granted ? permission : await requestPermission();
            if (signal.aborted) return;
            if (!next.granted) {
              throw new Error(next.canAskAgain ? "Camera access is needed to scan a barcode." : "Allow camera access in Settings and try again.");
            }
            consumed.current = false;
            setOpen(true);
          })} />
        {code ? <Action id={`${id}-clear`} label="Clear barcode" theme={theme} disabled={disabled || task.busy}
          onPress={() => { task.cancel(); onChange(""); }} subdued /> : null}
      </View>
      <Status id={id} theme={theme} busy={task.busy} error={task.error} label="Checking camera access…" />
      {open ? (
        <CaptureModal id={`${id}-scanner`} title="Scan a barcode" theme={theme} close={close}>
          {cameraError ? (
            <>
              <Status id={`${id}-scanner`} theme={theme} error={cameraError} />
              <Action id={`${id}-retry-camera`} label="Retry camera" theme={theme} onPress={() => setCameraError(null)} />
            </>
          ) : (
            <>
              <AppText variant="supporting" color={theme.muted}>Hold the barcode or QR code inside the frame.</AppText>
              <View style={styles.camera}>
                <CameraView
                  testID={`${id}-camera`}
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={barcodeSettings}
                  onMountError={() => setCameraError("The camera couldn’t start. Close any other camera app and retry.")}
                  onBarcodeScanned={({ data }) => {
                    if (consumed.current || !data.trim()) return;
                    if (data.length > 1_000) {
                      setScanError("This barcode contains too much text. Try a different code.");
                      return;
                    }
                    close();
                    onChange(data);
                  }}
                />
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.frameCenter]}>
                  <View style={[styles.scanFrame, { borderColor: theme.surface }]} />
                </View>
              </View>
              <Status id={`${id}-scan`} theme={theme} error={scanError} />
            </>
          )}
        </CaptureModal>
      ) : null}
    </>
  );
}

function LocationField({ id, theme, disabled, value, onChange, onBusyChange }: FieldContext) {
  const coordinates = asCoordinates(value);
  const task = useCaptureTask();
  useReportCaptureBusy(task.busy, onBusyChange);
  const locate = () => task.run(async (signal) => {
    const result = await captureFormLocation(signal);
    if (result && !signal.aborted) onChange(result);
  });
  return (
    <>
      {coordinates ? (
        <View style={[fieldPresentation.frame, fieldPresentation.row, styles.location, { borderColor: theme.border, backgroundColor: theme.control }]}>
          <MapPin size={19} color={theme.accent} />
          <AppText testID={`${id}-value`} selectable style={fieldPresentation.grow} color={theme.ink}>
            {coordinates.latitude.toFixed(5)}, {coordinates.longitude.toFixed(5)}
          </AppText>
          <Button testID={`${id}-locate`} accessibilityLabel="Update location" label="Update" size="sm"
            variant="ghost" onPress={locate} disabled={disabled || task.busy} style={styles.locationAction} />
        </View>
      ) : (
        <FieldTrigger testID={`${id}-locate`} label="Use current location" text="Use current location"
          leading={<MapPin size={19} color={theme.accent} />} trailing={<ChevronRight size={17} color={theme.secondary} />}
          theme={theme} disabled={disabled || task.busy} onPress={locate} />
      )}
      {task.busy || coordinates ? (
        <View style={styles.actions}>
          {task.busy ? <Action id={`${id}-cancel`} label="Cancel" theme={theme} onPress={task.cancel} subdued /> : null}
          {coordinates ? <Action id={`${id}-clear`} label="Clear location" theme={theme} disabled={disabled || task.busy}
            onPress={() => { task.cancel(); onChange(""); }} subdued /> : null}
        </View>
      ) : null}
      <Status id={id} theme={theme} busy={task.busy} error={task.error} label="Finding your location…" />
    </>
  );
}

function SignatureField({ id, theme, disabled, value, onChange }: FieldContext) {
  const strokes = asStrokes(value);
  const size = useRef({ width: 0, height: 0 });
  const currentStroke = useRef<Point[] | null>(null);
  const [draft, setDraft] = useState<Point[]>([]);
  // Confirmation finishes editing; drawn strokes still save as they are added.
  const [confirmedValue, setConfirmedValue] = useState<unknown>(undefined);
  const confirmed = strokes.length > 0 && confirmedValue === value;
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  // Match the answer validator so a long drawing remains submittable.
  const pointLimit = Math.min(5_000, 10_000 - strokes.reduce((total, stroke) => total + stroke.length, 0));
  const atLimit = strokes.length >= 100 || pointLimit <= 0;
  const editable = !disabled && !atLimit && !confirmed;
  const lockScroll = useFormScrollLock();

  function append(event: GestureResponderEvent) {
    const { width, height } = size.current;
    const { locationX, locationY } = event.nativeEvent;
    const current = currentStroke.current;
    if (!current || current.length >= pointLimit || !width || !height ||
        !Number.isFinite(locationX) || !Number.isFinite(locationY)) return;
    const x = Math.max(0, Math.min(1, locationX / width));
    const y = Math.max(0, Math.min(1, locationY / height));
    const last = current[current.length - 1];
    if (last && Math.hypot((last.x - x) * width, (last.y - y) * height) < 1) return;
    current.push({ x, y });
    setDraft([...current]);
  }

  function end(event?: GestureResponderEvent) {
    if (event) append(event);
    const stroke = currentStroke.current;
    currentStroke.current = null;
    lockScroll(false);
    setDraft([]);
    if (event && stroke?.length) onChange([...strokes, stroke]);
  }

  function layout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    size.current = { width, height };
    setDimensions({ width, height });
  }

  return (
    <>
      <View style={[styles.signature, !confirmed && styles.dashed, { borderColor: confirmed ? theme.accent : theme.track, backgroundColor: theme.control }]}>
        <View testID={`${id}-pad`} accessibilityLabel={confirmed ? "Signature confirmed" : strokes.length ? "Signature drawn" : "Empty signature drawing area"}
          accessibilityHint={editable ? "Draw with your finger in this area." : undefined}
          accessibilityState={{ disabled: !editable }}
          accessible onLayout={layout}
          style={[styles.pad, Platform.OS === "web" && editable ? webPadStyle : null]}
          onTouchStart={() => { if (editable) lockScroll(true); }}
          onTouchEnd={() => lockScroll(false)}
          onTouchCancel={() => lockScroll(false)}
          onStartShouldSetResponder={() => editable}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(event) => { currentStroke.current = []; append(event); }}
          onResponderMove={append}
          onResponderRelease={end}
          onResponderTerminate={() => end()}>
          {!strokes.length && !draft.length ? (
            <View pointerEvents="none" style={styles.padHint}>
              <Signature size={23} color={theme.accent} />
              <AppText variant="supporting" color={theme.muted}>Sign here</AppText>
            </View>
          ) : null}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={dimensions.width} height={dimensions.height}>
              {[...strokes, draft].map((stroke, index) => {
                const first = stroke[0];
                if (!first) return null;
                return stroke.length === 1
                  ? <Circle key={index} cx={first.x * dimensions.width} cy={first.y * dimensions.height} r={1.4} fill={theme.ink} />
                  : <Polyline key={index}
                      points={stroke.map(({ x, y }) => `${x * dimensions.width},${y * dimensions.height}`).join(" ")}
                      stroke={theme.ink} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
              })}
            </Svg>
          </View>
        </View>
      </View>
      {confirmed ? (
        <View style={styles.line} accessibilityLiveRegion="polite" testID={`${id}-confirmed`}>
          <Check size={16} color={theme.successInk} />
          <AppText variant="supporting" color={theme.successInk}>Signature confirmed</AppText>
        </View>
      ) : null}
      {atLimit && !disabled && !confirmed ? (
        <AppText testID={`${id}-stroke-limit`} variant="supporting" color={theme.muted}>
          Signature limit reached. Undo a stroke or clear the signature to draw again.
        </AppText>
      ) : null}
      <View style={styles.actions}>
        {confirmed ? <Action id={`${id}-edit`} label="Edit signature" theme={theme} onPress={() => setConfirmedValue(undefined)} disabled={disabled} subdued /> :
          <Action id={`${id}-undo`} label="Undo stroke" theme={theme}
            onPress={() => onChange(strokes.length > 1 ? strokes.slice(0, -1) : "")}
            disabled={disabled || !strokes.length} subdued />}
        <Action id={`${id}-clear`} label="Clear signature" theme={theme}
          onPress={() => { setConfirmedValue(undefined); onChange(""); }}
          disabled={disabled || !strokes.length} subdued />
        {!confirmed ? <Action id={`${id}-confirm`} label="Confirm signature" theme={theme}
          onPress={() => setConfirmedValue(value)} disabled={disabled || !strokes.length} /> : null}
      </View>
    </>
  );
}

function AttachmentField({ id, theme, disabled, value, onChange, onBusyChange, teamId, type }: FieldContext & { type: AttachmentType }) {
  const attachment = asAttachment(value);
  const [showRecorder, setShowRecorder] = useState<boolean>(false);
  const [pendingName, setPendingName] = useState<string | null>(null);
  const candidate = useRef<PickedAttachment | null>(null);
  const task = useCaptureTask();
  const audio = type === "audio" ? loadExpoAudio() : null;
  const hasCandidate = pendingName !== null;
  const { icon: Icon, hint } = config[type];
  const pickLabel = `${attachment ? "Replace" : "Choose"} ${type === "image" ? "image" : type}`;
  useReportCaptureBusy(task.busy || hasCandidate || showRecorder, onBusyChange);

  useEffect(() => () => { candidate.current?.dispose?.(); }, []);

  function replaceCandidate(file: PickedAttachment | null) {
    if (candidate.current !== file) candidate.current?.dispose?.();
    candidate.current = file;
    setPendingName(file?.name ?? null);
  }

  async function upload(signal: AbortSignal, file: PickedAttachment) {
    const saved = await uploadFormAttachment(teamId, type, file, () => !signal.aborted);
    if (!saved || signal.aborted) return;
    replaceCandidate(null);
    onChange(saved);
  }

  function pick(camera: boolean) {
    task.run(async (signal) => {
      const file = await pickFormAttachment(type, camera, () => !signal.aborted);
      if (signal.aborted) {
        file?.dispose?.();
        return;
      }
      if (!file) return;
      replaceCandidate(file);
      await upload(signal, file);
    });
  }

  return (
    <>
      {attachment ? <FormAttachmentView teamId={teamId} {...attachment} type={type} /> : null}
      <Pressable
        testID={`${id}-pick`} accessibilityRole="button" accessibilityLabel={pickLabel} accessibilityHint={hint}
        accessibilityState={{ disabled: Boolean(disabled || task.busy) }} disabled={disabled || task.busy}
        onPress={() => pick(false)}
        style={[fieldPresentation.frame, fieldPresentation.row, styles.upload, styles.dashed,
          { borderColor: theme.track, backgroundColor: theme.neutral }, (disabled || task.busy) && fieldPresentation.disabled]}
      >
        <View style={[styles.iconTile, { backgroundColor: theme.soft }]}><Icon size={20} color={theme.accent} /></View>
        <View style={fieldPresentation.grow}>
          <AppText variant="rowTitle" color={theme.ink}>{pickLabel}</AppText>
          <AppText variant="meta" color={theme.secondary}>Up to 10 MB</AppText>
        </View>
        <ChevronRight size={17} color={theme.secondary} />
      </Pressable>
      {(type === "image" && Platform.OS !== "web") || audio || task.busy || hasCandidate || attachment ? (
        <View style={styles.actions}>
          {type === "image" && Platform.OS !== "web" ? (
            <Action id={`${id}-take-photo`} label="Take photo" theme={theme} disabled={disabled || task.busy}
              onPress={() => pick(true)} icon={<Camera size={16} color={theme.accent} />} subdued />
          ) : null}
          {audio ? (
            <Action id={`${id}-record`} label="Record audio" theme={theme} disabled={disabled || task.busy}
              onPress={() => setShowRecorder(true)} icon={<Mic size={16} color={theme.accent} />} subdued />
          ) : null}
          {task.busy || hasCandidate ? (
            <Action id={`${id}-cancel`} label={task.busy ? "Cancel" : "Discard pending attachment"} theme={theme}
              onPress={() => { task.cancel(); replaceCandidate(null); }} subdued />
          ) : null}
          {attachment ? (
            <Action id={`${id}-clear`} label="Remove attachment" theme={theme} disabled={disabled || task.busy}
              onPress={() => { task.cancel(); replaceCandidate(null); onChange(""); }} subdued />
          ) : null}
        </View>
      ) : null}
      {hasCandidate && !task.busy ? (
        <Action id={`${id}-retry-upload`} label="Retry upload" theme={theme} disabled={disabled}
          onPress={() => task.run(async (signal) => {
            if (candidate.current) await upload(signal, candidate.current);
          })} />
      ) : null}
      {type === "audio" && !audio ? (
        <AppText variant="supporting" color={theme.muted}>
          This device can attach existing audio files, but recording is unavailable.
        </AppText>
      ) : null}
      <Status id={id} theme={theme} busy={task.busy} error={task.error}
        label={pendingName ? `Uploading ${pendingName}…` : "Waiting for a file…"} />
      {showRecorder && audio ? (
        <AudioRecorder audio={audio} id={`${id}-recorder`} theme={theme} close={() => setShowRecorder(false)}
          attach={(file) => {
            setShowRecorder(false);
            replaceCandidate(file);
            task.run((signal) => upload(signal, file));
          }} />
      ) : null}
    </>
  );
}

function AudioRecorder({ audio, id, theme, close, attach }: {
  audio: ExpoAudioApi; id: string; theme: WorkspaceColors;
  close: () => void; attach: (file: PickedAttachment) => void;
}) {
  const recorder = audio.useAudioRecorder(audio.RecordingPresets.HIGH_QUALITY);
  const status = audio.useAudioRecorderState(recorder, 300);
  const { run, cancel, busy, error } = useCaptureTask();
  const [recording, setRecording] = useState<boolean>(false);
  const session = useRef({ mode: false, started: false, stopping: false });

  const relinquishMode = useCallback(async () => {
    if (!session.current.mode) return;
    session.current.mode = false;
    await audio.setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
  }, [audio]);

  const stop = useCallback(async (keep: boolean) => {
    if (!session.current.started || session.current.stopping) return;
    session.current.stopping = true;
    const preparedUri = recorder.uri;
    let retained = false;
    try {
      await recorder.stop();
      if (keep) {
        const uri = recorder.uri ?? preparedUri;
        retained = !!uri;
        return uri ?? undefined;
      }
    } finally {
      session.current.started = false;
      session.current.stopping = false;
      await relinquishMode();
      if (!retained) {
        const uri = preparedUri ?? (Platform.OS === "web" ? recorder.uri : null);
        if (uri) deleteCaptureFile(uri);
      }
    }
  }, [recorder, relinquishMode]);

  // Schedule cleanup before Expo releases the native recorder in its passive effect.
  useLayoutEffect(() => () => { void stop(false).catch(() => undefined); }, [stop]);

  const finish = useCallback(() => {
    run(async (signal) => {
      try {
        const uri = await stop(true);
        if (signal.aborted) {
          if (uri) deleteCaptureFile(uri);
          return;
        }
        if (!uri) throw new Error("No audio was saved. Try recording again.");
        attach(recordingAttachment(uri));
      } finally {
        if (!signal.aborted) setRecording(false);
      }
    });
  }, [attach, run, stop]);

  const discard = useCallback(() => {
    cancel();
    setRecording(false);
    void stop(false).catch(() => undefined).finally(close);
  }, [cancel, close, stop]);

  useEffect(() => {
    if (!recording) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") discard();
    });
    return () => sub.remove();
  }, [discard, recording]);

  useEffect(() => {
    if (!recording || status.durationMillis < 240_000 || busy) return;
    finish();
  }, [busy, finish, recording, status.durationMillis]);

  function start() {
    run(async (signal) => {
      const permission = await audio.requestRecordingPermissionsAsync();
      if (signal.aborted) return;
      if (!permission.granted) throw new Error("Allow microphone access in Settings to record audio.");
      try {
        await audio.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        session.current.mode = true;
        if (signal.aborted) return;
        await recorder.prepareToRecordAsync();
        if (signal.aborted && Platform.OS !== "web") {
          if (recorder.uri) deleteCaptureFile(recorder.uri);
          return;
        }
        // On web, stopping a prepared MediaRecorder releases its microphone
        // tracks, but MediaRecorder must be started before it can be stopped.
        recorder.record();
        session.current.started = true;
        if (signal.aborted) {
          await stop(false);
          return;
        }
        setRecording(true);
      } finally {
        if (!session.current.started) await relinquishMode();
      }
    });
  }

  const seconds = Math.floor(status.durationMillis / 1000);
  const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <CaptureModal id={id} title="Record audio" theme={theme} close={discard}>
      <AppText variant="supporting" color={theme.muted}>
        Record up to four minutes. Closing this screen discards the recording.
      </AppText>
      {recording ? <AppText testID={`${id}-elapsed`} color={theme.ink}>Recording · {elapsed}</AppText> : null}
      <Action id={`${id}-${recording ? "finish" : "start"}`} theme={theme} disabled={busy}
        label={recording ? "Stop and attach" : "Start recording"} onPress={recording ? finish : start} />
      <Status id={id} theme={theme} busy={busy} error={error} />
    </CaptureModal>
  );
}

type AttachmentViewProps = { teamId: string; assetId: string; name: string; type?: AttachmentType };

export function FormAttachmentView(props: AttachmentViewProps) {
  return <AttachmentView key={JSON.stringify([props.teamId, props.assetId])} {...props} />;
}

function AttachmentView({ teamId, assetId, name, type }: AttachmentViewProps) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const id = `form-attachment-${assetId}`;
  const [open, setOpen] = useState<boolean>(false);
  const [local, setLocal] = useState<LocalFormAsset | null>(null);
  const assetRef = useRef<LocalFormAsset | null>(null);
  const sharing = useRef(new Set<LocalFormAsset>());
  const task = useCaptureTask();
  const save = useCaptureTask();
  const Icon = type ? config[type].icon : File;

  function load() {
    task.run(async (signal) => {
      const asset = await loadFormAsset(teamId, assetId);
      if (signal.aborted) {
        asset.dispose();
        return;
      }
      assetRef.current = asset;
      setLocal(asset);
    });
  }

  useEffect(() => () => {
    if (assetRef.current && !sharing.current.has(assetRef.current)) assetRef.current.dispose();
    assetRef.current = null;
  }, []);

  function close() {
    task.cancel();
    save.cancel();
    if (assetRef.current && !sharing.current.has(assetRef.current)) assetRef.current.dispose();
    assetRef.current = null;
    setLocal(null);
    setOpen(false);
  }

  return (
    <>
      <Pressable testID={`${id}-open`} accessibilityRole="button" accessibilityLabel={`Open attachment ${name}`}
        onPress={() => { setOpen(true); load(); }}
        style={[fieldPresentation.frame, fieldPresentation.row, { backgroundColor: theme.control, borderColor: theme.border }]}>
        <Icon size={18} color={theme.accent} />
        <AppText color={theme.ink} variant="supporting" numberOfLines={2} style={fieldPresentation.grow}>{name}</AppText>
        <ChevronRight size={17} color={theme.secondary} />
      </Pressable>
      {open ? (
        <CaptureModal id={`${id}-viewer`} title={name} theme={theme} close={close}>
          <Status id={id} theme={theme} busy={task.busy} error={task.error} label="Opening attachment…" />
          {task.error ? <Action id={`${id}-retry`} label="Retry" theme={theme} onPress={load} /> : null}
          {local ? (
            <>
              <AssetPreview asset={local} id={id} theme={theme} />
              <Action id={`${id}-save`} label={Platform.OS === "web" ? "Download" : "Save or share"}
                icon={<Download size={16} color={theme.accent} />} theme={theme} disabled={save.busy}
                onPress={() => save.run(async (signal) => {
                  if (signal.aborted) return;
                  sharing.current.add(local);
                  try {
                    await saveFormAsset(local);
                  } finally {
                    sharing.current.delete(local);
                    if (assetRef.current !== local) local.dispose();
                  }
                })} />
              <Status id={`${id}-save`} theme={theme} busy={save.busy} error={save.error} />
            </>
          ) : null}
        </CaptureModal>
      ) : null}
    </>
  );
}

function AssetPreview({ asset, id, theme }: { asset: LocalFormAsset; id: string; theme: WorkspaceColors }) {
  const [failed, setFailed] = useState<boolean>(false);
  if (failed) {
    return <Status id={`${id}-preview`} theme={theme} error="This attachment can’t be previewed. You can still save it." />;
  }
  if (asset.mimeType.startsWith("image/")) {
    return <Image testID={`${id}-image`} accessibilityLabel={asset.name} accessible
      source={{ uri: asset.uri }} style={styles.media} resizeMode="contain" onError={() => setFailed(true)} />;
  }
  if (asset.mimeType.startsWith("video/")) {
    return <AssetVideo uri={asset.uri} id={id} onError={() => setFailed(true)} />;
  }
  const audio = asset.mimeType.startsWith("audio/") ? loadExpoAudio() : null;
  return audio ? <AssetAudio uri={asset.uri} id={id} audio={audio} theme={theme} />
    : <AppText variant="supporting" color={theme.muted}>Save or share this file to open it in another app.</AppText>;
}

function AssetVideo({ uri, id, onError }: { uri: string; id: string; onError: () => void }) {
  const player = useVideoPlayer(uri);
  useEffect(() => {
    if (player.status === "error") onError();
    const subscription = player.addListener("statusChange", ({ status }) => { if (status === "error") onError(); });
    return () => subscription.remove();
  }, [player, onError]);
  return <VideoView testID={`${id}-video`} player={player} nativeControls style={styles.media} />;
}

function AssetAudio({ uri, id, audio, theme }: { uri: string; id: string; audio: ExpoAudioApi; theme: WorkspaceColors }) {
  const player = audio.useAudioPlayer(uri);
  const status = audio.useAudioPlayerStatus(player);
  return <Action id={`${id}-play`} label={status.playing ? "Pause audio" : "Play audio"} theme={theme}
    onPress={() => {
      if (status.playing) player.pause();
      else if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) {
        void player.seekTo(0).then(() => player.play()).catch(() => undefined);
      } else player.play();
    }} />;
}

const styles = StyleSheet.create({
  capture: { gap: 8 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  upload: { minHeight: 70 },
  dashed: { borderStyle: "dashed" },
  iconTile: { width: 36, height: 36, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  location: { paddingVertical: 0 },
  locationAction: { minHeight: 44 },
  flex: { flex: 1 },
  signature: { borderWidth: 1, borderRadius: 10, overflow: "hidden" },
  pad: { height: 155 },
  padHint: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 6 },
  modal: { flex: 1, paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  modalHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  camera: { flex: 1, borderRadius: 12, overflow: "hidden", backgroundColor: "#111115" },
  frameCenter: { alignItems: "center", justifyContent: "center" },
  scanFrame: { width: "75%", maxWidth: 360, height: "30%", borderRadius: 14, borderWidth: 2 },
  media: { flex: 1, width: "100%", maxHeight: 420 },
});
