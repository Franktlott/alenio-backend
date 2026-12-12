import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Check, ChevronRight, Lock } from "lucide-react-native";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
} from "@/components/AlenioBottomSheet";
import type { StarsJourneyStep } from "@/lib/stars";
import { STARS_METAL_LABEL, STARS_METAL_PALETTE } from "@/lib/stars";
import { StarsAchievementEmblem } from "./StarsAchievementEmblem";

type Props = {
  steps: StarsJourneyStep[];
  /** Kept for call-site compatibility; row layout ignores column count. */
  columns?: 2 | 4;
  testID?: string;
};

const CARD_WIDTH = 118;
const CARD_GAP = 7;
const SNAP = CARD_WIDTH + CARD_GAP;
const EMBLEM_SIZE = 55;
const EMBLEM_SIZE_SHEET = 60;

function AchievementCard({
  step,
  testID,
  compact = false,
}: {
  step: StarsJourneyStep;
  testID: string;
  compact?: boolean;
}) {
  const earned = step.status === "completed";
  const active = step.status === "active";
  const locked = step.status === "locked";
  const metal = STARS_METAL_PALETTE[step.metal];
  const progressRatio =
    step.progressTarget > 0
      ? Math.min(1, step.progressCurrent / step.progressTarget)
      : 0;
  const a11y = earned
    ? "Earned"
    : active
      ? `In progress, ${step.progressCurrent} of ${step.progressTarget}`
      : "Locked";

  return (
    <View
      style={[
        styles.card,
        compact ? styles.cardSheet : null,
        active
          ? {
              borderColor: metal.rim,
              borderWidth: 1.5,
              backgroundColor: "#FFFFFF",
            }
          : null,
        earned ? styles.cardEarned : null,
      ]}
      testID={testID}
      accessibilityRole="summary"
      accessibilityLabel={`${step.title}, ${STARS_METAL_LABEL[step.metal]}, ${step.threshold} stars, ${a11y}`}
    >
      <StarsAchievementEmblem
        metal={step.metal}
        iconKey={step.iconKey}
        status={step.status}
        size={compact ? EMBLEM_SIZE_SHEET : EMBLEM_SIZE}
        testID={`${testID}-emblem`}
      />
      <Text
        style={[
          styles.tierLabel,
          { color: locked ? metal.mutedInk : metal.rim },
        ]}
      >
        {STARS_METAL_LABEL[step.metal]}
      </Text>
      <Text style={styles.title} numberOfLines={2}>
        {step.title}
      </Text>

      {active ? (
        <View style={styles.progressBlock}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.max(8, progressRatio * 100)}%`,
                  backgroundColor: metal.face,
                },
              ]}
            />
          </View>
          <Text style={styles.progressLabel}>
            {step.progressCurrent}/{step.progressTarget}
          </Text>
        </View>
      ) : (
        <View style={styles.metaRow}>
          {locked ? (
            <Lock size={10} color="#64748B" strokeWidth={2.3} />
          ) : (
            <Check size={11} color={metal.rim} strokeWidth={2.6} />
          )}
          <Text
            style={[styles.threshold, earned ? { color: metal.rim } : null]}
          >
            {earned ? "Earned" : `${step.threshold} stars`}
          </Text>
        </View>
      )}
    </View>
  );
}

/**
 * Achievement collection — horizontal carousel focused on the current milestone.
 */
export function StarsAchievementsGrid({
  steps,
  testID = "stars-achievements-grid",
}: Props) {
  const unlocked = steps.filter((step) => step.status === "completed").length;
  const scrollRef = useRef<ScrollView>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const didCenter = useRef(false);

  const focusIndex = useMemo(() => {
    const active = steps.findIndex((step) => step.status === "active");
    if (active >= 0) return active;
    const lastEarned = [...steps]
      .map((step, index) => ({ step, index }))
      .reverse()
      .find((entry) => entry.step.status === "completed");
    return lastEarned?.index ?? 0;
  }, [steps]);

  useEffect(() => {
    didCenter.current = false;
  }, [focusIndex, steps.length]);

  useEffect(() => {
    if (didCenter.current || viewportWidth <= 0 || steps.length === 0) return;
    const offset = Math.max(
      0,
      focusIndex * SNAP - Math.max(0, (viewportWidth - CARD_WIDTH) / 2),
    );
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ x: offset, animated: false });
      didCenter.current = true;
    });
  }, [focusIndex, steps.length, viewportWidth]);

  const onViewportLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && next !== viewportWidth) setViewportWidth(next);
  };

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.header}>
        <Text style={styles.heading}>Achievements</Text>
        <Text style={styles.count} testID={`${testID}-count`}>
          {unlocked} of {steps.length} earned
        </Text>
      </View>

      <View style={styles.scroller} onLayout={onViewportLayout}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
          decelerationRate="fast"
          snapToInterval={SNAP}
          snapToAlignment="start"
        >
          {steps.map((step) => (
            <AchievementCard
              key={step.id}
              step={step}
              testID={`${testID}-card-${step.id}`}
            />
          ))}
        </ScrollView>
      </View>

      <Pressable
        onPress={() => setShowAll(true)}
        hitSlop={8}
        style={styles.viewAllHit}
        accessibilityRole="button"
        accessibilityLabel="View all achievements"
        testID={`${testID}-view-all`}
      >
        <Text style={styles.viewAll}>View all achievements</Text>
        <ChevronRight size={14} color="#475569" strokeWidth={2.3} />
      </Pressable>

      <AlenioBottomSheet
        visible={showAll}
        title="Achievements"
        subtitle={`${unlocked} of ${steps.length} earned`}
        onClose={() => setShowAll(false)}
        showMoreIndicator
        compact
        bodyHeightRatio={0.62}
        testID={`${testID}-all-sheet`}
      >
        <AlenioSheetCard>
          <View style={styles.sheetGrid}>
            {steps.map((step) => (
              <AchievementCard
                key={step.id}
                step={step}
                compact
                testID={`${testID}-all-card-${step.id}`}
              />
            ))}
          </View>
        </AlenioSheetCard>
      </AlenioBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heading: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
    letterSpacing: -0.2,
    color: "#0F172A",
  },
  count: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "600",
    color: "#475569",
  },
  scroller: {
    position: "relative",
  },
  row: {
    flexDirection: "row",
    gap: CARD_GAP,
    paddingRight: 12,
  },
  card: {
    width: CARD_WIDTH,
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 6,
    paddingTop: 10,
    paddingBottom: 8,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E4E7EC",
  },
  cardSheet: {
    width: "48.5%",
    marginBottom: 8,
  },
  cardEarned: {
    borderColor: "#E8E0D0",
  },
  tierLabel: {
    marginTop: 2,
    fontSize: 9,
    lineHeight: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  title: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
    textAlign: "center",
    color: "#0F172A",
    minHeight: 28,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginTop: 1,
    minHeight: 14,
  },
  threshold: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "600",
    color: "#475569",
  },
  progressBlock: {
    alignSelf: "stretch",
    gap: 3,
    marginTop: 1,
  },
  progressTrack: {
    height: 3,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#E8ECF1",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
  },
  progressLabel: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
    color: "#334155",
    textAlign: "center",
  },
  viewAllHit: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingTop: 2,
  },
  viewAll: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "600",
    color: "#475569",
  },
  sheetGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
});
