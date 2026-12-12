import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "burnt";
import {
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Map,
  X,
} from "lucide-react-native";
import { AppText, Card, SegmentedControl } from "@/components/ui";
import { ApiError } from "@/lib/api/api";
import {
  CONTENT_MAX_WIDTH,
  useAdaptiveLayout,
  useStatusClusterInset,
} from "@/lib/adaptive-layout";
import {
  fetchAvailableOccurrences,
  fetchPublishedWalks,
  fetchWalkOccurrences,
  fetchWalkRuns,
  startOccurrenceRun,
  startPublishedWalkRun,
} from "@/lib/walks/api";
import type {
  WalkOccurrenceListItem,
  WalkPublishedTemplate,
  WalkRunListItem,
} from "@/lib/walks/types";
import { colors } from "@/theme";

type HubTab = "today" | "upcoming" | "completed";

function paramValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function occurrenceTitle(row: WalkOccurrenceListItem): string {
  return row.template?.name?.trim() || "Scheduled walk";
}

function openRunner(teamId: string, runId: string) {
  router.push({
    pathname: "/guided-walk-run",
    params: { teamId, runId },
  });
}

export default function GuidedWalksHubScreen() {
  const insets = useSafeAreaInsets();
  const cluster = useStatusClusterInset({ fullScreen: true });
  const adaptive = useAdaptiveLayout();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ teamId?: string | string[]; tab?: string | string[] }>();
  const teamId = paramValue(params.teamId);
  const [tab, setTab] = useState<HubTab>(paramValue(params.tab) === "upcoming" ? "upcoming" : "today");
  const [refreshing, setRefreshing] = useState(false);
  const columnPad = {
    paddingLeft: Math.max(adaptive.contentPadLeft, cluster.left) + 16,
    paddingRight: Math.max(adaptive.contentPadRight, cluster.right) + 16,
  };

  const publishedQuery = useQuery({
    queryKey: ["guided-walks", "published", teamId],
    queryFn: () => fetchPublishedWalks(teamId!),
    enabled: Boolean(teamId),
  });
  const availableQuery = useQuery({
    queryKey: ["guided-walks", "available", teamId],
    queryFn: () => fetchAvailableOccurrences(teamId!),
    enabled: Boolean(teamId),
  });
  const upcomingQuery = useQuery({
    queryKey: ["guided-walks", "upcoming", teamId],
    queryFn: () => {
      const from = new Date();
      const to = new Date();
      to.setDate(to.getDate() + 14);
      return fetchWalkOccurrences(teamId!, {
        from: from.toISOString(),
        to: to.toISOString(),
        status: "UPCOMING",
      });
    },
    enabled: Boolean(teamId) && tab === "upcoming",
  });
  const runsQuery = useQuery({
    queryKey: ["guided-walks", "runs", teamId],
    queryFn: () => fetchWalkRuns(teamId!),
    enabled: Boolean(teamId) && (tab === "completed" || tab === "today"),
  });

  const startOccurrence = useMutation({
    mutationFn: (occurrenceId: string) => startOccurrenceRun(teamId!, occurrenceId),
    onSuccess: (run) => {
      void queryClient.invalidateQueries({ queryKey: ["guided-walks"] });
      openRunner(teamId!, run.id);
    },
    onError: (error) => {
      toast({
        title: "Couldn’t start walk",
        message: error instanceof Error ? error.message : "Please try again.",
        preset: "error",
      });
    },
  });

  const startPublished = useMutation({
    mutationFn: (templateId: string) => startPublishedWalkRun(teamId!, templateId),
    onSuccess: (run) => {
      void queryClient.invalidateQueries({ queryKey: ["guided-walks"] });
      openRunner(teamId!, run.id);
    },
    onError: (error) => {
      toast({
        title: "Couldn’t start walk",
        message: error instanceof Error ? error.message : "Please try again.",
        preset: "error",
      });
    },
  });

  const starting =
    startOccurrence.isPending || startPublished.isPending;

  const available = availableQuery.data ?? [];
  const published = publishedQuery.data ?? [];
  const upcoming = upcomingQuery.data ?? [];
  const completed = useMemo(
    () =>
      (runsQuery.data ?? []).filter(
        (run) => run.status === "COMPLETED" || Boolean(run.completedAt),
      ),
    [runsQuery.data],
  );

  const scheduledToday = available.length;
  const completedToday = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return completed.filter((run) => {
      if (!run.completedAt) return false;
      const at = new Date(run.completedAt);
      return !Number.isNaN(at.getTime()) && at >= start;
    }).length;
  }, [completed]);

  const onRefresh = useCallback(async () => {
    if (!teamId) return;
    setRefreshing(true);
    try {
      await Promise.all([
        publishedQuery.refetch(),
        availableQuery.refetch(),
        tab === "upcoming" ? upcomingQuery.refetch() : Promise.resolve(),
        tab === "completed" || tab === "today"
          ? runsQuery.refetch()
          : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [teamId, tab, publishedQuery, availableQuery, upcomingQuery, runsQuery]);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/execute");
  };

  const loadingToday =
    (publishedQuery.isPending && !publishedQuery.data) ||
    (availableQuery.isPending && !availableQuery.data);
  const errorToday = publishedQuery.error ?? availableQuery.error;

  return (
    <View style={styles.root} testID="guided-walks-hub">
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 8,
            ...columnPad,
          },
        ]}
      >
        <View style={styles.headerCopy}>
          <AppText variant="pageTitle" color="#FFFFFF">
            Guided Walks
          </AppText>
          <AppText variant="supporting" color="rgba(255,255,255,0.78)">
            Assess, observe, and improve
          </AppText>
        </View>
        <Pressable
          onPress={close}
          hitSlop={10}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Close Guided Walks"
          testID="guided-walks-close"
        >
          <X size={18} color="#FFFFFF" strokeWidth={2.3} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          columnPad,
          {
            paddingBottom: Math.max(insets.bottom, 20) + 24,
            maxWidth: CONTENT_MAX_WIDTH,
            alignSelf: "center",
            width: "100%",
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.brand}
            colors={[colors.brand]}
          />
        }
      >
        {!teamId ? (
          <Card style={styles.stateCard}>
            <AppText variant="rowTitle">Workspace required</AppText>
            <AppText variant="supporting">
              Open Guided Walks from a workspace Overview.
            </AppText>
          </Card>
        ) : (
          <>
            {(scheduledToday > 0 || completedToday > 0) && tab === "today" ? (
              <Card style={styles.progressCard} testID="guided-walks-progress">
                <AppText variant="meta" color={colors.textSecondary}>
                  Today
                </AppText>
                <AppText variant="rowTitle">
                  {completedToday} completed · {scheduledToday} scheduled
                </AppText>
              </Card>
            ) : null}

            <SegmentedControl
              options={[
                { key: "today", label: "Today" },
                { key: "upcoming", label: "Upcoming" },
                { key: "completed", label: "Completed" },
              ]}
              value={tab}
              onChange={setTab}
              testID="guided-walks-tabs"
              testIDPrefix="guided-walks-tab"
              fit="single-row"
            />

            {tab === "today" ? (
              <TodayTab
                loading={loadingToday}
                error={errorToday}
                available={available}
                published={published}
                starting={starting}
                onRetry={() => void onRefresh()}
                onStartOccurrence={(id) => startOccurrence.mutate(id)}
                onStartPublished={(id) => startPublished.mutate(id)}
              />
            ) : null}

            {tab === "upcoming" ? (
              <UpcomingTab
                loading={upcomingQuery.isPending && !upcomingQuery.data}
                error={upcomingQuery.error}
                rows={upcoming}
                onRetry={() => void upcomingQuery.refetch()}
              />
            ) : null}

            {tab === "completed" ? (
              <CompletedTab
                loading={runsQuery.isPending && !runsQuery.data}
                error={runsQuery.error}
                rows={completed}
                teamId={teamId}
                onRetry={() => void runsQuery.refetch()}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function TodayTab({
  loading,
  error,
  available,
  published,
  starting,
  onRetry,
  onStartOccurrence,
  onStartPublished,
}: {
  loading: boolean;
  error: unknown;
  available: WalkOccurrenceListItem[];
  published: WalkPublishedTemplate[];
  starting: boolean;
  onRetry: () => void;
  onStartOccurrence: (id: string) => void;
  onStartPublished: (id: string) => void;
}) {
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }
  if (error) {
    return (
      <StateCard
        title="Couldn’t load walks"
        detail={error instanceof ApiError ? error.message : "Please try again."}
        onRetry={onRetry}
      />
    );
  }

  const occurrenceTemplateIds = new Set(available.map((row) => row.templateId));
  const publishedOnly = published.filter((row) => !occurrenceTemplateIds.has(row.id));
  const empty = available.length === 0 && publishedOnly.length === 0;

  if (empty) {
    return (
      <StateCard
        title="No walks for today"
        detail="Published walks and open windows will show up here."
      />
    );
  }

  return (
    <View style={styles.sectionStack}>
      {available.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="sectionTitle">Due now</AppText>
          <Card padded={false} style={styles.listCard}>
            {available.map((row, index) => (
              <WalkRow
                key={row.id}
                title={occurrenceTitle(row)}
                detail={formatWhen(row.dueAt) ? `Due ${formatWhen(row.dueAt)}` : "Available now"}
                disabled={starting}
                onPress={() => onStartOccurrence(row.id)}
                testID={`guided-walks-occurrence-${row.id}`}
                divider={index < available.length - 1}
              />
            ))}
          </Card>
        </View>
      ) : null}

      {publishedOnly.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="sectionTitle">Published walks</AppText>
          <Card padded={false} style={styles.listCard}>
            {publishedOnly.map((row, index) => (
              <WalkRow
                key={row.id}
                title={row.name}
                detail={row.description?.trim() || "Start anytime"}
                disabled={starting}
                onPress={() => onStartPublished(row.id)}
                testID={`guided-walks-published-${row.id}`}
                divider={index < publishedOnly.length - 1}
              />
            ))}
          </Card>
        </View>
      ) : null}
    </View>
  );
}

function UpcomingTab({
  loading,
  error,
  rows,
  onRetry,
}: {
  loading: boolean;
  error: unknown;
  rows: WalkOccurrenceListItem[];
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }
  if (error) {
    return (
      <StateCard
        title="Couldn’t load upcoming walks"
        detail={error instanceof ApiError ? error.message : "Please try again."}
        onRetry={onRetry}
      />
    );
  }
  if (rows.length === 0) {
    return (
      <StateCard
        title="Nothing upcoming"
        detail="Scheduled windows for the next two weeks will appear here."
      />
    );
  }
  return (
    <Card padded={false} style={styles.listCard}>
      {rows.map((row, index) => (
        <WalkRow
          key={row.id}
          title={occurrenceTitle(row)}
          detail={formatWhen(row.windowStart) || "Scheduled"}
          testID={`guided-walks-upcoming-${row.id}`}
          divider={index < rows.length - 1}
        />
      ))}
    </Card>
  );
}

function CompletedTab({
  loading,
  error,
  rows,
  teamId,
  onRetry,
}: {
  loading: boolean;
  error: unknown;
  rows: WalkRunListItem[];
  teamId: string;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }
  if (error) {
    return (
      <StateCard
        title="Couldn’t load completed walks"
        detail={error instanceof ApiError ? error.message : "Please try again."}
        onRetry={onRetry}
      />
    );
  }
  if (rows.length === 0) {
    return (
      <StateCard
        title="No completed walks yet"
        detail="Finished runs will show up here."
      />
    );
  }
  return (
    <Card padded={false} style={styles.listCard}>
      {rows.map((row, index) => (
        <WalkRow
          key={row.id}
          title={row.templateName || row.template?.name || "Walk"}
          detail={
            formatWhen(row.completedAt) ||
            (row.score != null ? `Score ${row.score}` : "Completed")
          }
          onPress={() => openRunner(teamId, row.id)}
          testID={`guided-walks-completed-${row.id}`}
          divider={index < rows.length - 1}
          leading={<CheckCircle2 size={18} color={colors.success} strokeWidth={2.2} />}
        />
      ))}
    </Card>
  );
}

function WalkRow({
  title,
  detail,
  onPress,
  disabled,
  testID,
  divider,
  leading,
}: {
  title: string;
  detail?: string;
  onPress?: () => void;
  disabled?: boolean;
  testID: string;
  divider?: boolean;
  leading?: React.ReactNode;
}) {
  return (
    <Pressable
      style={[styles.row, divider ? styles.rowDivider : null, disabled ? styles.rowDisabled : null]}
      onPress={onPress}
      disabled={!onPress || disabled}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={[title, detail].filter(Boolean).join(", ")}
      testID={testID}
    >
      <View style={styles.rowLeading}>
        {leading ?? <ClipboardList size={18} color={colors.brand} strokeWidth={2.2} />}
      </View>
      <View style={styles.rowCopy}>
        <AppText variant="rowTitle" numberOfLines={2}>
          {title}
        </AppText>
        {detail ? (
          <AppText variant="supporting" numberOfLines={2}>
            {detail}
          </AppText>
        ) : null}
      </View>
      {onPress ? <ChevronRight size={16} color={colors.textMuted} /> : null}
    </Pressable>
  );
}

function StateCard({
  title,
  detail,
  onRetry,
}: {
  title: string;
  detail: string;
  onRetry?: () => void;
}) {
  return (
    <Card style={styles.stateCard} testID="guided-walks-empty">
      <View style={styles.stateIcon}>
        <Map size={20} color={colors.brand} strokeWidth={2.2} />
      </View>
      <AppText variant="rowTitle">{title}</AppText>
      <AppText variant="supporting">{detail}</AppText>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          style={styles.retry}
          accessibilityRole="button"
          accessibilityLabel="Retry"
        >
          <AppText variant="meta" color={colors.brand}>
            Try again
          </AppText>
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.pageBg },
  header: {
    backgroundColor: colors.brand,
    paddingBottom: 18,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 4 },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  scroll: { flex: 1 },
  scrollContent: { paddingTop: 16, gap: 14 },
  progressCard: { gap: 4, borderRadius: 14 },
  sectionStack: { gap: 16 },
  section: { gap: 8 },
  listCard: { borderRadius: 14, overflow: "hidden" },
  row: {
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderCard,
  },
  rowDisabled: { opacity: 0.55 },
  rowLeading: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandSoft,
  },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  centered: { paddingVertical: 40, alignItems: "center" },
  stateCard: { gap: 8, borderRadius: 14, alignItems: "flex-start" },
  stateIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandSoft,
  },
  retry: { paddingTop: 4 },
});
