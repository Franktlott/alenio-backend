import React from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  FileText,
  Footprints,
  Megaphone,
  ShieldCheck,
  Workflow,
  Layers,
} from "lucide-react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { Button } from "@/components/ui";
import { workspaceColors } from "@/components/workspace/workspace-colors";
import { formsApi, formsKey } from "@/lib/forms";
import { useFormsSettings } from "@/lib/use-forms-settings";
import {
  OPERATIONS_TOOL_CATALOG,
  type OperationsToolId,
} from "@/lib/workspace-overview-operations";

const theme = workspaceColors.light;

const PRIMARY_BUTTON_STYLE = {
  backgroundColor: theme.accent,
  shadowOpacity: 0,
  elevation: 0,
} as const;

const TOOL_ICONS: Record<OperationsToolId, typeof Layers> = {
  ehaccp: ShieldCheck,
  briefings: Megaphone,
  operational_walks: Footprints,
  cascades: Workflow,
  forms: FileText,
};

export default function ManageToolsScreen() {
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const { settings, key, userId, sessionPending } = useFormsSettings(teamId);
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => formsApi.setEnabled(teamId!, enabled),
    onSuccess: async (data) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, data);
      if (!data.enabled) queryClient.removeQueries({ queryKey: formsKey(userId, teamId) });
      else await queryClient.invalidateQueries({ queryKey: formsKey(userId, teamId) });
    },
  });

  // Available tools first, then the ones still on the way.
  const tools = [...OPERATIONS_TOOL_CATALOG].sort(
    (a, b) => Number(b.released) - Number(a.released),
  );

  return (
    <AlenioBottomSheet
      asScreen
      title="Manage Tools"
      subtitle="Turn on the tools your workspace uses"
      onClose={() => router.back()}
      showCloseButton
      compact
      testID="manage-tools-sheet"
      footer={
        <Button
          variant="primary"
          size="lg"
          fullWidth
          style={PRIMARY_BUTTON_STYLE}
          onPress={() => router.back()}
          label="Done"
          testID="manage-tools-done"
        />
      }
    >
      <Text style={styles.intro}>
        Tools stay off the Overview until you activate them. Turning Forms & Checklists off hides it from members and keeps all your forms, schedules and responses. Owners and leaders can still manage it.
      </Text>
      {teamId && (sessionPending || settings.isLoading || toggle.isPending) ? (
        <Text style={styles.intro} accessibilityLiveRegion="polite" testID="forms-settings-status">
          {toggle.isPending ? "Saving workspace settings…" : "Loading workspace settings…"}
        </Text>
      ) : null}
      {settings.isError ? (
        <Button variant="secondary" onPress={() => void settings.refetch()} label="Couldn't load settings · Retry" />
      ) : null}
      {toggle.isError ? (
        <Text accessibilityRole="alert" style={styles.intro}>{toggle.error.message}</Text>
      ) : null}
      {settings.isSuccess && !settings.data.canManage ? (
        <Text style={styles.intro}>Only workspace owners and leaders can change these settings.</Text>
      ) : null}
      <View style={styles.card}>
        {tools.map((tool, index) => {
          const Icon = TOOL_ICONS[tool.id] ?? Layers;
          const active = tool.id === "forms" && settings.data?.enabled === true;
          return (
            <View key={tool.id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View style={[styles.row, !tool.released && styles.rowDim]}>
                <View style={styles.iconTile}>
                  <Icon size={16} color={theme.accent} strokeWidth={2} />
                </View>
                <View style={styles.copy}>
                  <Text style={styles.name}>{tool.accessibilityLabel}</Text>
                  <Text style={styles.sub} numberOfLines={2}>
                    {tool.released ? (tool.description ?? "Available now") : "Coming soon"}
                  </Text>
                </View>
                <Switch
                  value={tool.released && active}
                  disabled={tool.id !== "forms" || !teamId || !settings.data?.canManage || toggle.isPending}
                  onValueChange={(next) => {
                    if (teamId && tool.id === "forms" && settings.data?.canManage && !toggle.isPending) toggle.mutate(next);
                  }}
                  trackColor={{ false: "#DDE3EA", true: theme.accent }}
                  thumbColor="#FFFFFF"
                  ios_backgroundColor="#DDE3EA"
                  accessibilityLabel={tool.accessibilityLabel}
                  accessibilityHint={tool.id === "forms" && (settings.isFetching || sessionPending) ? "Loading workspace settings" : undefined}
                  testID={`manage-tools-switch-${tool.id}`}
                />
              </View>
            </View>
          );
        })}
      </View>
    </AlenioBottomSheet>
  );
}

const styles = StyleSheet.create({
  intro: {
    color: theme.secondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    marginBottom: 12,
  },
  card: {
    overflow: "hidden",
    borderRadius: 14,
    backgroundColor: theme.neutral,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 56,
    backgroundColor: theme.border,
  },
  row: {
    minHeight: 60,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowDim: { opacity: 0.55 },
  iconTile: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.soft,
  },
  copy: { flex: 1, minWidth: 0 },
  name: { color: theme.ink, fontSize: 14, lineHeight: 18, fontWeight: "700" },
  sub: { marginTop: 2, color: theme.secondary, fontSize: 12, lineHeight: 15 },
});
