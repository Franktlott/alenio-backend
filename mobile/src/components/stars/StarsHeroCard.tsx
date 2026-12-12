import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Star } from "lucide-react-native";
import {
  highestEarnedStarsAchievement,
  STARS_GOLD,
  starsJourneyTitle,
  starsMilestoneSegment,
} from "@/lib/stars";
import { palette } from "@/theme";
import { StarsHeroArt } from "./StarsHeroArt";

type Props = {
  currentStars: number;
  /** Kept for call-site compatibility; not shown on the hero. */
  dayStreak?: number;
  filledInSegment?: number;
  segmentSize?: number;
  nextMilestone?: number;
  remainingToMilestone?: number;
  milestoneTitle?: string;
  testID?: string;
};

/**
 * Achievement hero: dusk band + mountain art, large star total,
 * and one full-width progress bar toward the next named milestone.
 */
export function StarsHeroCard({
  currentStars,
  filledInSegment: filledOverride,
  segmentSize: sizeOverride,
  nextMilestone: nextOverride,
  remainingToMilestone: remainingOverride,
  milestoneTitle: titleOverride,
  testID = "stars-hero-card",
}: Props) {
  const segment = starsMilestoneSegment(currentStars);
  const filledInSegment = filledOverride ?? segment.filledInSegment;
  const segmentSize = sizeOverride ?? segment.segmentSize;
  const nextMilestone = nextOverride ?? segment.nextMilestone;
  const remaining = remainingOverride ?? segment.remainingToMilestone;
  const maxReached = segment.maxReached;
  const highest = highestEarnedStarsAchievement(currentStars);
  const milestoneTitle = maxReached
    ? (highest?.title ?? "Beyond Excellence")
    : (titleOverride ?? starsJourneyTitle(nextMilestone));
  const progress = maxReached
    ? 1
    : segmentSize > 0
      ? Math.min(1, Math.max(0, filledInSegment / segmentSize))
      : 0;
  const remainingLabel = maxReached
    ? "Keep earning stars"
    : remaining <= 0
      ? "Milestone reached"
      : `${remaining} star${remaining === 1 ? "" : "s"} to go`;

  return (
    <View style={styles.card} testID={testID}>
      <LinearGradient
        colors={[palette.night, palette.dusk, palette.plum]}
        locations={[0, 0.6, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <StarsHeroArt />

      <View style={styles.body}>
        <Text style={styles.label}>Stars earned</Text>

        <View style={styles.countRow}>
          <Text style={styles.count} testID={`${testID}-count`}>
            {currentStars}
          </Text>
          <Star
            size={30}
            color={STARS_GOLD}
            fill={STARS_GOLD}
            strokeWidth={0}
          />
        </View>

        <View style={styles.milestoneBlock}>
          <Text style={styles.milestoneEyebrow}>
            {maxReached ? "Highest achievement" : "Next milestone"}
          </Text>
          <Text style={styles.milestoneTitle} numberOfLines={1}>
            {milestoneTitle}
          </Text>
          <Text style={styles.remaining}>{remainingLabel}</Text>
        </View>
      </View>

      <View
        style={styles.progressTrack}
        accessibilityRole="progressbar"
        accessibilityValue={{
          min: 0,
          max: segmentSize,
          now: filledInSegment,
        }}
        testID={`${testID}-progress`}
      >
        <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    overflow: "hidden",
    minHeight: 168,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    gap: 10,
    zIndex: 1,
    maxWidth: "62%",
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: "rgba(237,233,254,0.86)",
  },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  count: {
    fontSize: 48,
    lineHeight: 50,
    fontWeight: "800",
    letterSpacing: -1.2,
    color: "#FFFFFF",
  },
  milestoneBlock: {
    gap: 2,
  },
  milestoneEyebrow: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: "rgba(237,233,254,0.72)",
  },
  milestoneTitle: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  remaining: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "500",
    color: "rgba(237,233,254,0.86)",
  },
  progressTrack: {
    marginHorizontal: 16,
    marginBottom: 14,
    height: 6,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.14)",
    zIndex: 1,
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: STARS_GOLD,
  },
});
