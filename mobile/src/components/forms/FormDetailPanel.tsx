import { useState, type ComponentType } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Archive, ArchiveRestore, CalendarClock, CheckCircle2, ChevronRight, Clock, Download, Layers, List, ListChecks, Pencil, Repeat, Tag, Trash2 } from "lucide-react-native";
import { Button } from "@/components/ui";
import { workspaceSelection } from "@/components/workspace/workspace-colors";
import { hasCompletionFields } from "@/lib/form-answers";
import { shareFormResponsesCsv } from "@/lib/form-export";
import { countFields, dayLabel, initials, submissionCounts, whenLabel } from "@/lib/form-library-stats";
import { FORM_MODE_LABELS, formMode, scheduleLabel } from "@/lib/form-schedule";
import { formsApi, formsKey, type FormAnalytics, type FormExecution, type FormResponse } from "@/lib/forms";
import { tones } from "@/theme";
import { FormCard, FormCardHeader, FormCardStrip, FormText, formCardChrome, useFormCardTheme } from "./FormCard";
import type { FormLibraryEntry } from "./FormLibraryView";

type Tab = "Responses" | "Execution" | "Analytics";
type IconType = ComponentType<{ size?: number; color?: string }>;

export type FormDetailAction = "edit" | "fill" | "responses" | "response";

const titleOf = (entry: FormLibraryEntry) => entry.definition.title.trim() || "Untitled form";

export function FormDetailPanel({
  teamId, userId, entry, canManage, duplicating, onOpen, onDelete, onDuplicate, onArchive,
}: {
  teamId: string;
  userId: string;
  entry: FormLibraryEntry;
  canManage: boolean;
  duplicating: boolean;
  onOpen: (action: FormDetailAction, id: string, responseId?: string) => void;
  onDelete: (entry: FormLibraryEntry) => void;
  onDuplicate: (entry: FormLibraryEntry) => void;
  onArchive: (entry: FormLibraryEntry, archived: boolean) => void;
}) {
  const theme = useFormCardTheme();
  const published = entry.status === "Published";
  const mode = formMode(entry.schedule);
  const scheduled = mode !== "on_demand";
  const completion = hasCompletionFields(entry.definition);
  const responseNoun = "Responses";
  const hasResponses = canManage && published;
  // Execution only exists for templates that run on a schedule; on-demand ones have no expected count.
  const tabs: Tab[] = hasResponses ? ["Responses", ...(scheduled ? ["Execution" as const] : []), "Analytics"] : [];
  const tabLabel = (name: Tab) => name;
  const [tab, setTab] = useState<Tab>("Responses");
  const active = tabs.includes(tab) ? tab : tabs[0];
  const responses = useQuery({
    queryKey: [...formsKey(userId, teamId), "responses", entry.id],
    queryFn: () => formsApi.responses(teamId, entry.id),
    enabled: hasResponses,
  });
  const execution = useQuery({
    queryKey: [...formsKey(userId, teamId), "execution", entry.id],
    queryFn: () => formsApi.execution(teamId, entry.id),
    enabled: hasResponses && scheduled && active === "Execution",
  });
  const analytics = useQuery({
    queryKey: [...formsKey(userId, teamId), "analytics", entry.id],
    queryFn: () => formsApi.analytics(teamId, entry.id),
    enabled: hasResponses && active === "Analytics",
  });
  const counts = submissionCounts(responses.data ?? []);
  const sections = entry.definition.sections.length;
  const fields = countFields(entry.definition);
  const description = entry.definition.description.trim();

  const stats: { icon: IconType; value: string; label: string }[] = [
    ...(hasResponses ? [{ icon: Layers, value: responses.isSuccess ? String(counts.total) : "–", label: responseNoun }] : []),
    { icon: Layers, value: String(sections), label: sections === 1 ? "Section" : "Sections" },
    { icon: List, value: String(fields), label: fields === 1 ? "Field" : "Fields" },
    { icon: Clock, value: dayLabel(entry.updatedAt), label: "Updated" },
  ];

  return <FormCard style={styles.card} testID="forms-library-panel">
    <FormCardHeader
      icon={scheduled ? <CalendarClock size={formCardChrome.headerGlyph} color={theme.accent} /> : completion ? <ListChecks size={formCardChrome.headerGlyph} color={theme.accent} /> : <Layers size={formCardChrome.headerGlyph} color={theme.accent} />}
      title={titleOf(entry)}
      meta={<View style={styles.metaRow}>
        <StatusPill published={published} archived={entry.archived} />
        <ModePill label={scheduleLabel(entry.schedule)} scheduled={scheduled} />
        {description ? <FormText kind="meta" color={theme.secondary} numberOfLines={1} style={styles.grow}>{description}</FormText> : null}
      </View>}
      actions={canManage ? <View style={styles.headerActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${entry.archived ? "Restore" : "Archive"} ${titleOf(entry)}`}
          onPress={() => onArchive(entry, !entry.archived)} testID={`forms-archive-${entry.id}`}
          style={[styles.roundButton, { backgroundColor: theme.control, borderColor: theme.border }]}>
          {entry.archived ? <ArchiveRestore size={15} color={theme.secondary} /> : <Archive size={15} color={theme.secondary} />}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${titleOf(entry)}`}
          onPress={() => onDelete(entry)} testID={`forms-delete-${entry.id}`}
          style={[styles.roundButton, { backgroundColor: theme.control, borderColor: theme.border }]}>
          <Trash2 size={15} color={theme.secondary} />
        </Pressable>
      </View> : undefined}
    />

    <FormCardStrip style={styles.stats}>
      <View style={styles.statsRow} testID="forms-library-stats">
        {stats.map(({ icon: Icon, value, label }, index) => (
          <View key={label} style={[styles.stat, index > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: theme.border }]}>
            <Icon size={14} color={theme.plum} />
            <View style={styles.grow}>
              <FormText kind="rowTitle" color={theme.ink} style={styles.statValue}>{value}</FormText>
              <FormText kind="meta" color={theme.secondary} style={styles.statLabel}>{label}</FormText>
            </View>
          </View>
        ))}
      </View>
    </FormCardStrip>

    {tabs.length ? <FormCardStrip style={styles.tabStrip}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((name) => {
          const on = name === active;
          return <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(name)}
            style={[styles.tab, on && { backgroundColor: workspaceSelection.gradient[1] }]} testID={`forms-tab-${name.toLowerCase()}`}>
            <FormText kind="rowTitle" color={on ? workspaceSelection.ink : theme.secondary} style={styles.tabText}>{tabLabel(name)}</FormText>
          </Pressable>;
        })}
      </View>
    </FormCardStrip> : null}

    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} nestedScrollEnabled testID="forms-library-detail">
      <View style={styles.actions}>
        {canManage ? <View style={styles.action}>
          <Button size="sm" fullWidth label="Edit" onPress={() => onOpen("edit", entry.id)} style={styles.actionButton} testID="forms-library-edit" />
        </View> : null}
        {published && !entry.archived ? <View style={styles.action}>
          <Button size="sm" fullWidth variant="secondary" label="Complete form" onPress={() => onOpen("fill", entry.id)}
            style={styles.actionButton} testID="forms-library-fill" />
        </View> : null}
        {canManage ? <View style={styles.action}>
          <Button size="sm" fullWidth variant="secondary" label="Duplicate" onPress={() => onDuplicate(entry)} loading={duplicating}
            disabled={duplicating} style={styles.actionButton} testID="forms-library-duplicate" />
        </View> : null}
      </View>

      {active === "Responses" ? <View style={styles.fill}>
        <View style={styles.between}>
          <FormText kind="meta" color={theme.secondary} style={styles.sectionLabel} accessibilityRole="header">Recent responses</FormText>
          <Pressable accessibilityRole="link" onPress={() => onOpen("responses", entry.id)} hitSlop={8}>
            <FormText kind="meta" color={theme.accent} style={styles.link}>View all responses →</FormText>
          </Pressable>
        </View>
        <ResponseList query={responses} limit={3} onOpen={(responseId) => onOpen("response", entry.id, responseId)} />
      </View> : null}

      {active === "Responses" ? <View style={styles.pair}>
        <View style={[styles.mini, styles.half, { backgroundColor: theme.neutral, borderColor: theme.border }]}>
          <FormText kind="meta" color={theme.secondary} style={styles.sectionLabel} accessibilityRole="header">Submissions</FormText>
          <View style={styles.counts}>
            {([["Today", counts.today], ["Last 7 days", counts.week], ["All time", counts.total]] as const).map(([label, value]) => (
              <View key={label} style={styles.count}>
                <FormText kind="rowTitle" color={theme.ink} style={styles.metric}>{responses.isSuccess ? value : "–"}</FormText>
                <FormText kind="meta" color={theme.secondary}>{label}</FormText>
              </View>
            ))}
          </View>
        </View>
        <DetailsCard entry={entry} style={styles.half} />
      </View> : null}

      {active === "Execution" ? <ExecutionView query={execution} onOpen={(responseId) => onOpen("response", entry.id, responseId)} /> : null}
      {active === "Analytics" ? <AnalyticsView query={analytics} onExport={() => shareFormResponsesCsv(teamId, entry.id)} /> : null}

      {!hasResponses ? <DetailsCard entry={entry} /> : null}
    </ScrollView>
  </FormCard>;
}

function StatusPill({ published, archived }: { published: boolean; archived: boolean }) {
  const tone = published && !archived ? tones.success : tones.neutral;
  return <View style={[styles.pill, { backgroundColor: tone.bg }]}>
    {archived ? <Archive size={10} color={tone.fg} /> : published ? <CheckCircle2 size={11} color={tone.fg} /> : <Pencil size={10} color={tone.fg} />}
    <FormText kind="meta" color={tone.fg} style={styles.pillText}>{archived ? "Archived" : published ? "Published" : "Draft"}</FormText>
  </View>;
}

function ResponseList({ query, limit, onOpen }: {
  query: UseQueryResult<FormResponse[]>;
  limit: number;
  onOpen: (responseId: string) => void;
}) {
  const theme = useFormCardTheme();
  if (query.isPending) return <ActivityIndicator color={theme.accent} accessibilityLabel="Loading responses" style={styles.state} />;
  if (query.isError) return <View style={styles.state}>
    <FormText kind="supporting" color={theme.secondary}>Couldn’t load responses.</FormText>
    <Button size="sm" variant="secondary" label="Try again" onPress={() => void query.refetch()} />
  </View>;
  if (!query.data.length) return <FormText kind="supporting" color={theme.secondary} style={styles.state}>No responses yet.</FormText>;
  return <View>
    {query.data.slice(0, limit).map((response, index) => (
      <Pressable key={response.id} accessibilityRole="button" onPress={() => onOpen(response.id)}
        accessibilityLabel={`Response from ${response.submittedByName || "workspace member"}`}
        style={[styles.response, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]}
        testID={`forms-recent-${response.id}`}>
        <View style={[styles.avatar, { backgroundColor: theme.soft }]}>
          <FormText kind="meta" color={theme.plum} style={styles.avatarText}>{initials(response.submittedByName)}</FormText>
        </View>
        <View style={styles.grow}>
          <FormText kind="rowTitle" color={theme.ink} numberOfLines={1}>{response.submittedByName || "Workspace member"}</FormText>
          <FormText kind="meta" color={theme.secondary} numberOfLines={1}>{whenLabel(response.submittedAt)}</FormText>
        </View>
        <View style={[styles.pill, { backgroundColor: tones.success.bg }]}>
          <CheckCircle2 size={11} color={tones.success.fg} />
          <FormText kind="meta" color={tones.success.fg} style={styles.pillText}>Complete</FormText>
        </View>
        <ChevronRight size={14} color={theme.secondary} />
      </Pressable>
    ))}
  </View>;
}

function ModePill({ label, scheduled }: { label: string; scheduled: boolean }) {
  const theme = useFormCardTheme();
  return <View style={[styles.pill, { backgroundColor: theme.soft }]} testID="forms-library-mode">
    {scheduled ? <Repeat size={10} color={theme.plum} /> : <Clock size={10} color={theme.plum} />}
    <FormText kind="meta" color={theme.plum} style={styles.pillText}>{label}</FormText>
  </View>;
}

const pctLabel = (value: number | null) => (value === null ? "–" : `${value}%`);

/** Scheduled templates only. Counts occurrences, so one submission never counts twice and on-demand responses never count. */
function ExecutionView({ query, onOpen }: { query: UseQueryResult<FormExecution>; onOpen: (responseId: string) => void }) {
  const theme = useFormCardTheme();
  if (query.isPending) return <ActivityIndicator color={theme.accent} accessibilityLabel="Loading execution" style={styles.state} />;
  if (query.isError) return <View style={styles.state}>
    <FormText kind="supporting" color={theme.secondary}>Couldn’t load execution.</FormText>
    <Button size="sm" variant="secondary" label="Try again" onPress={() => void query.refetch()} />
  </View>;
  const data = query.data;
  const metrics: [string, string][] = [
    ["Scheduled", String(data.scheduled)], ["Completed", String(data.completed)], ["Overdue", String(data.overdue)],
    ["Missed", String(data.missed)], ["On-time", pctLabel(data.onTimePct)], ["Follow-ups open", String(data.outstandingFollowUps)],
  ];
  const statusLabel: Record<FormExecution["history"][number]["status"], string> = {
    UPCOMING: "Upcoming", AVAILABLE: "Open", COMPLETED: "Completed", COMPLETED_LATE: "Late", MISSED: "Missed", CANCELLED: "Cancelled",
  };
  return <View style={styles.fill} testID="forms-execution">
    <FormText kind="meta" color={theme.secondary} style={styles.sectionLabel} accessibilityRole="header">Last 30 days</FormText>
    <View style={[styles.mini, styles.metricGrid, { backgroundColor: theme.neutral, borderColor: theme.border }]}>
      {metrics.map(([label, value]) => (
        <View key={label} style={styles.metricCell} testID={`forms-execution-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
          <FormText kind="rowTitle" color={theme.ink} style={styles.metric}>{value}</FormText>
          <FormText kind="meta" color={theme.secondary}>{label}</FormText>
        </View>
      ))}
    </View>
    <FormText kind="meta" color={theme.secondary} style={styles.sectionLabel} accessibilityRole="header">Execution history</FormText>
    {data.history.length ? data.history.map((row, index) => (
      <Pressable key={row.id} accessibilityRole="button" disabled={!row.responseId} onPress={() => row.responseId && onOpen(row.responseId)}
        style={[styles.response, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]} testID={`forms-execution-row-${row.id}`}>
        <View style={styles.grow}>
          <FormText kind="rowTitle" color={theme.ink} numberOfLines={1}>{whenLabel(row.windowStart)}</FormText>
          <FormText kind="meta" color={theme.secondary} numberOfLines={1}>
            {row.completedByName ? `Completed by ${row.completedByName}` : `Due ${whenLabel(row.dueAt)}`}
          </FormText>
        </View>
        <View style={[styles.pill, { backgroundColor: row.status === "MISSED" ? tones.danger.bg : row.status.startsWith("COMPLETED") ? tones.success.bg : theme.soft }]}>
          <FormText kind="meta" color={row.status === "MISSED" ? tones.danger.fg : row.status.startsWith("COMPLETED") ? tones.success.fg : theme.plum} style={styles.pillText}>{statusLabel[row.status]}</FormText>
        </View>
        {row.responseId ? <ChevronRight size={14} color={theme.secondary} /> : null}
      </Pressable>
    )) : <FormText kind="supporting" color={theme.secondary} style={styles.state}>Nothing has been scheduled in this period.</FormText>}
  </View>;
}

function AnalyticsView({ query, onExport }: { query: UseQueryResult<FormAnalytics>; onExport: () => Promise<void> }) {
  const theme = useFormCardTheme();
  const [exporting, setExporting] = useState<"idle" | "busy" | "failed">("idle");
  if (query.isPending) return <ActivityIndicator color={theme.accent} accessibilityLabel="Loading analytics" style={styles.state} />;
  if (query.isError) return <View style={styles.state}>
    <FormText kind="supporting" color={theme.secondary}>Couldn’t load analytics.</FormText>
    <Button size="sm" variant="secondary" label="Try again" onPress={() => void query.refetch()} />
  </View>;
  const data = query.data;
  const line = (field: FormAnalytics["fields"][number]) => {
    if (!field.answered) return "No answers yet";
    if (field.yes !== undefined) return `${field.yes} yes · ${field.no ?? 0} no`;
    if (field.average !== undefined) return `Average ${field.average} · ${field.min}–${field.max}`;
    if (field.choices?.length) return field.choices.slice(0, 3).map((choice) => `${choice.label} ${choice.count}`).join(" · ");
    return `${field.answered} answered`;
  };
  return <View style={styles.fill} testID="forms-analytics">
    <View style={styles.between}>
      <FormText kind="meta" color={theme.secondary} style={styles.sectionLabel} accessibilityRole="header">{`${data.totalResponses} total · ${data.last7Days} in the last 7 days`}</FormText>
      <Button size="sm" variant="secondary" label={exporting === "failed" ? "Export failed" : "Export CSV"} loading={exporting === "busy"} disabled={exporting === "busy" || !data.totalResponses}
        onPress={() => { setExporting("busy"); onExport().then(() => setExporting("idle"), () => setExporting("failed")); }} testID="forms-export-csv"
        icon={<Download size={13} color={theme.secondary} />} />
    </View>
    {data.fields.length && data.totalResponses ? data.fields.map((field, index) => (
      <View key={field.fieldId} style={[styles.response, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]}>
        <View style={styles.grow}>
          <FormText kind="rowTitle" color={theme.ink} numberOfLines={2}>{field.label || "Untitled"}</FormText>
          <FormText kind="meta" color={theme.secondary} numberOfLines={2}>{line(field)}</FormText>
        </View>
      </View>
    )) : <FormText kind="supporting" color={theme.secondary} style={styles.state}>Analytics appear once there are responses.</FormText>}
  </View>;
}

function DetailsCard({ entry, style }: { entry: FormLibraryEntry; style?: object }) {
  const theme = useFormCardTheme();
  const published = entry.status === "Published";
  const rows: { icon: IconType; label: string; value: string }[] = [
    { icon: Repeat, label: "Runs", value: `${FORM_MODE_LABELS[formMode(entry.schedule)]} · ${scheduleLabel(entry.schedule)}` },
    { icon: CheckCircle2, label: "Status", value: entry.archived ? "Archived" : published ? "Published" : "Draft" },
    ...(entry.version ? [{ icon: Tag, label: "Version", value: String(entry.version) }] : []),
    { icon: Clock, label: published ? "Published" : "Last edited", value: whenLabel(entry.updatedAt) },
  ];
  return <View style={[styles.mini, { backgroundColor: theme.neutral, borderColor: theme.border }, style]} testID="forms-library-details">
    <FormText kind="meta" color={theme.secondary} style={styles.sectionLabel} accessibilityRole="header">Details</FormText>
    {rows.map(({ icon: Icon, label, value }) => (
      <View key={label} style={styles.detailRow}>
        <Icon size={13} color={theme.secondary} />
        <FormText kind="meta" color={theme.secondary}>{label}:</FormText>
        <FormText kind="meta" color={theme.ink} style={styles.detailValue} numberOfLines={2}>{value}</FormText>
      </View>
    ))}
  </View>;
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 0, minHeight: 0 },
  grow: { flex: 1, minWidth: 0 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  headerActions: { flexDirection: "row", gap: 6 },
  roundButton: {
    width: formCardChrome.touchMin, height: formCardChrome.touchMin, borderRadius: 16, borderWidth: formCardChrome.cardBorderWidth,
    alignItems: "center", justifyContent: "center",
  },
  pill: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  pillText: { fontWeight: "600" },
  stats: { paddingVertical: 4 },
  statsRow: { flexDirection: "row" },
  stat: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 6, paddingVertical: 4 },
  statValue: { fontSize: 13, lineHeight: 16, fontWeight: "600" },
  statLabel: { fontSize: 10, lineHeight: 12 },
  tabStrip: { paddingVertical: 4 },
  tabs: { flexDirection: "row", gap: 2 },
  tab: { flex: 1, minHeight: 32, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  tabText: { fontWeight: "600" },
  scroll: { flex: 1, minHeight: 0 },
  body: { flexGrow: 1, padding: formCardChrome.bodyPad, gap: 12 },
  actions: { flexDirection: "row", gap: 6 },
  action: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  actionButton: { paddingHorizontal: 4 },
  fill: { flexGrow: 1, gap: 4 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sectionLabel: { fontWeight: "600", fontSize: 11, lineHeight: 14, letterSpacing: 0.2, textTransform: "uppercase" },
  link: { fontWeight: "600" },
  state: { paddingVertical: 12, gap: 8, alignItems: "flex-start" },
  response: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingVertical: 6 },
  avatar: { width: formCardChrome.headerIcon, height: formCardChrome.headerIcon, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  avatarText: { fontWeight: "700" },
  pair: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  half: { flex: 1, minWidth: 0 },
  mini: { padding: 10, gap: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  counts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  count: { gap: 1 },
  metric: { fontSize: 15, lineHeight: 18, fontWeight: "700", fontVariant: ["tabular-nums"] },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 10 },
  metricCell: { width: "33%", gap: 1 },
  detailValue: { flex: 1, fontWeight: "600" },
});
