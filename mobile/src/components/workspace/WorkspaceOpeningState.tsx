import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { WorkspaceOverviewHeader } from "@/components/workspace/WorkspaceOverviewHeader";
import { useAdaptiveLayout } from "@/lib/adaptive-layout";
import type { Team } from "@/lib/types";
import { WS } from "@/components/workspace/workspace-ui";

type Props = {
  team: Pick<Team, "name" | "image"> | null;
};

const BONE = "#EDE9FE";
const BONE_SOFT = "#F5F3FF";

/**
 * Shown only while a newly selected workspace has nothing on screen yet.
 * The identity header stays steady while the placeholders breathe.
 */
export function WorkspaceOpeningState({ team }: Props) {
  const name = team?.name?.trim() || "Workspace";
  const breath = useBreath();
  const adaptive = useAdaptiveLayout();
  const railClearsLeft =
    adaptive.iconRailEdge === "left" ||
    (adaptive.showRail && adaptive.railEdge === "left");
  const railClearsRight =
    adaptive.iconRailEdge === "right" ||
    (adaptive.showRail && adaptive.railEdge === "right");
  const padLeft = railClearsLeft
    ? 0
    : adaptive.iconRailEdge || adaptive.showRail
      ? Math.max(WS.pageGutter, adaptive.contentPadLeft)
      : adaptive.contentPadLeft + WS.pageGutter;
  const padRight = railClearsRight
    ? 0
    : adaptive.iconRailEdge || adaptive.showRail
      ? Math.max(WS.pageGutter, adaptive.contentPadRight)
      : adaptive.contentPadRight + WS.pageGutter;
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        { paddingLeft: padLeft, paddingRight: padRight },
      ]}
      showsVerticalScrollIndicator={false}
      accessibilityRole="progressbar"
      accessibilityLabel={`Opening ${name}`}
      testID="workspace-opening"
    >
      <WorkspaceOverviewHeader
        workspaceName={name}
        markUri={team?.image}
      />
      <View
        style={styles.stack}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.actionRow}>
          {Array.from({ length: 4 }, (_, index) => (
            <View key={index} style={styles.actionTile}>
              <Bone breath={breath} style={styles.actionChip} />
              <Bone breath={breath} style={styles.actionLine} />
              <Bone breath={breath} style={styles.actionLineShort} />
            </View>
          ))}
        </View>
        <View style={styles.card}>
          <Bone breath={breath} style={styles.titleBone} />
          <Bone breath={breath} style={styles.subtitleBone} />
          <View style={styles.metrics}>
            {Array.from({ length: 3 }, (_, index) => (
              <View key={index} style={styles.metric}>
                <Bone breath={breath} style={styles.metricIcon} />
                <View style={styles.metricCopy}>
                  <Bone breath={breath} style={styles.metricValue} />
                  <Bone breath={breath} style={styles.metricLabel} />
                </View>
              </View>
            ))}
          </View>
        </View>
        <View style={styles.card}>
          <Bone breath={breath} style={styles.titleBone} />
          <Bone breath={breath} style={[styles.subtitleBone, { width: "46%" }]} />
          <View style={styles.rings}>
            <Bone breath={breath} style={styles.ring} />
            <Bone breath={breath} style={styles.ring} />
            <View style={styles.legend}>
              <Bone breath={breath} style={styles.legendLine} />
              <Bone breath={breath} style={styles.legendLine} />
              <Bone
                breath={breath}
                style={[styles.legendLine, { width: "70%" }]}
              />
            </View>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

function Bone({
  style,
  breath,
}: {
  style: object;
  breath: Animated.Value;
}) {
  return (
    <Animated.View style={[styles.bone, style, { opacity: breath }]} />
  );
}

function useBreath() {
  const breath = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      breath.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, {
          toValue: 0.45,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(breath, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breath, reduceMotion]);

  return breath;
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: 10,
    paddingBottom: 28,
    gap: 12,
  },
  stack: {
    gap: 12,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 6,
  },
  actionTile: {
    flex: 1,
    minWidth: 0,
    maxWidth: 120,
    minHeight: 88,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E8EAF0",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    paddingVertical: 10,
    gap: 6,
  },
  actionChip: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: BONE_SOFT,
  },
  actionLine: {
    width: "72%",
    height: 7,
    borderRadius: 4,
    backgroundColor: BONE,
  },
  actionLineShort: {
    width: "52%",
    height: 7,
    borderRadius: 4,
    backgroundColor: BONE_SOFT,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  bone: {
    backgroundColor: BONE,
    borderRadius: 6,
  },
  titleBone: {
    width: 132,
    height: 12,
  },
  subtitleBone: {
    width: "72%",
    height: 8,
    marginTop: 8,
    backgroundColor: BONE_SOFT,
  },
  metrics: {
    flexDirection: "row",
    marginTop: 16,
  },
  metric: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
  },
  metricIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: BONE_SOFT,
  },
  metricCopy: {
    marginLeft: 6,
    gap: 5,
  },
  metricValue: {
    width: 18,
    height: 12,
  },
  metricLabel: {
    width: 46,
    height: 7,
    backgroundColor: BONE_SOFT,
  },
  rings: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    gap: 12,
  },
  ring: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: BONE_SOFT,
  },
  legend: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  legendLine: {
    width: "88%",
    height: 8,
    backgroundColor: BONE_SOFT,
  },
});
