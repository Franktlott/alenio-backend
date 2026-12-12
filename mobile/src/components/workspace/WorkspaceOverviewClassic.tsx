import type { ComponentProps, ReactElement } from "react";
import type { RefreshControlProps } from "react-native";
import type { WorkspaceOverviewLeaderBriefingProps } from "./WorkspaceOverviewLeaderBriefing";
import type {
  WorkspaceOverviewApps,
  WorkspaceOverviewDevelopmentMetrics,
} from "./WorkspaceOverviewPulse";
import { OverviewShell } from "./WorkspaceOverviewPage";

type Progress = ComponentProps<typeof WorkspaceOverviewApps> &
  ComponentProps<typeof WorkspaceOverviewDevelopmentMetrics>;

type Props = {
  workspaceName: string;
  teamId?: string | null;
  showStars?: boolean;
  coverImage?: string | null;
  memberCount?: number;
  onOpenMembers?: () => void;
  bottomInset: number;
  date: Date;
  progress: Progress;
  onOpenDevelopment: () => void;
  onOpenOverdue?: () => void;
  onOpenSettings?: () => void;
  refreshControl?: ReactElement<RefreshControlProps>;
  leaderBriefing?: WorkspaceOverviewLeaderBriefingProps;
  agenda?: ComponentProps<typeof OverviewShell>["agenda"];
};

/** Same Overview shell as the wide page. */
export function WorkspaceOverviewClassic(props: Props) {
  return <OverviewShell {...props} />;
}
