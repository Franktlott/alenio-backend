import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronRight, Info, Star } from "lucide-react-native";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
} from "@/components/AlenioBottomSheet";
import type { TeamMomentumCompletionEvidence } from "@/lib/team-momentum";
import { STARS_GOLD } from "@/lib/stars";

const PREVIEW_COUNT = 4;

type Props = {
  completions: TeamMomentumCompletionEvidence[];
  /** True when the API returned a truncated run (more history exists). */
  truncated?: boolean;
  totalCount?: number;
  workspaceName?: string | null;
  /** Show the compact earn-stars tip under the list. */
  showInfoRow?: boolean;
  testID?: string;
};

type DateGroup = {
  key: string;
  label: string;
  rows: TeamMomentumCompletionEvidence[];
};

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function groupLabel(date: Date, now: Date): string {
  if (dayKey(date) === dayKey(now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function completionTitle(row: TeamMomentumCompletionEvidence): string {
  const title = row.title?.trim();
  if (title) return title;
  if (row.incognito) return "Private task";
  return "Completed task";
}

function groupByDate(
  rows: TeamMomentumCompletionEvidence[],
): DateGroup[] {
  const now = new Date();
  const groups: DateGroup[] = [];
  const indexByKey = new Map<string, number>();

  for (const row of rows) {
    const date = new Date(row.completedAt);
    if (!Number.isFinite(date.getTime())) continue;
    const key = dayKey(date);
    const existing = indexByKey.get(key);
    if (existing == null) {
      indexByKey.set(key, groups.length);
      groups.push({
        key,
        label: groupLabel(date, now),
        rows: [row],
      });
    } else {
      groups[existing].rows.push(row);
    }
  }

  return groups;
}

function ActivityRow({
  row,
  workspaceName,
  showDivider,
  testID,
}: {
  row: TeamMomentumCompletionEvidence;
  workspaceName?: string | null;
  showDivider?: boolean;
  testID?: string;
}) {
  const workspace = workspaceName?.trim();
  return (
    <View
      style={[styles.row, showDivider ? styles.rowDivider : null]}
      testID={testID}
    >
      <View style={styles.starIcon}>
        <Star size={15} color={STARS_GOLD} fill={STARS_GOLD} strokeWidth={0} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.taskTitle} numberOfLines={1}>
          {completionTitle(row)}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {workspace ? `${workspace} · Task completed` : "Task completed"}
        </Text>
      </View>
      <View style={styles.reward}>
        <Text style={styles.rewardPlus}>+1</Text>
        <Text style={styles.rewardLabel}>Star earned</Text>
      </View>
    </View>
  );
}

function ActivityGroups({
  groups,
  workspaceName,
  testIDPrefix,
}: {
  groups: DateGroup[];
  workspaceName?: string | null;
  testIDPrefix: string;
}) {
  return (
    <View>
      {groups.map((group) => (
        <View key={group.key} style={styles.group}>
          <Text style={styles.groupLabel}>{group.label}</Text>
          {group.rows.map((row, index) => (
            <ActivityRow
              key={row.creditId}
              row={row}
              workspaceName={workspaceName}
              showDivider={index < group.rows.length - 1}
              testID={`${testIDPrefix}-${row.creditId}`}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * Star Activity — date-grouped completions with the reward as the focal point.
 */
export function StarsRecentlyEarned({
  completions,
  truncated = false,
  totalCount,
  workspaceName,
  showInfoRow = true,
  testID = "stars-recently-earned",
}: Props) {
  const [showAll, setShowAll] = useState(false);
  const ordered = useMemo(
    () =>
      [...completions].sort(
        (a, b) =>
          new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
      ),
    [completions],
  );
  const preview = ordered.slice(0, PREVIEW_COUNT);
  const previewGroups = useMemo(() => groupByDate(preview), [preview]);
  const allGroups = useMemo(() => groupByDate(ordered), [ordered]);
  const hasMore =
    ordered.length > PREVIEW_COUNT ||
    truncated ||
    (totalCount ?? 0) > ordered.length;
  const historyLabel =
    totalCount != null && totalCount > ordered.length
      ? `${totalCount}`
      : `${ordered.length}`;

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.header}>
        <Text style={styles.heading}>Star Activity</Text>
        {hasMore ? (
          <Pressable
            onPress={() => setShowAll(true)}
            hitSlop={8}
            style={styles.viewAllHit}
            accessibilityRole="button"
            accessibilityLabel="View all star activity"
            testID={`${testID}-view-all`}
          >
            <Text style={styles.viewAll}>View all</Text>
            <ChevronRight size={14} color="#475569" strokeWidth={2.3} />
          </Pressable>
        ) : null}
      </View>

      {ordered.length === 0 ? (
        <View style={styles.empty} testID={`${testID}-empty`}>
          <Text style={styles.emptyTitle}>No star activity yet</Text>
          <Text style={styles.emptyBody}>
            Finish an assigned workspace task and it will show up here.
          </Text>
        </View>
      ) : (
        <ActivityGroups
          groups={previewGroups}
          workspaceName={workspaceName}
          testIDPrefix={`${testID}-row`}
        />
      )}

      {showInfoRow ? (
        <View style={styles.infoRow}>
          <Info size={13} color="#64748B" strokeWidth={2.2} />
          <Text style={styles.infoText}>
            Earn stars by completing assigned tasks.
          </Text>
        </View>
      ) : null}

      <AlenioBottomSheet
        visible={showAll}
        title="Star Activity"
        subtitle={
          ordered.length > 0
            ? `${historyLabel} star${historyLabel === "1" ? "" : "s"} from completed work`
            : undefined
        }
        onClose={() => setShowAll(false)}
        compact
        bodyHeightRatio={ordered.length > 6 ? 0.58 : 0.42}
        testID={`${testID}-sheet`}
      >
        <AlenioSheetCard>
          {ordered.length === 0 ? (
            <Text style={styles.emptyBody}>
              Finish an assigned workspace task and it will show up here.
            </Text>
          ) : (
            <View style={styles.sheetList}>
              <ActivityGroups
                groups={allGroups}
                workspaceName={workspaceName}
                testIDPrefix={`${testID}-sheet-row`}
              />
              {truncated ? (
                <Text style={styles.truncatedNote}>
                  Showing your latest {ordered.length} completions.
                </Text>
              ) : null}
            </View>
          )}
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
  viewAllHit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
  },
  viewAll: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "600",
    color: "#475569",
  },
  group: {
    gap: 0,
    marginBottom: 6,
  },
  groupLabel: {
    marginBottom: 4,
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: "#64748B",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#EEF2F6",
  },
  starIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF4DF",
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  taskTitle: {
    fontSize: 13.5,
    lineHeight: 17,
    fontWeight: "600",
    color: "#0F172A",
  },
  meta: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: "500",
    color: "#475569",
  },
  reward: {
    alignItems: "flex-end",
    gap: 1,
    minWidth: 58,
  },
  rewardPlus: {
    fontSize: 16,
    lineHeight: 19,
    fontWeight: "800",
    color: STARS_GOLD,
  },
  rewardLabel: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "500",
    color: "#64748B",
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#EEF2F6",
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "500",
    color: "#64748B",
  },
  empty: {
    paddingVertical: 12,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 13.5,
    lineHeight: 17,
    fontWeight: "700",
    color: "#0F172A",
  },
  emptyBody: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "500",
    color: "#475569",
  },
  sheetList: {
    marginHorizontal: -2,
  },
  truncatedNote: {
    marginTop: 10,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
    color: "#64748B",
    textAlign: "center",
  },
});
