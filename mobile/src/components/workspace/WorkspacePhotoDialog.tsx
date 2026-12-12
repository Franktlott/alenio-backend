import { Image, Pressable, StyleSheet, View } from "react-native";
import { ImagePlus, Trash2 } from "lucide-react-native";
import { AlenioSheetOption } from "@/components/AlenioBottomSheet";
import { AppText, Button } from "@/components/ui";
import { colors } from "@/theme";

const ALENIO_ICON = require("../../assets/alenio-icon.png");

type Props = {
  hasPhoto: boolean;
  onClose: () => void;
  onChoose: () => void;
  onRemove: () => void;
};

export function WorkspacePhotoDialog({ hasPhoto, onClose, onChoose, onRemove }: Props) {
  return (
    <View style={styles.backdrop} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <View style={styles.card} testID="workspace-photo-picker">
        <View style={styles.header}>
          <Image source={ALENIO_ICON} style={styles.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
          <View style={styles.copy}>
            <AppText variant="sectionTitle" accessibilityRole="header">Workspace photo</AppText>
            <AppText variant="supporting" style={styles.subtitle}>
              {hasPhoto ? "Update or remove the photo used in Chat and Workspace." : "Add a photo used in Chat and Workspace."}
            </AppText>
          </View>
        </View>
        <View style={styles.options}>
          <AlenioSheetOption
            icon={<ImagePlus size={16} color="#FFFFFF" strokeWidth={2.2} />}
            iconColor="#7C3AED"
            tint="purple"
            title={hasPhoto ? "Change photo" : "Add photo"}
            subtitle="Choose from your library"
            onPress={onChoose}
            testID="workspace-photo-change"
          />
          {hasPhoto ? (
            <AlenioSheetOption
              icon={<Trash2 size={16} color="#FFFFFF" strokeWidth={2.2} />}
              destructive
              title="Remove photo"
              subtitle="Use workspace initials"
              onPress={onRemove}
              testID="workspace-photo-remove"
            />
          ) : null}
        </View>
        <Button variant="secondary" size="md" fullWidth label="Cancel" onPress={onClose} style={styles.cancel} testID="workspace-photo-cancel" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 20,
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 16,
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 14 },
  logo: { width: 36, height: 36, borderRadius: 10 },
  copy: { flex: 1, minWidth: 0 },
  subtitle: { marginTop: 4 },
  options: { gap: 8 },
  cancel: { marginTop: 12 },
});
