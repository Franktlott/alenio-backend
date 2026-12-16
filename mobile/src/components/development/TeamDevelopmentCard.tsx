import { useMemo, useState, type ReactElement } from "react";
import {
  Pressable,
  type RefreshControlProps,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import {
  ArrowDownUp,
  CalendarDays,
  Check,
  Flag,
  Info,
  Mail,
  MoreHorizontal,
  Search,
  Plus,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from "lucide-react-native";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
  AlenioSheetIcon,
} from "@/components/AlenioBottomSheet";
import { UserAvatar } from "@/components/UserAvatar";
import type { CalendarEvent, TeamMember, TeamRole } from "@/lib/types";
import { STARS_GOLD } from "@/lib/stars";
import {
  getWorkspaceRolePresentation,
  sortWorkspacePermissionMembers,
} from "@/lib/workspace-permissions";
import { overviewChrome, overviewType, WS } from "@/components/workspace/workspace-ui";
import { workspaceColorsFor, type WorkspaceColors } from "@/components/workspace/workspace-colors";
import {
  colors,
  MASTER_DETAIL_SELECTION_RAIL,
  palette,
} from "@/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import type {
  MemberStatsRow,
  WorkplaceStandards,
} from "@/lib/workplace-standards";
import {
  nextCheckInByMember,
  sortDevelopmentMembers,
} from "@/lib/development-overview";

type MemberSortMode = "name" | "priority";
type MemberRoleFilter = "all" | "managers" | "members";

type Props = {
  members: TeamMember[];
  currentUserId: string | null;
  calendarEvents?: CalendarEvent[];
  memberStats?: Record<string, MemberStatsRow>;
  standards: WorkplaceStandards;
  onMemberPress: (member: TeamMember) => void;
  /** Explains the role-aware destination of a member row. */
  memberPressHint?: string;
  /**
   * Regular members can open only their own row. Everyone else is faded and
   * locked, because their goals and check-ins are not available.
   */
  lockOtherMembers?: boolean;
  /** Omitted for viewers who cannot manage anyone, which hides the row menu. */
  onManageMember?: (member: TeamMember) => void;
  /** Omitted for viewers who cannot invite. */
  onInvite?: () => void;
  /** Pending workspace invites waiting on a response. */
  pendingInviteCount?: number;
  /** Opens the pending-invites manager. */
  onOpenPendingInvites?: () => void;
  /** Opens one member’s Stars profile from the row chip. */
  onOpenMemberStars?: (member: TeamMember) => void;
  /**
   * Marks the row whose detail is open beside the list. Only a split layout
   * has somewhere to show that, so a stacked layout leaves this unset.
   */
  selectedUserId?: string | null;
  /**
   * The split page already draws the shared pane card, so this list drops its
   * own box instead of sitting a card inside a card.
   */
  flush?: boolean;
  /** Pull-to-refresh for the roster, even when every member fits on screen. */
  refreshControl?: ReactElement<RefreshControlProps>;
};

function shortCheckInLabel(
  event: CalendarEvent | undefined,
  daysSince: number | null | undefined,
  required: boolean,
): string {
  if (event) {
    const date = new Date(event.startDate);
    if (Number.isFinite(date.getTime())) {
      const today = new Date();
      if (
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate()
      ) {
        return "Today";
      }
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
    }
  }
  if (!required) return "No check-in";
  if (daysSince == null) return "No check-in";
  if (daysSince === 0) return "Today";
  if (daysSince === 1) return "1 day ago";
  return `${daysSince} days ago`;
}

export function TeamDevelopmentCard({
  members,
  currentUserId,
  calendarEvents = [],
  memberStats,
  standards,
  onMemberPress,
  memberPressHint,
  lockOtherMembers = false,
  onManageMember,
  onInvite,
  pendingInviteCount = 0,
  onOpenPendingInvites,
  onOpenMemberStars,
  selectedUserId,
  flush = false,
  refreshControl,
}: Props) {
  const scheme = useColorScheme();
  const theme = workspaceColorsFor(scheme === "dark");
  const gold = scheme === "dark" ? "#E0B34A" : "#845005";
  const styles = useMemo(() => createStyles(theme, gold), [theme, gold]);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<MemberSortMode>("name");
  const [roleFilter, setRoleFilter] = useState<MemberRoleFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [starsInfoOpen, setStarsInfoOpen] = useState(false);
  const sortedMembers = useMemo(() => {
    const base =
      sortMode === "name"
        ? sortWorkspacePermissionMembers(members)
        : sortDevelopmentMembers(members, memberStats, standards);
    if (roleFilter === "managers") {
      return base.filter(
        (member) =>
          member.role === "owner" ||
          member.role === "admin" ||
          member.role === "team_leader",
      );
    }
    if (roleFilter === "members") {
      return base.filter((member) => member.role === "member");
    }
    return base;
  }, [members, memberStats, roleFilter, sortMode, standards]);
  const query = searchQuery.trim().toLowerCase();
  const visibleMembers = query
    ? sortedMembers.filter((member) => {
        const name = member.user.name?.toLowerCase() ?? "";
        const email = member.user.email.toLowerCase();
        return name.includes(query) || email.includes(query);
      })
    : sortedMembers;
  const nextCheckIns = nextCheckInByMember(calendarEvents);
  const [memberListHeight, setMemberListHeight] = useState(0);
  const [memberListContentHeight, setMemberListContentHeight] = useState(0);
  const memberListScrollable =
    memberListContentHeight > memberListHeight + 1;
  const teamCount = members.length;
  const sortLabel = sortMode === "name" ? "Name" : "Priority";
  const filterActive = roleFilter !== "all";
  return (
    <View style={[styles.page, !flush && styles.pageCard]} testID="team-development-card">
      <LinearGradient
        colors={theme.header}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.header}
      >
        <View style={styles.headerIcon}>
          <Users size={overviewChrome.headerGlyph} color={theme.accent} />
        </View>
        <View style={styles.headerCopy}>
          <Text accessibilityRole="header" style={styles.headerTitle} testID="workspace-members-section-title">
            Workplace Members
          </Text>
          <Text style={styles.headerCount}>
            {teamCount} {teamCount === 1 ? "member" : "members"}
          </Text>
        </View>
        {pendingInviteCount > 0 && onOpenPendingInvites ? (
          <Pressable
            onPress={onOpenPendingInvites}
            hitSlop={8}
            style={styles.pendingButton}
            accessibilityRole="button"
            accessibilityLabel={`${pendingInviteCount} pending invites`}
            testID="team-development-pending-invites"
          >
            <Mail size={13} color={theme.accent} strokeWidth={2.2} />
            <Text style={styles.pendingLabel}>{pendingInviteCount}</Text>
          </Pressable>
        ) : null}
        {onInvite ? (
          <Pressable
            onPress={onInvite}
            hitSlop={8}
            style={styles.inviteButton}
            accessibilityRole="button"
            accessibilityLabel="Invite a member"
            testID="team-development-invite"
          >
            <Plus size={13} color={theme.accent} strokeWidth={2.4} />
            <Text style={styles.inviteLabel}>Invite</Text>
          </Pressable>
        ) : null}
      </LinearGradient>

      {memberPressHint ? (
        <View style={styles.memberPressHint} testID="members-press-hint">
          <Text style={styles.memberPressHintText}>{memberPressHint}</Text>
        </View>
      ) : null}

      <View style={styles.titleRow}>
        {teamCount === 0 ? (
          <View style={styles.searchSpacer} />
        ) : (
          <View style={styles.searchControl} testID="member-search-control">
            <Search size={13} color={theme.muted} strokeWidth={2.1} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search members..."
              placeholderTextColor={theme.muted}
              returnKeyType="search"
              clearButtonMode="while-editing"
              autoCorrect={false}
              autoCapitalize="none"
              style={styles.searchInput}
              accessibilityLabel="Search members"
              testID="member-search-input"
            />
          </View>
        )}
        <Pressable
          onPress={() => setFilterOpen(true)}
          hitSlop={8}
          style={[
            styles.filterButton,
            filterActive ? styles.filterButtonActive : null,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Filter members"
          testID="members-filter"
        >
          <SlidersHorizontal
            size={14}
            color={filterActive ? theme.accent : theme.muted}
            strokeWidth={2.3}
          />
        </Pressable>
      </View>

      <View style={styles.card}>
        {visibleMembers.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>
            {query ? "No matches" : "No members yet"}
          </Text>
          <Text style={styles.emptyText}>
            {query
              ? `Nobody here matches "${searchQuery.trim()}".`
              : "Invite people to this workspace to track their goals and check-ins."}
          </Text>
        </View>
      ) : (
        <ScrollView
          style={styles.memberList}
          nestedScrollEnabled
          refreshControl={refreshControl}
          // A short list must still bounce, or there is nothing to pull.
          alwaysBounceVertical={Boolean(refreshControl)}
          scrollEnabled={memberListScrollable || Boolean(refreshControl)}
          showsVerticalScrollIndicator={memberListScrollable}
          persistentScrollbar={memberListScrollable}
          onLayout={(event) =>
            setMemberListHeight(event.nativeEvent.layout.height)
          }
          onContentSizeChange={(_, height) =>
            setMemberListContentHeight(height)
          }
        >
          {visibleMembers.map((member, index) => {
            const stats = memberStats?.[member.userId];
            const displayName =
              member.user.name?.trim() ||
              member.user.email.split("@")[0] ||
              "Member";
            const role = getWorkspaceRolePresentation(
              member.role as TeamRole,
            );
            const compliance = stats?.standardsCompliance;
            const checkInsRequired =
              standards.checkInRequired &&
              compliance?.checkInStatus !== "not_required";
            const goalCount = Math.max(0, stats?.activeDevGoals ?? 0);
            const goalText =
              goalCount === 1 ? "1 Goal" : `${goalCount} Goals`;
            const checkInText = shortCheckInLabel(
              nextCheckIns.get(member.userId),
              stats?.daysSinceLastOneOnOne,
              checkInsRequired,
            );
            const growth = Math.max(0, stats?.streak ?? 0);
            const selected =
              !!selectedUserId && selectedUserId === member.userId;
            const locked =
              lockOtherMembers && member.userId !== currentUserId;
            const isYou = member.userId === currentUserId;
            const canOpenStars =
              Boolean(onOpenMemberStars) &&
              (isYou || !lockOtherMembers);
            const rowStyle = [styles.memberCard, index > 0 && styles.memberDivider];
            const cardBody = (
              <>
                {selected && !locked ? (
                  <View
                    pointerEvents="none"
                    style={styles.selectionRail}
                  />
                ) : null}
                <View
                  style={[styles.memberMain, locked && styles.memberLocked]}
                >
                  <UserAvatar
                    user={member.user}
                    size={40}
                    radius={20}
                    backgroundColor={theme.soft}
                    textColor={theme.plum}
                    fontSize={13}
                  />
                  <View style={styles.memberCopy}>
                    <View style={styles.nameRow}>
                      <Text style={styles.memberName} numberOfLines={1}>
                        {displayName}
                      </Text>
                      <Text
                        style={[
                          styles.rolePill,
                          {
                            color: member.role === "member" ? theme.secondary : theme.plum,
                            backgroundColor: member.role === "member" ? theme.neutral : theme.soft,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {role.shortLabel}
                      </Text>
                      {isYou ? (
                        <Text style={styles.youPill}>You</Text>
                      ) : null}
                    </View>
                    <View style={styles.metaRow}>
                      <View style={styles.metaItem}>
                        <Flag
                          size={12}
                          color={theme.muted}
                          strokeWidth={2.1}
                        />
                        <Text style={styles.metaText} numberOfLines={1}>
                          {goalText}
                        </Text>
                      </View>
                      <Text style={styles.metaDot}>·</Text>
                      <View style={styles.metaItem}>
                        <CalendarDays
                          size={12}
                          color={theme.muted}
                          strokeWidth={2.1}
                        />
                        <Text style={styles.metaText} numberOfLines={1}>
                          {checkInText}
                        </Text>
                      </View>
                    </View>
                  </View>
                  {/* Stars stay visible for the whole team even when the
                      development menu is locked to managers + self. */}
                  <Pressable
                    onPress={(event) => {
                      event.stopPropagation?.();
                      if (!canOpenStars || !onOpenMemberStars) return;
                      onOpenMemberStars(member);
                    }}
                    disabled={!canOpenStars}
                    hitSlop={6}
                    style={styles.growthBadge}
                    accessibilityRole="button"
                    accessibilityLabel={`${displayName}, ${growth} stars`}
                    testID={`team-development-growth-${member.userId}`}
                  >
                    <Star
                      size={13}
                      color={gold}
                      fill={growth > 0 ? gold : "transparent"}
                      strokeWidth={1.9}
                    />
                    <Text style={styles.growthValue} numberOfLines={1}>
                      {String(growth)}
                    </Text>
                  </Pressable>
                  {onManageMember && !locked ? (
                    <Pressable
                      onPress={(event) => {
                        event.stopPropagation?.();
                        onManageMember(member);
                      }}
                      hitSlop={8}
                      style={styles.menuBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Manage ${displayName}`}
                      testID={`team-development-menu-${member.userId}`}
                    >
                      <MoreHorizontal
                        size={16}
                        color={theme.muted}
                        strokeWidth={2.3}
                      />
                    </Pressable>
                  ) : null}
                </View>
              </>
            );
            return locked ? (
              <View
                key={member.userId}
                style={rowStyle}
                accessibilityRole="text"
                accessibilityLabel={`${displayName}, ${growth} ${growth === 1 ? "star" : "stars"}`}
                testID={`team-development-member-${member.userId}`}
              >
                {cardBody}
              </View>
            ) : (
              <Pressable
                key={member.userId}
                onPress={() => onMemberPress(member)}
                onLongPress={
                  onManageMember ? () => onManageMember(member) : undefined
                }
                style={[
                  rowStyle,
                  selected && styles.memberSelected,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Open goals and check-ins for ${displayName}`}
                testID={`team-development-member-${member.userId}`}
              >
                {cardBody}
              </Pressable>
            );
          })}
          </ScrollView>
        )}
        {sortedMembers.length > 0 ? (
          <View testID="members-stars-footnote">
            <Pressable
              onPress={() => setStarsInfoOpen(true)}
              style={styles.starsFootnote}
              accessibilityRole="button"
              accessibilityLabel="About Stars"
              testID="members-stars-info"
            >
              <Star
                size={14}
                color={gold}
                fill={gold}
                strokeWidth={1.9}
              />
              <Text style={styles.starsFootnoteTitle}>About Stars</Text>
              <Info size={15} color={theme.muted} strokeWidth={1.9} />
            </Pressable>
          </View>
        ) : null}
      </View>

      <AlenioBottomSheet
        visible={filterOpen}
        title="Filter members"
        subtitle="Show everyone, managers, or members only."
        onClose={() => setFilterOpen(false)}
        compact
        showCloseButton
        testID="members-filter-sheet"
      >
        {(
          [
            { id: "all", label: "All roles" },
            { id: "managers", label: "Owners & leaders" },
            { id: "members", label: "Members" },
          ] as const
        ).map((option) => {
          const active = roleFilter === option.id;
          return (
            <Pressable
              key={option.id}
              onPress={() => {
                setRoleFilter(option.id);
                setFilterOpen(false);
              }}
              style={[
                styles.filterOption,
                active ? styles.filterOptionActive : null,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              testID={`members-filter-${option.id}`}
            >
              <Text
                style={[
                  styles.filterOptionLabel,
                  active ? styles.filterOptionLabelActive : null,
                ]}
              >
                {option.label}
              </Text>
              {active ? (
                <Check size={16} color={colors.brand} strokeWidth={2.6} />
              ) : null}
            </Pressable>
          );
        })}
        {teamCount > 0 ? (
          <Pressable
            onPress={() => {
              setSortMode((current) => current === "name" ? "priority" : "name");
              setFilterOpen(false);
            }}
            style={styles.filterOption}
            accessibilityRole="button"
            accessibilityLabel={`Sort by ${sortLabel}. Tap to change.`}
            testID="members-sort"
          >
            <Text style={styles.filterOptionLabel}>Sort: {sortLabel}</Text>
            <ArrowDownUp size={16} color={colors.brand} strokeWidth={2} />
          </Pressable>
        ) : null}
      </AlenioBottomSheet>

      <AlenioBottomSheet
        visible={starsInfoOpen}
        title="What counts for a star"
        subtitle="Assigned workspace work fills stars and builds momentum."
        onClose={() => setStarsInfoOpen(false)}
        compact
        showCloseButton
        testID="members-stars-info-sheet"
        footer={
          <Pressable
            onPress={() => setStarsInfoOpen(false)}
            style={styles.starsInfoDone}
            accessibilityRole="button"
            accessibilityLabel="Got it"
            testID="members-stars-info-done"
          >
            <Text style={styles.starsInfoDoneText}>Got it</Text>
          </Pressable>
        }
      >
        <View style={styles.starsInfoBody}>
          <Text style={styles.starsInfoLine}>
            Finish assigned tasks to earn stars. Higher counts mean more momentum.
          </Text>
          <AlenioSheetCard tint="purple" compact>
            <View style={styles.starsInfoSection}>
              <AlenioSheetIcon color={palette.violet} compact>
                <Check size={14} color="#FFFFFF" strokeWidth={2.6} />
              </AlenioSheetIcon>
              <View style={styles.starsInfoCopy}>
                <Text style={styles.starsInfoHeading}>Counts</Text>
                <Text style={styles.starsInfoLine}>
                  Completing an assigned workspace task
                </Text>
              </View>
            </View>
          </AlenioSheetCard>

          <AlenioSheetCard tint="slate" compact>
            <View style={styles.starsInfoSection}>
              <AlenioSheetIcon color="#94A3B8" compact>
                <X size={14} color="#FFFFFF" strokeWidth={2.6} />
              </AlenioSheetIcon>
              <View style={styles.starsInfoCopy}>
                <Text style={styles.starsInfoHeading}>Doesn’t count</Text>
                <Text style={styles.starsInfoLine}>Personal reminders</Text>
                <Text style={styles.starsInfoLine}>
                  Tasks you weren’t assigned
                </Text>
                <Text style={styles.starsInfoLine}>Goals or check-ins</Text>
              </View>
            </View>
          </AlenioSheetCard>

          <View style={styles.starsInfoMilestone}>
            <Star
              size={14}
              color={STARS_GOLD}
              fill={STARS_GOLD}
              strokeWidth={2.2}
            />
            <Text style={styles.starsInfoMilestoneText}>
              Milestones land at 5, 10, 20, 50… then every +50.
            </Text>
          </View>
        </View>
      </AlenioBottomSheet>
    </View>
  );
}

const createStyles = (theme: WorkspaceColors, gold: string) => StyleSheet.create({
  page: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.surface,
  },
  pageCard: {
    marginHorizontal: WS.pageGutter,
    borderRadius: overviewChrome.cardRadius,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
  },
  memberPressHint: {
    marginHorizontal: overviewChrome.bodyPad,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.divider,
  },
  memberPressHintText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
    letterSpacing: -0.1,
    color: theme.secondary,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
    paddingHorizontal: overviewChrome.headerPadH,
    paddingVertical: overviewChrome.headerPadV,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.border,
  },
  headerIcon: {
    width: overviewChrome.headerIcon,
    height: overviewChrome.headerIcon,
    borderRadius: overviewChrome.headerIconRadius,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.control,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    ...overviewType.heading,
    color: theme.ink,
  },
  headerCount: {
    ...overviewType.meta,
    lineHeight: 12,
    fontVariant: ["tabular-nums"],
    color: theme.secondary,
  },
  // Mirrors the Tasks heading strip: same gutter, spacing, and type.
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: overviewChrome.bodyPad,
    paddingTop: 10,
    paddingBottom: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.divider,
  },
  filterButton: {
    width: overviewChrome.touchMin,
    height: overviewChrome.touchMin,
    borderRadius: overviewChrome.headerIconRadius,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    backgroundColor: theme.neutral,
  },
  filterButtonActive: {
    borderColor: theme.track,
    backgroundColor: theme.soft,
  },
  filterOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#EEF2F6",
  },
  filterOptionActive: {
    backgroundColor: "transparent",
  },
  filterOptionLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "600",
    color: "#334155",
  },
  filterOptionLabelActive: {
    color: colors.brand,
    fontWeight: "700",
  },
  card: {
    flex: 1,
    minHeight: 0,
  },
  memberList: {
    flex: 1,
    minHeight: 0,
  },
  memberCard: {
    position: "relative",
    minHeight: 60,
    paddingHorizontal: overviewChrome.bodyPad,
    paddingVertical: 9,
    overflow: "hidden",
  },
  memberDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.divider,
  },
  memberSelected: { backgroundColor: theme.soft },
  memberMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  memberLocked: { opacity: 0.78 },
  selectionRail: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: MASTER_DETAIL_SELECTION_RAIL,
    backgroundColor: theme.accent,
    zIndex: 2,
  },
  menuBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  memberCopy: {
    flex: 1,
    minWidth: 0,
  },
  // Matches the task search control so both tabs read the same.
  searchControl: {
    flex: 1,
    height: overviewChrome.touchMin,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    borderRadius: overviewChrome.headerIconRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    backgroundColor: theme.neutral,
  },
  searchSpacer: {
    flex: 1,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    marginLeft: 6,
    paddingVertical: 0,
    fontSize: 13,
    color: theme.ink,
  },
  // Same pill as the Calendar "Add event" action.
  inviteButton: {
    minHeight: overviewChrome.touchMin,
    borderRadius: 999,
    paddingHorizontal: 10,
    backgroundColor: theme.control,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    flexShrink: 0,
  },
  inviteLabel: {
    ...overviewType.supporting,
    fontWeight: "600",
    color: theme.accent,
  },
  pendingButton: {
    minHeight: overviewChrome.touchMin,
    minWidth: overviewChrome.touchMin,
    paddingHorizontal: 7,
    borderRadius: overviewChrome.headerIconRadius,
    backgroundColor: theme.control,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    flexShrink: 0,
  },
  pendingLabel: {
    fontSize: 12.5,
    lineHeight: 15,
    fontWeight: "700",
    color: theme.accent,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    rowGap: 2,
    gap: 5,
  },
  memberName: {
    flexShrink: 1,
    fontSize: 14.5,
    lineHeight: 18,
    fontWeight: "700",
    color: theme.ink,
  },
  rolePill: {
    overflow: "hidden",
    flexShrink: 0,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    fontSize: 10.5,
    fontWeight: "600",
  },
  youPill: {
    color: theme.accent,
    fontSize: 10.5,
    fontWeight: "600",
  },
  metaRow: {
    marginTop: 3,
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    gap: 6,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    flexShrink: 1,
  },
  metaDot: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.muted,
  },
  metaText: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: "500",
    color: theme.secondary,
  },
  growthBadge: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minWidth: overviewChrome.touchMin,
    minHeight: overviewChrome.touchMin,
    flexShrink: 0,
  },
  growthValue: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    color: gold,
  },
  starsFootnote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 40,
    paddingHorizontal: overviewChrome.bodyPad,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.divider,
    backgroundColor: theme.neutral,
  },
  starsFootnoteTitle: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    color: theme.secondary,
  },
  starsInfoBody: {
    gap: 10,
  },
  starsInfoSection: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  starsInfoCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  starsInfoHeading: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800",
    color: "#111A2B",
  },
  starsInfoLine: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    color: "#5B6475",
  },
  starsInfoMilestone: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
    paddingHorizontal: 4,
  },
  starsInfoMilestoneText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "600",
    color: "#8A6419",
  },
  starsInfoDone: {
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.violet,
  },
  starsInfoDoneText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  emptyState: {
    flex: 1,
    minHeight: 90,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    ...overviewType.heading,
    color: theme.ink,
    textAlign: "center",
  },
  emptyText: {
    marginTop: 3,
    ...overviewType.meta,
    color: theme.secondary,
    textAlign: "center",
  },
});
