import type { ComponentProps, ReactElement } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAdaptiveLayout } from "@/lib/adaptive-layout";
import type { WorkspaceOverviewLeaderBriefingProps } from "./WorkspaceOverviewLeaderBriefing";
import type {
  WorkspaceOverviewApps,
  WorkspaceOverviewDevelopmentMetrics,
} from "./WorkspaceOverviewPulse";
import { WorkspaceOverviewHero } from "./WorkspaceOverviewHero";
import { WorkspaceOverviewAgenda, type WorkspaceOverviewAgendaProps } from "./WorkspaceOverviewAgenda";
import { WorkspaceOverviewOperations } from "./WorkspaceOverviewOperations";
import { useFormsSettings } from "@/lib/use-forms-settings";
import type { OperationsToolActivation } from "@/lib/workspace-overview-operations";
import { router } from "expo-router";
import { WorkspaceOverviewStarsLeaderboard } from "./WorkspaceOverviewStarsLeaderboard";
import { overviewChrome, WS } from "./workspace-ui";
import { workspaceColors } from "./workspace-colors";

type Props = {
  workspaceName: string;
  teamId?: string | null;
  /** Owners / leaders can open Manage Tools. */
  canManageTools?: boolean;
  /** Stars roster is leader-only. */
  showStars?: boolean;
  coverImage?: string | null;
  memberCount?: number;
  onOpenMembers?: () => void;
  bottomInset: number;
  date: Date;
  progress: ComponentProps<typeof WorkspaceOverviewApps> &
    ComponentProps<typeof WorkspaceOverviewDevelopmentMetrics>;
  onOpenDevelopment: () => void;
  onOpenOverdue?: () => void;
  onOpenSettings?: () => void;
  refreshControl?: ReactElement<RefreshControlProps>;
  leaderBriefing?: WorkspaceOverviewLeaderBriefingProps;
  agenda?: Omit<WorkspaceOverviewAgendaProps, "fill">;
};

const FORMS_ACTIVE: readonly OperationsToolActivation[] = [{ id: "forms", active: true }];
const NO_TOOLS: readonly OperationsToolActivation[] = [];

/**
 * Overview shell — being rebuilt card by card. The hero is first; the rest of
 * the page follows. Props stay shared so member + leader callers don't change.
 */
export function WorkspaceOverviewPage(props: Props) {
  return <OverviewShell {...props} />;
}

export function OverviewShell({
  workspaceName,
  teamId,
  canManageTools = false,
  showStars = false,
  coverImage,
  memberCount,
  progress,
  bottomInset,
  refreshControl,
  onOpenDevelopment,
  onOpenMembers,
  onOpenOverdue,
  onOpenSettings,
  agenda,
}: Props) {
  const adaptive = useAdaptiveLayout();
  const { bottom: safeBottom } = useSafeAreaInsets();
  const railLayout = Boolean(adaptive.iconRailEdge || adaptive.showRail);
  /** Duo sheet already clears the rail — keep a slim page edge under the nav. */
  const sideGutter = railLayout ? 6 : WS.pageGutter;
  const padLeft = railLayout
    ? sideGutter
    : adaptive.contentPadLeft + WS.pageGutter;
  const padRight = railLayout
    ? sideGutter
    : adaptive.contentPadRight + WS.pageGutter;
  const refresh = refreshControl ?? <RefreshControl refreshing={false} tintColor={workspaceColors.light.accent} />;
  const gutters = {
    paddingTop: railLayout ? 6 : 14,
    paddingLeft: padLeft,
    paddingRight: padRight,
  };
  const agendaCard = agenda ? (
    <WorkspaceOverviewAgenda
      key={`agenda-${teamId}`}
      {...agenda}
      fill={adaptive.isSplit}
    />
  ) : null;
  const pulseCard = (
    <WorkspaceOverviewHero
      workspaceName={workspaceName}
      coverImage={coverImage}
      memberCount={memberCount}
      tasks={progress.tasks}
      onMembers={onOpenMembers ?? onOpenDevelopment}
      onTasks={progress.onTasks}
      onOverdue={onOpenOverdue}
      onOpenSettings={onOpenSettings}
    />
  );
  const { settings } = useFormsSettings(teamId);
  const operationsCard = (
    <WorkspaceOverviewOperations
      wide={adaptive.isSplit}
      activations={settings.data?.enabled ? FORMS_ACTIVE : NO_TOOLS}
      canManageTools={canManageTools && Boolean(teamId)}
      onManageTools={() => {
        if (teamId) router.push({ pathname: "/manage-tools", params: { teamId } });
      }}
      onOpenTool={(tool) => {
        if (teamId && tool === "forms") router.push({ pathname: "/workspace-forms", params: { teamId } });
      }}
    />
  );
  const starsCard = (
    <WorkspaceOverviewStarsLeaderboard teamId={teamId} enabled={showStars} />
  );

  if (adaptive.isSplit) {
    return (
      <View
        style={[styles.splitRow, gutters, { paddingBottom: railLayout ? safeBottom : bottomInset }]}
        testID="workspace-overview-page"
      >
        {/* Supporting column — Pulse, Operations, Stars. Does not stretch to Agenda height. */}
        <View style={styles.supportingColumn}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.stackColumn, styles.splitScrollContent]}
            showsVerticalScrollIndicator={false}
            refreshControl={refresh}
          >
            {pulseCard}
            {operationsCard}
            {starsCard}
          </ScrollView>
        </View>
        {/* Agenda is the primary execution pane — slightly wider than supporting. */}
        <View style={styles.agendaColumn}>{agendaCard}</View>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.phoneContent, gutters, { paddingBottom: bottomInset }]}
      showsVerticalScrollIndicator={false}
      refreshControl={refresh}
      testID="workspace-overview-page"
    >
      <View style={styles.stackColumn}>
        {pulseCard}
        {agendaCard}
        {operationsCard}
        {starsCard}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, minHeight: 0 },
  phoneContent: { flexGrow: 1 },
  stackColumn: { width: "100%", gap: overviewChrome.sectionGap },
  // Keep end spacing inside the scroll so it doesn't cut the Stars card off early.
  splitScrollContent: { paddingBottom: overviewChrome.sectionGap },
  splitRow: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    flexDirection: "row",
    gap: overviewChrome.splitGap,
    alignItems: "stretch",
  },
  supportingColumn: {
    flexGrow: 10,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 0,
  },
  agendaColumn: {
    flexGrow: 13,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 0,
  },
});
