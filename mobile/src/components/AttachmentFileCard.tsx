import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  FileType,
  Image as ImageIcon,
} from "lucide-react-native";
import { colors } from "@/theme";

export type AttachmentFileKind =
  | "pdf"
  | "word"
  | "spreadsheet"
  | "image"
  | "other";

export type AttachmentFileItem = {
  url: string;
  name?: string | null;
  mimeType?: string | null;
  type?: string | null;
  sizeBytes?: number | null;
};

type CardProps = {
  name?: string | null;
  mimeType?: string | null;
  /** Explicit type from task payloads (`image` | `pdf`). */
  type?: string | null;
  sizeBytes?: number | null;
  onPress?: () => void;
  /** Replaces the default external-link affordance (e.g. remove on draft). */
  trailing?: ReactNode;
  disabled?: boolean;
  /** When true, sits inside AttachmentFilesSection without a second border. */
  nested?: boolean;
  testID?: string;
  accessibilityLabel?: string;
};

type SectionProps = {
  files: AttachmentFileItem[];
  onPressFile?: (file: AttachmentFileItem, index: number) => void;
  testID?: string;
};

const NAME_COLOR = "#0F172A";
const META_COLOR = "#64748B";
const ICON_COLOR = "#475569";
const BORDER = "#E4E7EC";
const PDF_BADGE = "#DC2626";

export function inferAttachmentFileKind(input: {
  name?: string | null;
  mimeType?: string | null;
  type?: string | null;
}): AttachmentFileKind {
  const mime = input.mimeType?.trim().toLowerCase() ?? "";
  const type = input.type?.trim().toLowerCase() ?? "";
  const name = input.name?.trim().toLowerCase() ?? "";
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "";

  if (type === "pdf" || mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (
    type === "image" ||
    mime.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "webp", "heic", "heif"].includes(ext)
  ) {
    return "image";
  }
  if (
    mime.includes("word") ||
    mime === "application/msword" ||
    ["doc", "docx"].includes(ext)
  ) {
    return "word";
  }
  if (
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    mime === "text/csv" ||
    ["xls", "xlsx", "csv"].includes(ext)
  ) {
    return "spreadsheet";
  }
  return "other";
}

export function formatAttachmentFileSize(
  sizeBytes?: number | null,
): string | null {
  if (sizeBytes == null || !Number.isFinite(sizeBytes) || sizeBytes < 0) {
    return null;
  }
  if (sizeBytes < 1024) return `${Math.round(sizeBytes)} B`;
  if (sizeBytes < 1024 * 1024) {
    const kb = sizeBytes / 1024;
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  const mb = sizeBytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

function kindLabel(kind: AttachmentFileKind): string {
  switch (kind) {
    case "pdf":
      return "PDF document";
    case "word":
      return "Word document";
    case "spreadsheet":
      return "Spreadsheet";
    case "image":
      return "Image";
    default:
      return "File";
  }
}

function KindIcon({ kind }: { kind: AttachmentFileKind }) {
  const props = { size: 20 as const, color: ICON_COLOR, strokeWidth: 2 };
  switch (kind) {
    case "pdf":
      return <FileText {...props} />;
    case "word":
      return <FileType {...props} />;
    case "spreadsheet":
      return <FileSpreadsheet {...props} />;
    case "image":
      return <ImageIcon {...props} />;
    default:
      return <File {...props} />;
  }
}

/**
 * Premium enterprise file row — white surface, neutral border, tappable.
 */
export function AttachmentFileCard({
  name,
  mimeType,
  type,
  sizeBytes,
  onPress,
  trailing,
  disabled = false,
  nested = false,
  testID,
  accessibilityLabel,
}: CardProps) {
  const kind = inferAttachmentFileKind({ name, mimeType, type });
  const title = name?.trim() || kindLabel(kind);
  const sizeLabel = formatAttachmentFileSize(sizeBytes);
  const meta = [kindLabel(kind), sizeLabel].filter(Boolean).join(" · ");
  const canPress = Boolean(onPress) && !disabled;

  const showTrailing = Boolean(trailing) || canPress;

  return (
    <Pressable
      onPress={canPress ? onPress : undefined}
      disabled={!canPress}
      accessibilityRole={canPress ? "link" : "none"}
      accessibilityLabel={
        accessibilityLabel ?? (canPress ? `Open ${title}` : title)
      }
      style={({ pressed }) => [
        styles.card,
        nested ? styles.cardNested : null,
        pressed && canPress ? styles.cardPressed : null,
      ]}
      testID={testID}
    >
      <View style={styles.row}>
        <View style={styles.iconTile}>
          <KindIcon kind={kind} />
          {kind === "pdf" ? (
            <View style={styles.pdfBadge}>
              <Text style={styles.pdfBadgeText}>PDF</Text>
            </View>
          ) : null}
        </View>

        <View
          style={[styles.copy, showTrailing ? styles.copyWithTrailing : null]}
        >
          <Text style={styles.name} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
      </View>

      {showTrailing ? (
        <View
          style={[styles.trailing, nested ? styles.trailingNested : null]}
          pointerEvents={trailing ? "box-none" : "none"}
        >
          {trailing ? (
            trailing
          ) : (
            <ExternalLink size={16} color={META_COLOR} strokeWidth={2.2} />
          )}
        </View>
      ) : null}
    </Pressable>
  );
}

/** Section shell matching the enterprise attachment panel (header + count). */
export function AttachmentFilesSection({
  files,
  onPressFile,
  testID,
}: SectionProps) {
  if (files.length === 0) return null;
  return (
    <View style={styles.section} testID={testID}>
      <Text style={styles.sectionLabel}>
        {`ATTACHMENTS · ${files.length}`}
      </Text>
      <View style={styles.sectionCard}>
        {files.map((file, index) => (
          <AttachmentFileCard
            key={`${file.url}-${index}`}
            name={file.name}
            type={file.type}
            mimeType={file.mimeType}
            sizeBytes={file.sizeBytes}
            nested
            onPress={
              onPressFile ? () => onPressFile(file, index) : undefined
            }
            testID={
              file.type === "pdf"
                ? testID === "task-preview-attachments"
                  ? "task-preview-attachment-pdf"
                  : testID === "task-attachments"
                    ? "task-attachment-pdf"
                    : `${testID ?? "attachments"}-pdf`
                : `${testID ?? "attachments"}-file-${index}`
            }
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: "700",
    color: colors.textMuted,
    letterSpacing: 0.4,
  },
  sectionCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BORDER,
    backgroundColor: "#FFFFFF",
    padding: 6,
    gap: 4,
  },
  card: {
    width: "100%",
    position: "relative",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BORDER,
    backgroundColor: "#FFFFFF",
  },
  cardNested: {
    borderWidth: 0,
    backgroundColor: "transparent",
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  cardPressed: {
    backgroundColor: colors.selectionBg,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    gap: 12,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F4F8",
    flexShrink: 0,
    overflow: "hidden",
  },
  pdfBadge: {
    position: "absolute",
    right: 2,
    bottom: 3,
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 3,
    backgroundColor: PDF_BADGE,
  },
  pdfBadgeText: {
    fontSize: 7,
    lineHeight: 8,
    fontWeight: "800",
    letterSpacing: 0.2,
    color: "#FFFFFF",
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  copyWithTrailing: {
    paddingRight: 28,
  },
  name: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
    color: NAME_COLOR,
  },
  meta: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "500",
    color: META_COLOR,
  },
  trailing: {
    position: "absolute",
    right: 10,
    top: 0,
    bottom: 0,
    width: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  trailingNested: {
    right: 8,
  },
});
