import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import type { ComponentType } from "react";
import { CalendarDays, ChevronRight, CircleCheck, Flag, List, MessageSquare, Sparkles, Target, UserPlus } from "lucide-react-native";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { formatRelativeTime, mapApiActivityToFeedItem, type ActivityApiEvent, type ActivityFeedType } from "@/components/activity/types";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import { AppText, Button, Card, IconTile } from "@/components/ui";
import { api } from "@/lib/api/api";
import { palette } from "@/theme";
import { overviewType, WS } from "./workspace-ui";

const PREVIEW_LIMIT = 3;
const SCROLL_LIMIT = 12;
export const OVERVIEW_ACTIVITY_MIN_HEIGHT = 112;
type ActivityIcon = ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
}>;
const activityIcons: Partial<Record<ActivityFeedType, ActivityIcon>> = {
  post: MessageSquare,
  celebration: Sparkles,
  task_milestone: Flag,
  task_completed: CircleCheck,
  calendar_event_added: CalendarDays,
  development_goal_completed: Target,
  check_in_completed: CheckInIcon,
  member_joined: UserPlus,
};

export function WorkspaceOverviewActivity({
  teamId,
  fill = false,
  classic = false,
}: {
  teamId: string | null;
  fill?: boolean;
  classic?: boolean;
}) {
  const limit = fill ? SCROLL_LIMIT : PREVIEW_LIMIT;
  const query = useQuery({
    queryKey: ["team-activity", teamId, "overview", limit],
    enabled: Boolean(teamId),
    staleTime: 30_000,
    queryFn: async () => {
      const response = await api.get<{ items: ActivityApiEvent[] } | ActivityApiEvent[]>(
        `/api/teams/${teamId}/activity?surface=overview&limit=${limit}`,
      );
      return (Array.isArray(response) ? response : response.items).slice(0, limit);
    },
  });

  if (!teamId) return null;

  const items = (query.data ?? []).map(mapApiActivityToFeedItem);
  const content = (
    <>
      {query.isPending ? (
        <View style={styles.state} testID="workspace-overview-activity-loading">
          <ActivityIndicator color={palette.violet} accessibilityLabel="Loading workspace activity" />
        </View>
      ) : query.isError && !query.data ? (
        <View style={styles.state} testID="workspace-overview-activity-error">
          <AppText variant="supporting" style={[styles.copy, overviewType.supporting]}>Activity couldn’t load.</AppText>
          <Button variant="link" size="sm" style={styles.link} label="Try again" onPress={() => void query.refetch()} testID="workspace-overview-activity-retry" />
        </View>
      ) : items.length === 0 ? (
        classic ? (
          <View style={styles.classicEmpty} testID="workspace-overview-activity-empty">
            <AppText variant="rowTitle" color={palette.inkSecondary} style={styles.classicEmptyTitle}>Nothing new yet.</AppText>
            <AppText variant="supporting" color={palette.inkSecondary}>Important workspace activity will appear here.</AppText>
          </View>
        ) : (
          <AppText variant="supporting" style={[styles.empty, overviewType.supporting]} testID="workspace-overview-activity-empty">
            No recent activity yet.
          </AppText>
        )
      ) : items.map((item) => {
        const Icon = activityIcons[item.type] ?? List;
        const hasDetail = item.type === "post" || item.type === "celebration";
        const row = (
          <>
            <IconTile size={28} tint="lavender">
              <Icon size={14} color={palette.violet} strokeWidth={2} />
            </IconTile>
            <View style={styles.copy}>
              <AppText variant="rowTitle" style={styles.rowTitle} numberOfLines={2}>{item.title}</AppText>
              {item.description?.trim() ? (
                <AppText variant="supporting" style={overviewType.supporting} numberOfLines={1}>{item.description.trim()}</AppText>
              ) : null}
            </View>
            <AppText variant="meta" style={styles.time}>{formatRelativeTime(item.timestamp)}</AppText>
            {hasDetail ? <ChevronRight size={14} color={palette.inkMuted} /> : null}
          </>
        );
        const testID = `workspace-overview-activity-${item.id}`;
        return hasDetail ? (
          <Pressable
            key={item.id}
            testID={testID}
            style={styles.row}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/update-detail", params: { teamId, activityId: item.id } })}
          >
            {row}
          </Pressable>
        ) : (
          <View key={item.id} testID={testID} style={styles.row}>{row}</View>
        );
      })}
    </>
  );

  return (
    <Card style={[styles.card, fill && styles.fill, classic && styles.classicCard]} testID="workspace-overview-activity">
      <View style={styles.header}>
        <AppText accessibilityRole="header" variant="sectionTitle" style={[styles.copy, !classic && overviewType.heading]}>
          {classic ? "Recent Updates" : "Recent activity"}
        </AppText>
        <Button
          variant="link"
          size="sm"
          style={styles.link}
          label={classic ? "View All" : "View all"}
          iconRight={classic ? <ChevronRight size={12} color={palette.violet} strokeWidth={2.4} /> : undefined}
          accessibilityLabel="View all workspace activity"
          onPress={() => router.push({ pathname: "/workspace-activity", params: { teamId } })}
          testID="workspace-overview-activity-view-all"
        />
      </View>
      {fill ? (
        <ScrollView
          key={teamId}
          style={styles.feed}
          nestedScrollEnabled
          alwaysBounceVertical={false}
          testID="workspace-overview-activity-scroll"
        >
          {content}
        </ScrollView>
      ) : content}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16 },
  classicCard: { borderColor: WS.cardBorder, paddingTop: 8, paddingBottom: 12 },
  fill: { flex: 1, minHeight: OVERVIEW_ACTIVITY_MIN_HEIGHT },
  feed: { flex: 1, minHeight: 0 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  copy: { flex: 1, minWidth: 0 },
  link: { minHeight: 32, alignSelf: "center" },
  state: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8 },
  empty: { paddingVertical: 4 },
  classicEmpty: { gap: 3 },
  classicEmptyTitle: { fontSize: 13, lineHeight: 18 },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.rowDivider,
  },
  rowTitle: { fontSize: 13, lineHeight: 17 },
  time: { color: palette.inkSecondary, fontWeight: "400", textAlign: "right", flexShrink: 1, maxWidth: "26%" },
});
