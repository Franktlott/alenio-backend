import * as Crypto from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { api } from "@/lib/api/api";

export type AttachmentType = "file" | "image" | "video" | "audio";
export type AttachmentAnswer = { assetId: string; name: string };
export type Coordinates = { latitude: number; longitude: number };
export type PickedAttachment = {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
  file?: Blob;
  dispose?: () => void;
};

const MAX_BYTES = 10 * 1024 * 1024;
const mimeByExtension: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
  heic: "image/heic", heif: "image/heif", webp: "image/webp", avif: "image/avif",
  bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff",
  mov: "video/quicktime", mp4: "video/mp4", m4v: "video/x-m4v", "3gp": "video/3gpp",
  "3g2": "video/3gpp2", mpg: "video/mpeg", mpeg: "video/mpeg",
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
  ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", caf: "audio/x-caf",
  flac: "audio/flac", amr: "audio/amr", pdf: "application/pdf",
};

const assetsPath = (teamId: string) => `/api/teams/${encodeURIComponent(teamId)}/forms/assets`;

function inferredMime(name: string, fallback: string, type?: AttachmentType) {
  const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(name)?.[1]?.toLowerCase();
  if (ext === "webm") return type === "audio" ? "audio/webm" : "video/webm";
  if (type === "audio" && (ext === "3gp" || ext === "3g2")) {
    return ext === "3gp" ? "audio/3gpp" : "audio/3gpp2";
  }
  return (ext && mimeByExtension[ext]) || fallback;
}

function safeName(name: string) {
  const sanitized = Array.from(name, (char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 || char === "/" || char === "\\" ? "_" : char;
  }).join("");
  return sanitized.replace(/^\s*\.+/, "").trim().slice(0, 255) || "Attachment";
}

// Match the media types accepted when the answer is submitted.
const supportedMedia = {
  image: new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif", "image/bmp", "image/tiff"]),
  video: new Set(["video/mp4", "video/quicktime", "video/webm", "video/mpeg", "video/3gpp", "video/3gpp2", "video/x-m4v"]),
  audio: new Set(["audio/mpeg", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav",
    "audio/webm", "audio/ogg", "audio/flac", "audio/amr", "audio/3gpp", "audio/3gpp2", "audio/caf", "audio/x-caf"]),
};

function pickedCleanup(uri: string) {
  return (FileSystem.cacheDirectory && uri.startsWith(FileSystem.cacheDirectory)) ||
    (Platform.OS === "web" && uri.startsWith("blob:"))
    ? () => deleteCaptureFile(uri)
    : undefined;
}

function enforceSize(size: number | undefined) {
  if (size === 0) throw new Error("This file is empty. Choose a different file.");
  if (size !== undefined && size > MAX_BYTES) {
    throw new Error("This file exceeds 10 MB. Choose a smaller file.");
  }
}

export function deleteCaptureFile(uri: string) {
  if (Platform.OS === "web") {
    if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
    return;
  }
  void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

export function recordingAttachment(uri: string): PickedAttachment {
  return {
    uri,
    name: Platform.OS === "web" ? "Recording.webm" : "Recording.m4a",
    mimeType: Platform.OS === "web" ? "audio/webm" : "audio/mp4",
    dispose: () => deleteCaptureFile(uri),
  };
}

export async function pickFormAttachment(
  type: AttachmentType,
  camera: boolean,
  isCurrent: () => boolean,
): Promise<PickedAttachment | null> {
  if (type === "image" || type === "video") {
    if (camera) {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!isCurrent()) return null;
      if (!permission.granted) throw new Error("Allow camera access in Settings to take a photo.");
    }
    // The system library picker only grants access to the selected media.
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: [type === "image" ? "images" : "videos"],
      quality: 0.85,
    };
    const result = camera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return null;
    const mimeType = asset.mimeType && asset.mimeType !== "application/octet-stream" ? asset.mimeType : inferredMime(
      asset.fileName ?? asset.uri,
      type === "image" ? "image/jpeg" : "video/mp4",
      type,
    );
    const extension = Object.keys(mimeByExtension).find((ext) => mimeByExtension[ext] === mimeType);
    const name = asset.fileName ?? `${type}.${extension ?? (type === "image" ? "jpg" : "mp4")}`;
    return { uri: asset.uri, name, mimeType, size: asset.fileSize, file: asset.file, dispose: pickedCleanup(asset.uri) };
  }

  const result = await DocumentPicker.getDocumentAsync({
    type: type === "audio" ? "audio/*" : "*/*",
    copyToCacheDirectory: true,
    multiple: false,
    base64: false,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  const mime = asset.mimeType;
  const mimeType = mime && mime !== "application/octet-stream"
    ? mime
    : inferredMime(asset.name, "application/octet-stream", type);
  return { uri: asset.uri, name: asset.name, mimeType, size: asset.size, file: asset.file, dispose: pickedCleanup(asset.uri) };
}

function readBlobBase64(blob: Blob): Promise<string> {
  enforceSize(blob.size);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result.split(",", 2)[1] ?? "");
      else reject(new Error("Unable to read this file."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Unable to read this file."));
    reader.readAsDataURL(blob);
  });
}

export async function uploadFormAttachment(
  teamId: string,
  type: AttachmentType,
  file: PickedAttachment,
  isCurrent: () => boolean,
): Promise<AttachmentAnswer | undefined> {
  enforceSize(file.size);
  let base64: string;
  let mimeType = file.mimeType.split(";", 1)[0]?.trim().toLowerCase() || "application/octet-stream";
  let name = file.name;
  if (Platform.OS === "web") {
    const blob = file.file ?? await (await fetch(file.uri)).blob();
    if (mimeType === "application/octet-stream" || (file.name === "Recording.webm" && blob.type.startsWith("audio/"))) {
      mimeType = blob.type.split(";", 1)[0] || mimeType;
      if (file.name === "Recording.webm" && mimeType === "audio/mp4") name = "Recording.m4a";
    }
    base64 = await readBlobBase64(blob);
  } else {
    const info = await FileSystem.getInfoAsync(file.uri);
    if (!info.exists || info.isDirectory) throw new Error("This file is no longer available.");
    enforceSize(info.size);
    if (!isCurrent()) return;
    base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
  }
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  enforceSize((base64.length * 3) / 4 - padding);
  if (!isCurrent()) return;
  if (type !== "file" && !supportedMedia[type].has(mimeType)) {
    throw new Error(`This ${type} format isn’t supported. Choose a different file.`);
  }
  const asset = await api.post<AttachmentAnswer>(assetsPath(teamId), { name: safeName(name), mimeType, base64 });
  if (!asset?.assetId) throw new Error("The attachment could not be saved. Please try again.");
  return asset;
}

export type LocalFormAsset = {
  uri: string;
  name: string;
  mimeType: string;
  dispose: () => void;
};

export async function loadFormAsset(teamId: string, assetId: string): Promise<LocalFormAsset> {
  const asset = await api.get<{ name: string; mimeType: string; base64: string }>(
    `${assetsPath(teamId)}/${encodeURIComponent(assetId)}`,
  );
  if (!asset?.base64) throw new Error("The attachment could not be opened.");
  const name = safeName(asset.name);
  if (Platform.OS === "web") {
    const bytes = Uint8Array.from(atob(asset.base64), (letter) => letter.charCodeAt(0));
    const uri = URL.createObjectURL(new Blob([bytes], { type: asset.mimeType }));
    return { uri, name, mimeType: asset.mimeType, dispose: () => URL.revokeObjectURL(uri) };
  }
  if (!FileSystem.cacheDirectory) throw new Error("Attachment storage is unavailable.");
  const folder = `${FileSystem.cacheDirectory}form-attachment-${Crypto.randomUUID()}/`;
  const uri = `${folder}${encodeURIComponent(name)}`;
  await FileSystem.makeDirectoryAsync(folder);
  try {
    await FileSystem.writeAsStringAsync(uri, asset.base64, { encoding: FileSystem.EncodingType.Base64 });
    return { uri, name, mimeType: asset.mimeType, dispose: () => deleteCaptureFile(folder) };
  } catch (error) {
    deleteCaptureFile(folder);
    throw error;
  }
}

export async function saveFormAsset(asset: LocalFormAsset): Promise<void> {
  if (Platform.OS === "web") {
    const link = document.createElement("a");
    link.href = asset.uri;
    link.download = asset.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is unavailable on this device.");
  await Sharing.shareAsync(asset.uri, { mimeType: asset.mimeType, dialogTitle: asset.name });
}

export async function captureFormLocation(signal: AbortSignal): Promise<Coordinates | undefined> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (signal.aborted) return;
  if (!permission.granted) throw new Error("Allow location access in Settings and try again.");
  if (!(await Location.hasServicesEnabledAsync())) throw new Error("Turn on location services and try again.");
  if (signal.aborted) return;
  return new Promise((resolve, reject) => {
    let settled = false;
    let subscription: Location.LocationSubscription | undefined;
    const finish = (coords?: Coordinates, error?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      subscription?.remove();
      if (error) reject(error);
      else resolve(coords);
    };
    const abort = () => finish();
    const timeout = setTimeout(() => finish(undefined, new Error("Couldn’t find your location. Try again with a clearer signal.")), 20000);
    signal.addEventListener("abort", abort, { once: true });
    void Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced },
      ({ coords: { latitude, longitude } }) => finish({ latitude, longitude }),
      (message) => finish(undefined, new Error(message)),
    ).then((sub) => {
      if (settled) sub.remove();
      else subscription = sub;
    }).catch((error: unknown) => finish(undefined, error));
  });
}
