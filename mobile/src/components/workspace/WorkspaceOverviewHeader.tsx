import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { MoreHorizontal, Pencil } from "lucide-react-native";
import { WorkspaceTeamAvatar } from "@/components/WorkspaceTeamUI";
import { AppText } from "@/components/ui";
import { colors, tones } from "@/theme";

type Props = {
  workspaceName: string;
  markUri?: string | null;
  memberCount?: number;
  onManageWorkspace?: () => void;
  onEditPhoto?: () => void;
  photoBusy?: boolean;
};

export function WorkspaceOverviewHeader({
  workspaceName,
  markUri,
  memberCount,
  onManageWorkspace,
  onEditPhoto,
  photoBusy = false,
}: Props) {
  const name = workspaceName.trim() || "Workspace";
  const avatar = <WorkspaceTeamAvatar team={{ name, image: markUri }} size={56} radius={12} />;

  return (
    <View style={styles.row} testID="workspace-overview-card">
      {onEditPhoto ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change workspace photo"
          accessibilityState={{ busy: photoBusy, disabled: photoBusy }}
          disabled={photoBusy}
          onPress={onEditPhoto}
          testID="workspace-overview-edit-photo"
        >
          {avatar}
          <View pointerEvents="none" style={styles.photoBadge}>
            {photoBusy ? <ActivityIndicator size="small" color={tones.accent.fg} /> : (
              <Pencil size={11} color={tones.accent.fg} strokeWidth={2} />
            )}
          </View>
        </Pressable>
      ) : avatar}
      <View style={styles.copy}>
        <AppText accessibilityRole="header" accessibilityLabel={name} variant="pageTitle" numberOfLines={2}>
          {name}
        </AppText>
        {memberCount !== undefined ? (
          <AppText variant="supporting" testID="workspace-overview-member-count">
            {`${memberCount.toLocaleString()} ${memberCount === 1 ? "member" : "members"}`}
          </AppText>
        ) : null}
      </View>
      {onManageWorkspace ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Workspace settings"
          onPress={onManageWorkspace}
          hitSlop={6}
          style={styles.menu}
          testID="workspace-overview-menu"
        >
          <MoreHorizontal size={16} color={colors.textPrimary} strokeWidth={2.4} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 16, paddingLeft: 16, paddingRight: 12, paddingVertical: 10 },
  copy: { flex: 1, minWidth: 0 },
  photoBadge: {
    position: "absolute",
    right: -3,
    bottom: -3,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  menu: {
    width: 38,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
});
