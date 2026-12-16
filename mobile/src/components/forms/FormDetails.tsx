import { useState, type ComponentType } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  Archive, ArchiveRestore, CheckCircle2, ChevronRight, ClipboardList, Clock, Copy, Download, FileText, Layers, List, ListChecks, MoreHorizontal, Pencil, Trash2,
} from "lucide-react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { Button } from "@/components/ui";
import { workspaceColors } from "@/components/workspace/workspace-colors";
import { overviewChrome, WS } from "@/components/workspace/workspace-ui";
import { hasCompletionFields } from "@/lib/form-answers";
import { shareFormResponsesCsv } from "@/lib/form-export";
import { submissionCounts, whenLabel } from "@/lib/form-library-stats";
import { formsApi, formsKey, type FormAnalytics, type FormResponse } from "@/lib/forms";
import { FormText, useFormCardTheme } from "./FormCard";
import type { FormLibraryEntry } from "./FormLibraryView";
import { FormStatusBadge } from "./FormStatusBadge";

export type Tab = "Responses" | "Activity";
type IconType = ComponentType<{ size?: number; color?: string }>;

export type FormDetailAction = "details" | "edit" | "fill" | "responses" | "response";

const titleOf = (entry: FormLibraryEntry) => entry.definition.title.trim() || "Untitled form";

/**
 * A reusable form in the library: status, responses, and activity. "Complete form" works any time
 * for anyone allowed. Due work will come from Tasks linking a form later.
 */
export function FormDetails({
  teamId, userId, entry, canManage, initialTab, compact = false, duplicating, onOpen, onDelete, onDuplicate, onArchive,
}: {
  teamId: string;
  userId: string;
  entry: FormLibraryEntry;
  canManage: boolean;
  /** Which tab to land on when opening details. */
  initialTab?: Tab;
  compact?: boolean;
  duplicating: boolean;
  onOpen: (action: FormDetailAction, id: string, responseId?: string) => void;
  onDelete: (entry: FormLibraryEntry) => void;
  onDuplicate: (entry: FormLibraryEntry) => void;
  onArchive: (entry: FormLibraryEntry, archived: boolean) => void;
}) {
  const theme = useFormCardTheme();
  const published = entry.status === "Published";
  const completion = hasCompletionFields(entry.definition);
  const hasResponses = canManage && published;
  const tabs: Tab[] = hasResponses ? ["Responses", "Activity"] : [];
  const [tab, setTab] = useState<Tab>(initialTab ?? "Responses");
  const active = tabs.includes(tab) ? tab : tabs[0];
  const [menuOpen, setMenuOpen] = useState(false);
  const responses = useQuery({
    queryKey: [...formsKey(userId, teamId), "responses", entry.id],
    queryFn: () => formsApi.responses(teamId, entry.id),
    enabled: hasResponses,
    // The app skips refetching on mount, but responses change from other screens.
    refetchOnMount: "always",
  });
  const analytics = useQuery({
    queryKey: [...formsKey(userId, teamId), "analytics", entry.id],
    queryFn: () => formsApi.analytics(teamId, entry.id),
    enabled: hasResponses && active === "Activity",
  });
  const counts = submissionCounts(responses.data ?? []);
  const description = entry.definition.description.trim();
  const Glyph = completion ? ListChecks : FileText;
  const menu = canManage ? <Pressable accessibilityRole="button" accessibilityLabel={`More actions for ${titleOf(entry)}`}
    accessibilityState={{ expanded: menuOpen }} onPress={() => setMenuOpen(true)}
    style={[styles.more, compact && styles.headerMore]} testID="forms-details-menu">
    <MoreHorizontal size={compact ? 17 : 19} color={theme.secondary} />
  </Pressable> : null;
  const submissionStats = hasResponses ? <View style={[styles.statsStrip, { borderColor: theme.divider }]} testID="forms-submissions-summary">
    {([["Today", counts.today], ["Last 7 days", counts.week], ["All time", counts.total]] as const).map(([label, value]) => (
      <View key={label} style={styles.statCell}>
        <FormText kind="rowTitle" color={theme.ink} style={styles.statValue}>{responses.isSuccess ? value : "–"}</FormText>
        <FormText kind="meta" color={theme.secondary} style={styles.statLabel}>{label}</FormText>
      </View>
    ))}
  </View> : null;

  return <View style={[styles.card, { backgroundColor: theme.surface }]} testID="forms-library-panel">
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.body, compact && styles.compactBody]} nestedScrollEnabled testID="forms-library-detail">
      <View style={styles.header} testID={compact ? "forms-details-header-block" : undefined}>
        <View style={[styles.headerIcon, compact && styles.compactIcon, { backgroundColor: theme.soft }]}>
          <Glyph size={compact ? overviewChrome.headerGlyph : 22} color={theme.accent} />
        </View>
        <View style={[styles.grow, styles.headerCopy]}>
          <FormText kind="heading" color={theme.ink} accessibilityRole="header" style={compact ? styles.compactTitle : styles.title}>{titleOf(entry)}</FormText>
          <FormStatusBadge status={entry.status} archived={entry.archived} size={compact ? "sm" : "md"} />
        </View>
        {menu}
      </View>

      {description ? <FormText kind="supporting" color={theme.secondary} style={styles.metaCopy} numberOfLines={compact ? 3 : undefined} testID="forms-details-description">{description}</FormText> : null}

      {(published && !entry.archived) || canManage ? <View style={styles.actions}>
        {published && !entry.archived ? <DetailToolbarButton primary label="Complete form" onPress={() => onOpen("fill", entry.id)} testID="forms-library-fill" /> : null}
        {canManage ? <DetailToolbarButton primary={!published || entry.archived} icon={Pencil} label="Edit" onPress={() => onOpen("edit", entry.id)} testID="forms-library-edit" /> : null}
      </View> : null}

      {submissionStats}

      {tabs.length ? <View style={[styles.tabs, { borderColor: theme.border }]} accessibilityRole="tablist">
        {tabs.map((name) => {
          const on = name === active;
          return <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(name)}
            style={[styles.tab, { borderBottomColor: on ? theme.accent : "transparent" }]} testID={`forms-tab-${name.toLowerCase()}`}>
            <FormText kind="meta" color={on ? theme.accent : theme.secondary} style={on ? styles.tabText : undefined}>{name}</FormText>
          </Pressable>;
        })}
      </View> : null}

      {active === "Responses" ? <View style={[styles.fill, compact && styles.responsesPane]}>
        {responses.isSuccess && responses.data.length > 0 ? <View style={styles.between}>
          <FormText kind="meta" color={theme.secondary} style={styles.sectionLabel} accessibilityRole="header">Recent responses</FormText>
          <Pressable accessibilityRole="link" accessibilityLabel="View all responses" onPress={() => onOpen("responses", entry.id)} hitSlop={8} testID="forms-view-responses">
            <FormText kind="meta" color={theme.accent} style={styles.link}>View all</FormText>
          </Pressable>
        </View> : null}
        <ResponseList query={responses} limit={3} compact={compact} onOpen={(responseId) => onOpen("response", entry.id, responseId)} />
      </View> : null}

      {active === "Activity" ? <View style={styles.fill}>
        <AnalyticsView query={analytics} onExport={() => shareFormResponsesCsv(teamId, entry.id)} />
      </View> : null}

      {!hasResponses ? <DetailsCard entry={entry} /> : null}
    </ScrollView>
    {canManage ? <AlenioBottomSheet visible={menuOpen} title={titleOf(entry)} compact showCloseButton onClose={() => setMenuOpen(false)} testID="forms-details-menu-sheet">
      <View>
        {([
          { id: "duplicate", label: "Duplicate", icon: Copy, run: () => onDuplicate(entry), disabled: duplicating },
          { id: "archive", label: entry.archived ? "Restore" : "Archive", icon: entry.archived ? ArchiveRestore : Archive, run: () => onArchive(entry, !entry.archived) },
          { id: "delete", label: "Delete", icon: Trash2, run: () => onDelete(entry), danger: true },
        ] as const).map((item, index) => {
          const Icon = item.icon;
          const ink = "danger" in item ? theme.overdue : theme.ink;
          return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label}
            disabled={"disabled" in item && item.disabled}
            onPress={() => { setMenuOpen(false); setTimeout(item.run, 250); }}
            style={[styles.menuRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]}
            testID={`forms-${item.id}-${entry.id}`}>
            <Icon size={15} color={ink} />
            <FormText kind="rowTitle" color={ink} style={styles.menuText}>{item.label}</FormText>
          </Pressable>;
        })}
      </View>
    </AlenioBottomSheet> : null}
  </View>;
}

function DetailToolbarButton({ primary = false, icon: Icon, label, onPress, testID }: {
  primary?: boolean;
  icon?: IconType;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const theme = useFormCardTheme();
  const ink = primary ? "#FFFFFF" : theme.ink;
  return <Pressable accessibilityRole="button" onPress={onPress} testID={testID}
    style={[styles.actionButton, primary
      ? { backgroundColor: workspaceColors.light.plum, borderColor: workspaceColors.light.plum }
      : { backgroundColor: theme.surface, borderColor: theme.border }]}>
    {Icon ? <Icon size={13} color={ink} /> : null}
    <FormText color={ink} style={styles.toolbarLabel}>{label}</FormText>
  </Pressable>;
}

function PanelEmpty({ icon: Icon, title, body, testID }: { icon: IconType; title: string; body: string; testID: string }) {
  const theme = useFormCardTheme();
  return <View style={styles.panelEmpty} testID={testID}>
    <View style={[styles.emptyIcon, { backgroundColor: theme.neutral }]}><Icon size={22} color={theme.secondary} /></View>
    <FormText kind="rowTitle" color={theme.ink} style={styles.emptyTitle}>{title}</FormText>
    <FormText kind="supporting" color={theme.secondary} style={styles.emptyBody}>{body}</FormText>
  </View>;
}

function ResponseList({ query, limit, compact, onOpen }: {
  query: UseQueryResult<FormResponse[]>;
  limit: number;
  compact: boolean;
  onOpen: (responseId: string) => void;
}) {
  const theme = useFormCardTheme();
  if (query.isPending) return <ActivityIndicator color={theme.accent} accessibilityLabel="Loading responses" style={styles.state} testID="forms-responses-loading" />;
  if (query.isError) return <View style={styles.state} testID="forms-responses-error">
    <FormText kind="supporting" color={theme.secondary}>Couldn’t load responses.</FormText>
    <Button size="sm" variant="secondary" label="Try again" onPress={() => void query.refetch()} testID="forms-responses-retry" />
  </View>;
  if (!query.data.length) return <PanelEmpty icon={ClipboardList} title="No responses yet"
    body="Submitted responses will appear here." testID="forms-responses-empty" />;
  return <View>
    {query.data.slice(0, limit).map((response, index) => (
      <Pressable key={response.id} accessibilityRole="button" onPress={() => onOpen(response.id)}
        accessibilityLabel={`Response from ${response.submittedByName || "workspace member"}`}
        style={[styles.response, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]}
        testID={`forms-recent-${response.id}`}>
        <CheckCircle2 size={compact ? 14 : 16} color={theme.successInk} />
        <View style={styles.grow}>
          <FormText kind="rowTitle" color={theme.ink} style={styles.compactRowTitle} numberOfLines={1}>{response.submittedByName || "Workspace member"}</FormText>
          <FormText kind="meta" color={theme.secondary} style={styles.compactMeta} numberOfLines={1}>{whenLabel(response.submittedAt)} · Submitted</FormText>
        </View>
        <ChevronRight size={13} color={theme.secondary} />
      </Pressable>
    ))}
  </View>;
}


function AnalyticsView({ query, onExport }: { query: UseQueryResult<FormAnalytics>; onExport: () => Promise<void> }) {
  const theme = useFormCardTheme();
  const [exporting, setExporting] = useState<"idle" | "busy" | "failed">("idle");
  if (query.isPending) return <ActivityIndicator color={theme.accent} accessibilityLabel="Loading analytics" style={styles.state} testID="forms-analytics-loading" />;
  if (query.isError) return <View style={styles.state} testID="forms-analytics-error">
    <FormText kind="supporting" color={theme.secondary}>Couldn’t load analytics.</FormText>
    <Button size="sm" variant="secondary" label="Try again" onPress={() => void query.refetch()} testID="forms-analytics-retry" />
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
        onPress={() => { setExporting("busy"); onExport().then(() => setExporting("idle"), () => setExporting("failed")); }}
        icon={<Download size={13} color={theme.secondary} />} testID="forms-export-csv" />
    </View>
    {data.fields.length && data.totalResponses ? data.fields.map((field, index) => (
      <View key={field.fieldId} style={[styles.response, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]} testID={`forms-analytics-field-${field.fieldId}`}>
        <View style={styles.grow}>
          <FormText kind="rowTitle" color={theme.ink} numberOfLines={2}>{field.label || "Untitled"}</FormText>
          <FormText kind="meta" color={theme.secondary} numberOfLines={2}>{line(field)}</FormText>
        </View>
      </View>
    )) : <FormText kind="supporting" color={theme.secondary} style={styles.state} testID="forms-analytics-empty">Analytics appear once there are responses.</FormText>}
  </View>;
}

function DetailsCard({ entry, style }: { entry: FormLibraryEntry; style?: object }) {
  const theme = useFormCardTheme();
  const published = entry.status === "Published";
  const sections = entry.definition.sections.length;
  const rows: { icon: IconType; label: string; value: string }[] = [
    { icon: CheckCircle2, label: "Status", value: entry.archived ? "Archived" : published ? "Published" : "Draft" },
    { icon: Layers, label: "Sections", value: String(sections) },
    ...(entry.version ? [{ icon: List, label: "Version", value: String(entry.version) }] : []),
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
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerIcon: { width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  compactIcon: { width: overviewChrome.headerIcon, height: overviewChrome.headerIcon, borderRadius: overviewChrome.headerIconRadius },
  headerCopy: { gap: 6 },
  title: { fontSize: 18, lineHeight: 23 },
  compactTitle: { fontSize: 16, lineHeight: 20, fontWeight: "700" },
  metaCopy: { fontSize: WS.body, lineHeight: 15 },
  tabs: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, marginTop: 2 },
  tab: { paddingHorizontal: 4, paddingVertical: 10, marginRight: 16, borderBottomWidth: 2 },
  tabText: { fontWeight: "700" },
  scroll: { flex: 1, minHeight: 0 },
  body: { padding: 16, gap: 12 },
  compactBody: { gap: 14, flexGrow: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  actionButton: {
    flex: 1, minHeight: 40, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 12,
  },
  toolbarLabel: { flexShrink: 1, fontSize: 13, lineHeight: 16, fontWeight: "600" },
  statsStrip: {
    flexDirection: "row", justifyContent: "space-between", gap: 8,
    paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  statCell: { flex: 1, gap: 2, alignItems: "center" },
  statValue: { fontSize: 18, lineHeight: 22, fontWeight: "700", fontVariant: ["tabular-nums"] },
  statLabel: { fontSize: WS.meta, lineHeight: 13 },
  compactMeta: { fontSize: WS.meta, lineHeight: 13 },
  compactRowTitle: { fontSize: WS.title, lineHeight: 17, fontWeight: WS.titleWeight },
  fill: { gap: 4 },
  responsesPane: { flexGrow: 1 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sectionLabel: { fontWeight: "700", fontSize: 10, lineHeight: 13, letterSpacing: 0.4, textTransform: "uppercase" },
  link: { fontWeight: "700", fontSize: WS.meta, lineHeight: 13 },
  state: { paddingVertical: 10, gap: 8, alignItems: "flex-start" },
  panelEmpty: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 28, paddingHorizontal: 16 },
  emptyIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 24, marginBottom: 4 },
  emptyTitle: { textAlign: "center" },
  emptyBody: { textAlign: "center", maxWidth: 260 },
  response: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, paddingVertical: 5 },
  mini: { padding: 10, gap: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  detailValue: { flex: 1, fontWeight: "600" },
  more: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  headerMore: { width: overviewChrome.touchMin, height: overviewChrome.touchMin },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, paddingHorizontal: 2 },
  menuText: { fontSize: 13, lineHeight: 17, fontWeight: "600" },
});
