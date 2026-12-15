import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, useColorScheme, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Archive, ArchiveRestore, BarChart3, CalendarClock, CheckCircle2, Copy, FileText, Layers, ListChecks, MoreHorizontal, Pencil, Play, Search, Trash2 } from "lucide-react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { workspaceColorsFor, workspaceSelection } from "@/components/workspace/workspace-colors";
import { tones } from "@/theme";
import { fitsFormPhoneSplit } from "@/lib/form-phone-layout";
import { hasCompletionFields } from "@/lib/form-answers";
import { FORM_MODES, FORM_MODE_LABELS, formMode, scheduleLabel, type FormMode } from "@/lib/form-schedule";
import type { FormDefinition, FormScheduleSummary } from "@/lib/forms";
import { FormCard, FormCardHeader, FormScreenBand, FormCardStrip, FormText, formCardChrome } from "./FormCard";
import { FormDetailPanel, type FormDetailAction } from "./FormDetailPanel";

export type FormLibraryEntry = {
  id: string;
  status: "Draft" | "Published";
  /** Archived templates stay in the library for managers but are hidden from members. */
  archived: boolean;
  definition: FormDefinition;
  metadata: string;
  updatedAt: string;
  version?: number;
  /** How it runs. Absent means on demand. */
  schedule?: FormScheduleSummary;
};

type Filter = "All" | "Published" | "Draft" | "Archived";
type ModeFilter = "All" | FormMode;
const filters: readonly Filter[] = ["All", "Published", "Draft", "Archived"];
const modeFilters: readonly ModeFilter[] = ["All", ...FORM_MODES];
const modeFilterLabel = (mode: ModeFilter) => (mode === "All" ? "All" : FORM_MODE_LABELS[mode]);
const titleOf = (entry: FormLibraryEntry) => entry.definition.title.trim() || "Untitled form";
/** The icon follows what the template is made of and how it runs, not a stored type. */
const iconOf = (entry: FormLibraryEntry) => (entry.schedule && formMode(entry.schedule) !== "on_demand" ? CalendarClock : hasCompletionFields(entry.definition) ? ListChecks : FileText);
const statusLabel = (entry: FormLibraryEntry) => (entry.archived ? "Archived" : entry.status);

export function FormLibraryView({
  teamId, userId, entries, canManage, pending, notice, create, duplicating, onBack, onOpen, onDelete, onDuplicate, onArchive,
}: {
  teamId: string;
  userId: string;
  entries: FormLibraryEntry[];
  canManage: boolean;
  pending: boolean;
  notice?: ReactNode;
  create?: ReactNode;
  onBack: () => void;
  duplicating: boolean;
  onOpen: (action: FormDetailAction, id: string, responseId?: string) => void;
  onDelete: (entry: FormLibraryEntry) => void;
  onDuplicate: (entry: FormLibraryEntry) => void;
  onArchive: (entry: FormLibraryEntry, archived: boolean) => void;
}) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const { width, height } = useWindowDimensions();
  const wide = fitsFormPhoneSplit(width, height);
  const [filter, setFilter] = useState<Filter>("All");
  const [modeFilter, setModeFilter] = useState<ModeFilter>("All");
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<string>();
  const [menu, setMenu] = useState<FormLibraryEntry>();
  const query = search.trim().toLocaleLowerCase();
  const visible = entries.filter((entry) => (
    (modeFilter === "All" || formMode(entry.schedule) === modeFilter) &&
    // "All" keeps archived templates out of the way; they have their own filter.
    (filter === "Archived" ? entry.archived : !entry.archived && (filter === "All" || entry.status === filter)) &&
    (!query || [titleOf(entry), entry.definition.description].some((text) => text.toLocaleLowerCase().includes(query)))
  ));
  const selected = visible.find((entry) => entry.id === selection) ?? visible[0];
  const scrollProps = { keyboardShouldPersistTaps: "handled" as const, keyboardDismissMode: "on-drag" as const };

  return <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.screen, { backgroundColor: theme.neutral }]} testID="workspace-forms-screen">
    <FormScreenBand onBack={onBack} testID="forms-library-header" />
    <View style={[styles.body, wide && styles.wide]} testID={wide ? "forms-library-split" : "forms-library-list"}>
      <FormCard style={styles.pane} testID="forms-library-card">
        <FormCardHeader
          icon={<FileText size={formCardChrome.headerGlyph} color={theme.accent} />}
          title="Forms & Checklists"
          meta="Build forms, standardize routines and track operational execution."
          actions={create}
        />
        <FormCardStrip style={styles.controls}>
          <View style={[styles.search, { backgroundColor: theme.control, borderColor: theme.border }]}>
            <Search size={15} color={theme.secondary} />
            <TextInput value={search} onChangeText={setSearch} placeholder="Search forms & checklists…" placeholderTextColor={theme.secondary}
              accessibilityLabel="Search forms and checklists" clearButtonMode="while-editing" returnKeyType="search"
              style={[styles.input, { color: theme.ink }]} testID="forms-library-search" />
          </View>
          <View style={[styles.segment, { borderColor: theme.border, backgroundColor: theme.control }]} accessibilityRole="tablist">
            {modeFilters.map((option) => {
              const on = option === modeFilter;
              return <Pressable key={option} onPress={() => setModeFilter(option)} accessibilityRole="tab" accessibilityState={{ selected: on }}
                style={[styles.segmentItem, on && { backgroundColor: workspaceSelection.gradient[1] }]} testID={`forms-mode-${option.replace("_", "-")}`}>
                <FormText kind="meta" color={on ? workspaceSelection.ink : theme.secondary} style={styles.filterText}>{modeFilterLabel(option)}</FormText>
              </Pressable>;
            })}
          </View>
          {canManage ? <View style={styles.filters}>
            {filters.map((option) => {
              const on = option === filter;
              return <Pressable key={option} onPress={() => setFilter(option)} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={[styles.filter, { backgroundColor: on ? workspaceSelection.gradient[1] : theme.control, borderColor: on ? workspaceSelection.gradient[1] : theme.border }]}
                testID={`forms-filter-${option.toLowerCase()}`}>
                <FormText kind="meta" color={on ? workspaceSelection.ink : theme.secondary} style={styles.filterText}>{option}</FormText>
              </Pressable>;
            })}
          </View> : null}
        </FormCardStrip>
        <ScrollView {...scrollProps} style={styles.scroll} contentContainerStyle={styles.list}>
          {notice}
          {!pending && !visible.length ? <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.soft }]}><FileText size={16} color={theme.plum} /></View>
            <FormText kind="rowTitle" color={theme.ink} style={styles.center}>{query || modeFilter !== "All" ? "No matching templates" : filter === "Archived" ? "Nothing archived" : filter === "Draft" ? "No drafts yet" : filter === "Published" || !canManage ? "Nothing published yet" : "Nothing here yet"}</FormText>
            <FormText kind="supporting" color={theme.secondary} style={styles.center}>{query || modeFilter !== "All" ? "Try a different search or filter." : filter === "Archived" ? "Archived forms and checklists appear here." : filter === "Published" || !canManage ? "Published forms and checklists will appear here." : "Use New to start from scratch or a template."}</FormText>
          </View> : null}
          {visible.map((entry, index) => {
            const active = wide && selected?.id === entry.id;
            const published = entry.status === "Published";
            const Icon = iconOf(entry);
            return <View key={entry.id} style={[styles.entry, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]}>
              <View style={[styles.row, active && { backgroundColor: theme.soft }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${statusLabel(entry)}, ${scheduleLabel(entry.schedule)}: ${titleOf(entry)}`}
                accessibilityState={wide ? { selected: active } : undefined}
                onPress={() => wide ? setSelection(entry.id) : onOpen(published && !entry.archived ? "fill" : "edit", entry.id)}
                style={styles.rowMain}
                testID={`forms-${entry.status.toLowerCase()}-${entry.id}`}>
                <View style={[styles.tile, { backgroundColor: active ? theme.control : theme.soft }]}><Icon size={16} color={active ? theme.accent : theme.plum} /></View>
                <View style={styles.grow}>
                  <View style={styles.titleLine}>
                    <FormText kind="rowTitle" color={theme.ink} numberOfLines={2} style={styles.grow}>{titleOf(entry)}</FormText>
                    <View style={[styles.badge, { backgroundColor: published && !entry.archived ? tones.success.bg : theme.neutral }]}>
                      {entry.archived ? <Archive size={10} color={theme.secondary} /> : published ? <CheckCircle2 size={11} color={tones.success.fg} /> : <Pencil size={10} color={theme.secondary} />}
                      <FormText kind="meta" color={published && !entry.archived ? tones.success.fg : theme.secondary} style={styles.badgeText}>{statusLabel(entry)}</FormText>
                    </View>
                  </View>
                  {entry.definition.description.trim() ? <FormText kind="supporting" color={theme.secondary} numberOfLines={1}>{entry.definition.description}</FormText> : null}
                  <FormText kind="meta" color={theme.secondary} numberOfLines={2}>{`${scheduleLabel(entry.schedule)} · ${entry.metadata}`}</FormText>
                </View>
              </Pressable>
              {canManage ? <Pressable accessibilityRole="button" accessibilityLabel={`More actions for ${titleOf(entry)}`}
                onPress={() => setMenu(entry)} hitSlop={6} style={styles.more} testID={`forms-menu-${entry.id}`}>
                <MoreHorizontal size={18} color={theme.secondary} />
              </Pressable> : null}
              </View>
            </View>;
          })}
        </ScrollView>
      </FormCard>
      {wide ? selected ? <FormDetailPanel key={selected.id} teamId={teamId} userId={userId} entry={selected} canManage={canManage}
        duplicating={duplicating} onOpen={onOpen} onDelete={onDelete} onDuplicate={onDuplicate} onArchive={onArchive} /> : <FormCard style={styles.pane} testID="forms-library-panel-empty">
        <FormCardHeader icon={<Layers size={formCardChrome.headerGlyph} color={theme.accent} />} title="Form details"
          meta={pending ? "Loading forms…" : entries.length ? "Nothing to show yet" : canManage ? "Create your first template" : "No form selected"} />
        <View style={styles.placeholder}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.soft }]}><FileText size={16} color={theme.plum} /></View>
          <FormText kind="rowTitle" color={theme.ink} style={styles.center}>
            {entries.length ? "Nothing selected" : canManage ? "Create your first template" : "Nothing here yet"}
          </FormText>
          <FormText kind="supporting" color={theme.secondary} style={styles.center}>
            {entries.length ? "Choose a template on the left to see its details." : canManage ? "Use New to get started. Details, responses and activity will show here." : "Published forms and checklists will appear here."}
          </FormText>
        </View>
      </FormCard> : null}
    </View>
    <AlenioBottomSheet visible={Boolean(menu)} title={menu ? titleOf(menu) : ""} subtitle={menu ? `${scheduleLabel(menu.schedule)} · ${statusLabel(menu)}` : undefined} compact onClose={() => setMenu(undefined)} testID="forms-menu-sheet">
      {menu ? <View>
        {([
          { label: "Edit", icon: Pencil, show: canManage, run: () => onOpen("edit", menu.id), id: "edit" },
          { label: "View responses", icon: BarChart3, show: canManage && menu.status === "Published", run: () => onOpen("responses", menu.id), id: "responses" },
          { label: "Fill out", icon: Play, show: menu.status === "Published" && !menu.archived, run: () => onOpen("fill", menu.id), id: "fill" },
          { label: "Duplicate", icon: Copy, show: canManage, run: () => onDuplicate(menu), id: "duplicate" },
          { label: menu.archived ? "Restore" : "Archive", icon: menu.archived ? ArchiveRestore : Archive, show: canManage, run: () => onArchive(menu, !menu.archived), id: "archive" },
          { label: "Delete", icon: Trash2, show: canManage, run: () => onDelete(menu), id: "delete", danger: true },
        ] as const).filter((item) => item.show).map((item, index) => {
          const Icon = item.icon;
          const ink = "danger" in item ? tones.danger.fg : theme.ink;
          return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label}
            onPress={() => { setMenu(undefined); setTimeout(item.run, 250); }}
            style={[styles.menuRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider }]}
            testID={`forms-menu-${item.id}-${menu.id}`}>
            <Icon size={14} color={ink} />
            <FormText kind="rowTitle" color={ink} style={styles.menuText}>{item.label}</FormText>
          </Pressable>;
        })}
      </View> : null}
    </AlenioBottomSheet>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, width: "100%", maxWidth: 740, alignSelf: "center", paddingHorizontal: 16, paddingVertical: 12 },
  wide: { flexDirection: "row", maxWidth: 1180, gap: 12 },
  pane: { flex: 1, minWidth: 0, minHeight: 0 },
  scroll: { flex: 1, minHeight: 0 },
  list: { padding: formCardChrome.bodyPad, gap: 0 },
  controls: { gap: 6, paddingVertical: 8 },
  grow: { flex: 1, minWidth: 0, gap: 1 },
  tile: { width: formCardChrome.headerIcon, height: formCardChrome.headerIcon, borderRadius: formCardChrome.headerIconRadius, alignItems: "center", justifyContent: "center" },
  search: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, minHeight: 36, borderRadius: 10, borderWidth: 1, gap: 6 },
  input: { flex: 1, minHeight: 34, fontSize: 13 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  segment: { flexDirection: "row", borderWidth: 1, borderRadius: 10, padding: 2, gap: 2 },
  segmentItem: { flex: 1, minHeight: 26, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  filter: { minHeight: 28, justifyContent: "center", paddingHorizontal: 12, borderWidth: 1, borderRadius: 14 },
  filterText: { fontWeight: "600" },
  entry: { paddingVertical: 2 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: 6, gap: 4, borderRadius: 10 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-start", gap: 8, paddingVertical: 8 },
  titleLine: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  more: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, paddingHorizontal: 2 },
  menuText: { fontSize: 13, lineHeight: 17, fontWeight: "600" },
  badge: { flexDirection: "row", alignItems: "center", borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3, gap: 4 },
  badgeText: { fontWeight: "600" },
  empty: { alignItems: "center", gap: 6, paddingVertical: 16 },
  emptyIcon: { width: formCardChrome.headerIcon, height: formCardChrome.headerIcon, borderRadius: formCardChrome.headerIconRadius, alignItems: "center", justifyContent: "center" },
  center: { textAlign: "center" },
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, padding: 24 },
});
