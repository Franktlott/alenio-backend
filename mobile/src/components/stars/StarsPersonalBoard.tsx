import { StyleSheet, View } from "react-native";
import { StarsAchievementsGrid } from "@/components/stars/StarsAchievementsGrid";
import { StarsHeroCard } from "@/components/stars/StarsHeroCard";
import { StarsRecentlyEarned } from "@/components/stars/StarsRecentlyEarned";
import type { TeamMomentumCompletionEvidence } from "@/lib/team-momentum";
import type { StarsJourneyStep } from "@/lib/stars";

type Props = {
  currentStars: number;
  dayStreak?: number;
  filledInSegment?: number;
  segmentSize?: number;
  nextMilestone?: number;
  remainingToMilestone?: number;
  milestoneTitle?: string;
  journey: StarsJourneyStep[];
  completions: TeamMomentumCompletionEvidence[];
  truncated?: boolean;
  totalCount?: number;
  workspaceName?: string | null;
  /** Kept for call-site compatibility; tip lives inside Star Activity. */
  showFooterNote?: boolean;
  testID?: string;
};

/** Shared My Stars / member-detail board layout. */
export function StarsPersonalBoard({
  currentStars,
  dayStreak = 0,
  filledInSegment,
  segmentSize,
  nextMilestone,
  remainingToMilestone,
  milestoneTitle,
  journey,
  completions,
  truncated,
  totalCount,
  workspaceName,
  showFooterNote = true,
  testID = "stars-personal-board",
}: Props) {
  return (
    <View style={styles.stack} testID={testID}>
      <StarsHeroCard
        currentStars={currentStars}
        dayStreak={dayStreak}
        filledInSegment={filledInSegment}
        segmentSize={segmentSize}
        nextMilestone={nextMilestone}
        remainingToMilestone={remainingToMilestone}
        milestoneTitle={milestoneTitle}
      />
      <StarsAchievementsGrid steps={journey} />
      <StarsRecentlyEarned
        completions={completions}
        truncated={truncated}
        totalCount={totalCount}
        workspaceName={workspaceName}
        showInfoRow={showFooterNote}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 14,
  },
});
