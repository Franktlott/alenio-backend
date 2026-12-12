import React, { useCallback } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Check } from "lucide-react-native";
import { toast } from "burnt";
import { AppHeaderBand } from "@/components/AppHeaderBand";
import {
  AlenioList,
  AlenioListRow,
  AppText,
  Button,
  Card,
  IconTile,
  SectionHeader,
  tintInk,
} from "@/components/ui";
import { api } from "@/lib/api/api";
import { teamMomentumSummaryQueryKey } from "@/lib/team-momentum";
import type { Team } from "@/lib/types";
import { useWorkspaceAccess } from "@/lib/workspace-access";
import { workspaceManagementCapabilities } from "@/lib/workspace-management";
import {
  resolveWorkspaceWeekStartsOn,
  WORKSPACE_WEEK_START_OPTIONS,
  type WorkspaceWeekStartsOn,
} from "@/lib/workspace-week-start";
import { useDuoSheetTopClearance } from "@/lib/adaptive-layout";
import { palette } from "@/theme";

const BAND_SHEET_RADIUS = 0;
const HEADER_ROW = 48;

export default function WorkspaceWeekStartScreen() {
  const insets = useSafeAreaInsets();
  const duoSheetTop = useDuoSheetTopClearance({ fullScreen: true });
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ teamId?: string }>();
  const teamId = typeof params.teamId === "string" ? params.teamId : "";
  const { access } = useWorkspaceAccess(teamId);
  const bandHeight = Math.max(insets.top + HEADER_ROW + 18, duoSheetTop);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      return () => setStatusBarStyle("dark");
    }, []),
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/workspace-settings", params: { teamId } });
  };

  const { data: team, isLoading } = useQuery({
    queryKey: ["team", teamId],
    queryFn: () => api.get<Team>(`/api/teams/${teamId}`),
    enabled: Boolean(teamId),
  });

  const role = (team?.role ?? "").toLowerCase();
  const isOwner = workspaceManagementCapabilities(role).canDelete;
  const canEdit = isOwner && access.canWrite;
  const selected = resolveWorkspaceWeekStartsOn(team?.weekStartsOn);

  const updateMutation = useMutation({
    mutationFn: (weekStartsOn: WorkspaceWeekStartsOn) =>
      api.patch<Team>(`/api/teams/${teamId}`, {
        name: team?.name ?? "",
        image: team?.image ?? null,
        location: team?.location ?? null,
        weekStartsOn,
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      void queryClient.invalidateQueries({ queryKey: ["team", updated.id] });
      void queryClient.invalidateQueries({ queryKey: teamMomentumSummaryQueryKey(updated.id) });
      toast({ title: "Workspace updated", preset: "done" });
      goBack();
    },
    onError: () => {
      toast({ title: "Failed to update workspace", preset: "error" });
    },
  });

  const header = (
    <>
      <AppHeaderBand height={bandHeight} />
      <View style={[styles.bandHeader, { paddingTop: insets.top }]}>
        <Pressable
          onPress={goBack}
          hitSlop={10}
          style={styles.headerAction}
          accessibilityRole="button"
          accessibilityLabel="Back to workspace settings"
          testID="workspace-week-start-back"
        >
          <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2.2} />
        </Pressable>
        <View style={styles.topTitleWrap}>
          <Text style={styles.bandTitle} numberOfLines={1}>
            First day of the week
          </Text>
        </View>
        <View style={styles.topActionPlaceholder} />
      </View>
    </>
  );

  if (!teamId) {
    return (
      <View style={styles.screen} testID="workspace-week-start-screen">
        {header}
        <View style={styles.sheet}>
          <View style={styles.centered}>
            <AppText variant="body" color={palette.inkMuted}>
              No workspace selected
            </AppText>
            <Button
              variant="primary"
              size="md"
              label="Go back"
              onPress={goBack}
              style={{ marginTop: 16 }}
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen} testID="workspace-week-start-screen">
      {header}
      <View style={styles.sheet}>
        {isLoading || !team ? (
          <View style={styles.centered}>
            <ActivityIndicator color={palette.violet} />
          </View>
        ) : !canEdit ? (
          <View style={styles.centered}>
            <AppText variant="sectionTitle">Setting unavailable</AppText>
            <AppText
              variant="supporting"
              style={{ marginTop: 6, textAlign: "center", maxWidth: 280 }}
            >
              Only the workspace owner can change the first day of the week.
            </AppText>
            <Button
              variant="primary"
              size="md"
              label="Go back"
              onPress={goBack}
              style={{ marginTop: 16 }}
            />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: Math.max(insets.bottom, 20) + 16 },
            ]}
            testID="workspace-week-start-picker"
          >
            <Card>
              <View style={styles.heroRow}>
                <IconTile tint="lavender" size={44}>
                  <CalendarDays
                    size={20}
                    color={tintInk("lavender")}
                    strokeWidth={2.2}
                  />
                </IconTile>
                <View style={styles.heroCopy}>
                  <AppText variant="sectionLabel" color={palette.violet}>
                    Calendar
                  </AppText>
                  <AppText variant="sectionTitle" style={styles.heroTitle}>
                    First day of the week
                  </AppText>
                  <AppText variant="supporting" style={{ marginTop: 2 }}>
                    Controls the Operations Agenda and workspace calendar week layout.
                  </AppText>
                </View>
              </View>
            </Card>

            <View style={styles.sectionBlock}>
              <SectionHeader label="Choose a start day" />
              <AlenioList>
                {WORKSPACE_WEEK_START_OPTIONS.map((option) => {
                  const isSelected = selected === option.value;
                  return (
                    <AlenioListRow
                      key={option.value}
                      title={option.label}
                      subtitle={option.detail}
                      onPress={
                        updateMutation.isPending
                          ? undefined
                          : () => {
                              if (isSelected) {
                                goBack();
                                return;
                              }
                              updateMutation.mutate(option.value);
                            }
                      }
                      style={
                        updateMutation.isPending ? styles.rowBusy : undefined
                      }
                      trailing={
                        isSelected ? (
                          <Check
                            size={15}
                            color={palette.violet}
                            strokeWidth={2.5}
                          />
                        ) : undefined
                      }
                      testID={`workspace-week-start-option-${option.value}`}
                    />
                  );
                })}
              </AlenioList>
            </View>
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.page,
  },
  bandHeader: {
    zIndex: 2,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  topActionPlaceholder: {
    width: 34,
    height: 34,
  },
  topTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  bandTitle: {
    fontSize: 17,
    lineHeight: 21,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.25,
  },
  sheet: {
    flex: 1,
    marginTop: -8,
    borderTopLeftRadius: BAND_SHEET_RADIUS,
    borderTopRightRadius: BAND_SHEET_RADIUS,
    backgroundColor: palette.page,
    overflow: "hidden",
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 12,
  },
  centered: {
    flex: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
  },
  heroTitle: {
    marginTop: 2,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  sectionBlock: {
    gap: 0,
  },
  rowBusy: {
    opacity: 0.55,
  },
});
