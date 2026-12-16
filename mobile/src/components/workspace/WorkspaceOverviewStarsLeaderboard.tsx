import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { ChevronRight, Star } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, useColorScheme, useWindowDimensions, View, type ViewStyle } from "react-native";
import { AppText } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { ApiError, api } from "@/lib/api/api";
import { useSession } from "@/lib/auth/use-session";
import {
  teamMomentumSummaryQueryKey,
  teamStarsRoster,
  type TeamMomentumLeaderSummary,
  type TeamMomentumMemberSummary,
} from "@/lib/team-momentum";
import {
  rankStarsLeaderboard,
  STARS_LEADERBOARD_PERIODS,
  type StarsLeaderboardPeriod,
  type StarsRankedMember,
} from "@/lib/workspace-overview-stars";
import { overviewChrome, overviewType } from "./workspace-ui";
import { workspaceColors } from "./workspace-colors";

const TOP_COUNT = 3;

/** Leader-only Stars roster; falls back to the legacy Momentum route. */
async function fetchTeamStarsSummary(teamId: string) {
  try {
    return await api.get<TeamMomentumLeaderSummary>(`/api/teams/${teamId}/stars`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return api.get<TeamMomentumLeaderSummary>(`/api/teams/${teamId}/momentum`);
    }
    throw error;
  }
}

type Theme = {
  cardBorder: string;
  title: string;
  subtitle: string;
  ink: string;
  muted: string;
  gold: string;
  goldFill: string;
  purple: string;
  featureBorder: string;
  featureLabel: string;
  featureMeta: string;
  listBg: string;
  listBorder: string;
  divider: string;
  periodTrack: string;
  periodSelected: string;
  periodIdle: string;
  periodSelectedLabel: string;
  goldRank: string;
  goldRankBg: string;
  silverRank: string;
  silverRankBg: string;
  bronzeRank: string;
  bronzeRankBg: string;
  ownRank: string;
  ownRankBg: string;
  skeleton: string;
  emptyTitle: string;
  emptyBody: string;
  avatarBg: string;
  gradient: [string, string, string];
  featureGradient: [string, string, string];
  watermark: string;
};

function starsTheme(isDark: boolean): Theme {
  if (isDark) {
    return {
      cardBorder: "rgba(231, 227, 243, 0.18)",
      title: "#FFFFFF",
      subtitle: "#E3DEF0",
      ink: workspaceColors.dark.ink,
      muted: workspaceColors.dark.secondary,
      gold: "#E0B34A",
      goldFill: "#D4A017",
      purple: workspaceColors.dark.accent,
      featureBorder: "rgba(231, 173, 74, 0.45)",
      featureLabel: "#F0D089",
      featureMeta: "#D9C39A",
      listBg: "rgba(255, 250, 241, 0.08)",
      listBorder: "rgba(231, 227, 243, 0.16)",
      divider: "rgba(231, 227, 243, 0.14)",
      periodTrack: "rgba(240, 239, 247, 0.12)",
      periodSelected: workspaceColors.light.accent,
      periodIdle: workspaceColors.dark.ink,
      periodSelectedLabel: "#FFFFFF",
      goldRank: "#F5E0A8",
      goldRankBg: "rgba(251, 225, 155, 0.28)",
      silverRank: "#D5DAE8",
      silverRankBg: "rgba(224, 226, 237, 0.22)",
      bronzeRank: "#E8C9A0",
      bronzeRankBg: "rgba(242, 212, 168, 0.22)",
      ownRank: workspaceColors.dark.plum,
      ownRankBg: "rgba(216, 210, 242, 0.22)",
      skeleton: "rgba(241, 238, 250, 0.14)",
      emptyTitle: workspaceColors.dark.ink,
      emptyBody: workspaceColors.dark.secondary,
      avatarBg: workspaceColors.dark.soft,
      gradient: ["#28243B", "#3C3653", "#5C4630"],
      featureGradient: ["#3A2E1C", "#4A3A22", "#5A4528"],
      watermark: "#E0B34A22",
    };
  }
  return {
    cardBorder: workspaceColors.light.border,
    title: "#FFFFFF",
    subtitle: "#EEEBF8",
    ink: workspaceColors.light.ink,
    muted: workspaceColors.light.secondary,
    gold: "#BB8626",
    goldFill: "#E9AA24",
    purple: workspaceColors.light.accent,
    featureBorder: "#E8C878",
    featureLabel: "#845005",
    featureMeta: "#604A27",
    listBg: "#FFFAF1",
    listBorder: "#F0E8D8",
    divider: workspaceColors.light.divider,
    periodTrack: workspaceColors.light.neutral,
    periodSelected: workspaceColors.light.accent,
    periodIdle: workspaceColors.light.ink,
    periodSelectedLabel: "#FFFFFF",
    goldRank: "#704709",
    goldRankBg: "#FBE19B",
    silverRank: "#394052",
    silverRankBg: "#E0E2ED",
    bronzeRank: "#694114",
    bronzeRankBg: "#F2D4A8",
    ownRank: workspaceColors.light.accent,
    ownRankBg: workspaceColors.light.soft,
    skeleton: workspaceColors.light.soft,
    emptyTitle: "#FFFFFF",
    emptyBody: "#EEEBF8",
    avatarBg: workspaceColors.light.soft,
    // Keep champagne on the feature card; the bronze shell keeps white copy legible.
    gradient: ["#302647", "#4D4164", "#6C5B41"],
    featureGradient: ["#FFF9EB", "#FFF3D2", "#F3D58A"],
    watermark: "#B9761714",
  };
}

type Props = {
  teamId?: string | null;
  /** Every workspace member sees this card; plan or network failures hide it. */
  enabled: boolean;
};

/** NativeWind drops Pressable style callbacks — keep row styles static. */
function ViewAllLink({ color, onPress }: { color: string; onPress: () => void }) {
  const [pressed, setPressed] = useState(false);
  const style = StyleSheet.flatten<ViewStyle>([
    styles.viewAll,
    pressed ? styles.pressed : null,
  ]);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={style}
      accessibilityRole="button"
      accessibilityLabel="View all stars"
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      testID="workspace-overview-stars-view-all"
    >
      <AppText variant="meta" color={color} style={styles.viewAllLabel} numberOfLines={1}>
        View All
      </AppText>
      <View style={styles.viewAllChevron} pointerEvents="none">
        <ChevronRight size={14} color={color} strokeWidth={2} />
      </View>
    </Pressable>
  );
}

export function WorkspaceOverviewStarsLeaderboard({ teamId, enabled }: Props) {
  const [width, setWidth] = useState(0);
  const [selectedPeriod, setSelectedPeriod] = useState<StarsLeaderboardPeriod>();
  const [pressedMemberId, setPressedMemberId] = useState<string | null>(null);
  const { fontScale } = useWindowDimensions();
  const colorScheme = useColorScheme();
  const theme = starsTheme(colorScheme === "dark");
  const stacked = width > 0 && width < 340 * Math.max(1, fontScale);
  const wideFeature = width >= 420;
  const { data: session } = useSession();
  const active = enabled && !!teamId;
  const query = useQuery({
    queryKey: teamMomentumSummaryQueryKey(teamId ?? ""),
    queryFn: () => fetchTeamStarsSummary(teamId ?? ""),
    enabled: active,
  });

  const roster = useMemo(
    () => (query.data ? teamStarsRoster(query.data) : []),
    [query.data],
  );
  const supportsWeek = roster.some((member) => member.starsThisWeek !== undefined);
  const period: StarsLeaderboardPeriod =
    selectedPeriod && (selectedPeriod !== "week" || supportsWeek)
      ? selectedPeriod
      : supportsWeek
        ? "week"
        : "month";

  const ranked = useMemo(() => rankStarsLeaderboard(roster, period), [roster, period]);
  const leader = ranked[0];
  const supporting = ranked.slice(1, TOP_COUNT);
  const ownOutsideTop = ranked.find(
    ({ member, rank }) => rank > TOP_COUNT && member.userId === session?.user?.id,
  );
  const earnerCount = ranked.length;
  const showSupporting = earnerCount >= 2;
  const expandLeader = earnerCount === 1 || !showSupporting;

  // Plan / permission / network failures simply hide the card.
  if (!active || query.isError) return null;

  const openAll = () =>
    router.push({ pathname: "/team-momentum", params: { teamId: teamId ?? "" } });
  const openMember = (userId: string) =>
    router.push({
      pathname: "/team-momentum",
      params: { teamId: teamId ?? "", memberUserId: userId },
    });

  const renderAvatar = (member: TeamMomentumMemberSummary, size: number) => (
    <UserAvatar
      user={{ name: member.name, email: member.email, image: member.image }}
      size={size}
      radius={size / 2}
      backgroundColor={theme.avatarBg}
      textColor={theme.purple}
      fontSize={size > 30 ? 15 : 10}
    />
  );

  const renderScore = (stars: number, featured = false) => (
    <View style={styles.score}>
      <Star size={featured ? 17 : 12} color={theme.gold} fill={theme.goldFill} />
      <AppText
        variant="rowTitle"
        color={theme.ink}
        style={featured ? styles.leaderCount : styles.count}
      >
        {stars}
      </AppText>
    </View>
  );

  const rankTone = (rank: number) => {
    if (rank === 1) return { color: theme.goldRank, bg: theme.goldRankBg };
    if (rank === 2) return { color: theme.silverRank, bg: theme.silverRankBg };
    if (rank === 3) return { color: theme.bronzeRank, bg: theme.bronzeRankBg };
    return { color: theme.ownRank, bg: theme.ownRankBg };
  };

  const renderSupportingRow = (
    { member, stars, rank }: StarsRankedMember,
    index: number,
    opts?: { emphasize?: boolean },
  ) => {
    const tone = rankTone(rank);
    return (
      <Pressable
        key={member.userId}
        onPress={() => openMember(member.userId)}
        onPressIn={() => setPressedMemberId(member.userId)}
        onPressOut={() => setPressedMemberId(null)}
        style={[
          styles.row,
          index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
          opts?.emphasize && styles.ownRow,
          pressedMemberId === member.userId && styles.pressed,
        ]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`Rank ${rank}, ${member.name}, ${stars} ${stars === 1 ? "star" : "stars"}`}
        testID={`workspace-overview-stars-row-${member.userId}`}
      >
        <AppText
          variant="meta"
          color={tone.color}
          style={[styles.rank, { backgroundColor: tone.bg }]}
        >
          {rank > TOP_COUNT ? `#${rank}` : rank}
        </AppText>
        {renderAvatar(member, opts?.emphasize ? 22 : 20)}
        <AppText variant="rowTitle" color={theme.ink} style={styles.name} numberOfLines={1}>
          {member.name}
        </AppText>
        {renderScore(stars)}
      </Pressable>
    );
  };

  return (
    <LinearGradient
      colors={theme.gradient}
      locations={[0, 0.42, 1]}
      start={{ x: 0.15, y: 0 }}
      end={{ x: 0.85, y: 1 }}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={[styles.card, { borderColor: theme.cardBorder }]}
      testID="workspace-overview-stars-leaderboard"
    >
      <View style={styles.header}>
        <Star size={24} color="#FFD45A" fill="#FFC739" />
        <View style={styles.headerCopy}>
          <AppText
            variant="rowTitle"
            color={theme.title}
            accessibilityRole="header"
            style={styles.title}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            Workspace Leaderboard
          </AppText>
          <AppText variant="meta" color={theme.subtitle} style={styles.subtitle} numberOfLines={1}>
            Recognizing team achievements
          </AppText>
        </View>
        <ViewAllLink color={theme.title} onPress={openAll} />
      </View>

      {query.isPending ? (
        <View style={[styles.list, { backgroundColor: theme.listBg, borderColor: theme.listBorder }]}>
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={[
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
              ]}
            >
              <View style={[styles.skeleton, { backgroundColor: theme.skeleton }]} />
            </View>
          ))}
        </View>
      ) : earnerCount === 0 ? (
        <View style={styles.empty} testID="workspace-overview-stars-empty">
          <View style={styles.emptyIcon}>
            <Star size={16} color="#FFD45A" fill="#FFC739" />
          </View>
          <AppText variant="rowTitle" color={theme.emptyTitle} style={styles.emptyTitle}>
            Every achievement starts somewhere.
          </AppText>
          <AppText variant="supporting" color={theme.emptyBody} style={styles.emptyBody}>
            Earn stars by completing tasks and contributing to your workspace.
          </AppText>
        </View>
      ) : leader ? (
        <View
          style={[
            styles.board,
            (stacked || expandLeader) && styles.stacked,
            expandLeader && styles.boardSolo,
          ]}
        >
          <LinearGradient
            colors={theme.featureGradient}
            style={[
              styles.feature,
              { borderColor: theme.featureBorder },
              !expandLeader && !stacked && styles.pane,
              expandLeader && styles.featureSolo,
              wideFeature && expandLeader && styles.featureSoloWide,
            ]}
          >
            <Star
              size={expandLeader ? 78 : 64}
              color={theme.watermark}
              fill={theme.watermark}
              style={styles.watermark}
            />
            <Pressable
              // Static styles keep NativeWind from dropping the card padding.
              style={[
                styles.featureContent,
                expandLeader && styles.featureContentSolo,
                pressedMemberId === leader.member.userId && styles.pressed,
              ]}
              onPress={() => openMember(leader.member.userId)}
              onPressIn={() => setPressedMemberId(leader.member.userId)}
              onPressOut={() => setPressedMemberId(null)}
              accessibilityRole="button"
              accessibilityLabel={`Current leader, ${leader.member.name}, ${leader.stars} ${leader.stars === 1 ? "star" : "stars"}`}
              testID={`workspace-overview-stars-featured-${leader.member.userId}`}
            >
              <AppText variant="meta" color={theme.featureLabel} style={styles.featureLabel}>
                CURRENT LEADER
              </AppText>
              <View style={[styles.featureRow, expandLeader && styles.featureRowSolo]}>
                {renderAvatar(leader.member, expandLeader ? 44 : 38)}
                <View style={styles.leaderCopy}>
                  <AppText variant="rowTitle" color={theme.ink} numberOfLines={1} style={styles.leaderName}>
                    {leader.member.name}
                  </AppText>
                  <AppText variant="meta" color={theme.featureMeta} style={styles.leaderRank} numberOfLines={1}>
                    Ranked #{leader.rank}
                  </AppText>
                </View>
                {renderScore(leader.stars, true)}
              </View>
            </Pressable>
          </LinearGradient>

          {showSupporting ? (
            <View
              style={[
                styles.list,
                { backgroundColor: theme.listBg, borderColor: theme.listBorder },
                !stacked && styles.pane,
              ]}
            >
              {supporting.map((row, index) => renderSupportingRow(row, index))}
              {ownOutsideTop ? renderSupportingRow(ownOutsideTop, supporting.length, { emphasize: true }) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {!query.isPending ? (
        <View style={[styles.scope, { backgroundColor: theme.periodTrack }]} accessibilityRole="tablist">
          {STARS_LEADERBOARD_PERIODS.filter(({ key }) => key !== "week" || supportsWeek).map(({ key, label }) => {
            const selected = period === key;
            return (
              <Pressable
                key={key}
                style={[styles.period, selected && { backgroundColor: theme.periodSelected }]}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setSelectedPeriod(key)}
                testID={`workspace-overview-stars-period-${key}`}
              >
                <AppText
                  variant="meta"
                  color={selected ? theme.periodSelectedLabel : theme.periodIdle}
                  style={styles.periodLabel}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    borderRadius: overviewChrome.cardRadius,
    borderWidth: overviewChrome.cardBorderWidth,
    paddingHorizontal: overviewChrome.bodyPad,
    paddingVertical: 10,
    gap: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: "600",
    letterSpacing: -0.28,
  },
  subtitle: {
    ...overviewType.meta,
    fontSize: 11,
    lineHeight: 15,
  },
  viewAll: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    flexGrow: 0,
    flexShrink: 0,
    minHeight: overviewChrome.touchMin,
  },
  pressed: {
    opacity: overviewChrome.pressedOpacity,
  },
  viewAllLabel: {
    flexGrow: 0,
    flexShrink: 0,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
  },
  viewAllChevron: {
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  board: {
    flexDirection: "row",
    gap: 8,
    alignItems: "stretch",
  },
  boardSolo: {
    minHeight: 0,
  },
  stacked: {
    flexDirection: "column",
  },
  pane: {
    flex: 1,
    minWidth: 0,
  },
  feature: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    justifyContent: "center",
  },
  featureSolo: {
    width: "100%",
  },
  featureSoloWide: {
    minHeight: 76,
  },
  watermark: {
    position: "absolute",
    top: -14,
    right: -8,
  },
  featureContent: {
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  featureContentSolo: {
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  featureLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  featureRowSolo: {
    gap: 10,
  },
  leaderCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  leaderRank: {
    ...overviewType.meta,
    fontVariant: ["tabular-nums"],
  },
  leaderName: {
    ...overviewType.rowTitle,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  leaderCount: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: overviewChrome.metricWeight,
    fontVariant: ["tabular-nums"],
  },
  scope: {
    alignSelf: "center",
    flexDirection: "row",
    width: "100%",
    maxWidth: 300,
    padding: 2,
    borderRadius: 20,
  },
  period: {
    flex: 1,
    minHeight: overviewChrome.touchMin,
    paddingHorizontal: 3,
    paddingVertical: 3,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  periodLabel: {
    ...overviewType.meta,
    fontWeight: "600",
  },
  list: {
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 6,
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 32,
    paddingVertical: 4,
  },
  ownRow: {
    marginTop: 2,
  },
  rank: {
    minWidth: 18,
    paddingHorizontal: 3,
    borderRadius: 10,
    overflow: "hidden",
    textAlign: "center",
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  name: {
    flex: 1,
    minWidth: 0,
    ...overviewType.rowTitle,
    fontSize: 12,
    lineHeight: 15,
  },
  score: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    flexShrink: 0,
  },
  count: {
    fontSize: 13,
    fontWeight: overviewChrome.metricWeight,
    fontVariant: ["tabular-nums"],
    textAlign: "right",
  },
  skeleton: {
    flex: 1,
    height: 18,
    borderRadius: 6,
  },
  empty: {
    alignItems: "center",
    gap: 5,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  emptyIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 212, 90, 0.16)",
    marginBottom: 2,
  },
  emptyTitle: {
    ...overviewType.rowTitle,
    fontWeight: "600",
    textAlign: "center",
    letterSpacing: -0.15,
  },
  emptyBody: {
    ...overviewType.supporting,
    fontSize: 11,
    lineHeight: 15,
    textAlign: "center",
    maxWidth: 260,
  },
});
