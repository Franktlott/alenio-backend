import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, useColorScheme, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Archive, ArchiveRestore, BarChart3, CalendarClock, Copy, FileText, Layers, ListChecks, MoreHorizontal, Pencil, Play, Search, Trash2 } from "lucide-react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { Button } from "@/components/ui";
import { workspaceColorsFor } from "@/components/workspace/workspace-colors";
import { tones } from "@/theme";
import { fitsFormPhoneSplit } from "@/lib/form-phone-layout";
import { hasCompletionFields } from "@/lib/form-answers";
import { formMode, scheduleLabel } from "@/lib/form-schedule";
import {
  NO_FILTERS, activeFilterCount, filterLibrary, resultCountLabel, sortLibrary,
  type LibraryFilters, type LibrarySort,
} from "@/lib/form-library-filters";
import type { FormDefinition, FormScheduleSummary } from "@/lib/forms";
import { FormCard, FormCardHeader, FormScreenBand, FormText, formCardChrome } from "./FormCard";
import { FormDetailPanel, type FormDetailAction } from "./FormDetailPanel";
import { CONTROL_HEIGHT, CONTROL_RADIUS, FilterButton, FilterChips, FilterPopover, FilterSheet, SortControl, SortSheet } from "./FormLibraryFilters";
import { FormPrimaryButton } from "./FormScreenChrome";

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

const titleOf = (entry: FormLibraryEntry) => entry.definition.title.trim() || "Untitled form";
/** The icon follows what the template is made of and how it runs, not a stored type. */
const iconOf = (entry: FormLibraryEntry) => (entry.schedule && formMode(entry.schedule) !== "on_demand" ? CalendarClock : hasCompletionFields(entry.definition) ? ListChecks : FileText);
const statusLabel = (entry: FormLibraryEntry) => (entry.archived ? "Archived" : entry.status);
/** Filters become an anchored popover once there is room for one; phones get a bottom sheet. */
const POPOVER_MIN_WIDTH = 700;

export function FormLibraryView({
  teamId, userId, entries, canManage, pending, notice, create, duplicating, onBack, onOpen, onDelete, onDuplicate, onArchive, onCreate, onTemplates,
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
  /** Opens the Create sheet. Shown in the empty state for managers. */
  onCreate?: () => void;
  /** Opens the Create sheet on its templates step. */
  onTemplates?: () => void;
}) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const { width, height } = useWindowDimensions();
  const wide = fitsFormPhoneSplit(width, height);
  const popover = width >= POPOVER_MIN_WIDTH;
  const [applied, setApplied] = useState<LibraryFilters>(NO_FILTERS);
  const [draft, setDraft] = useState<LibraryFilters>(NO_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sort, setSort] = useState<LibrarySort>("updated");
  const [sortOpen, setSortOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<string>();
  const [menu, setMenu] = useState<FormLibraryEntry>();
  const query = search.trim();
  const filtered = activeFilterCount(applied) > 0 || Boolean(query);
  const visible = sortLibrary(filterLibrary(entries, applied, search), sort);
  const selected = visible.find((entry) => entry.id === selection) ?? visible[0];
  const scrollProps = { keyboardShouldPersistTaps: "handled" as const, keyboardDismissMode: "on-drag" as const };
  const hasEntries = entries.length > 0;
  // The first-run state only makes sense once we know the workspace really has nothing.
  const firstRun = !pending && !hasEntries;
  const hasActive = entries.some((entry) => !entry.archived);

  const openFilters = () => { setDraft(applied); setFilterOpen(true); };
  const closeFilters = () => setFilterOpen(false);
  const applyFilters = () => { setApplied(draft); setFilterOpen(false); };
  const clearAll = () => { setApplied(NO_FILTERS); setSearch(""); };

  const header = <View style={styles.header} testID="forms-library-header-block">
    <View style={styles.headerCopy}>
      <FormText kind="heading" color={theme.ink} accessibilityRole="header" numberOfLines={1} style={styles.title}>Forms & Checklists</FormText>
      <FormText kind="supporting" color={theme.secondary} numberOfLines={2}>Standardize routines and track execution.</FormText>
    </View>
    {create}
  </View>;

  const emptyState = (icon: ReactNode, title: string, body: string, actions?: ReactNode, testID?: string, fill = false) => (
    <View style={[styles.empty, fill && styles.emptyFill]} testID={testID}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.surface, borderColor: theme.border }]}>{icon}</View>
      <FormText kind="heading" color={theme.ink} style={styles.center}>{title}</FormText>
      <FormText kind="supporting" color={theme.secondary} style={[styles.center, styles.emptyBody]}>{body}</FormText>
      {actions ? <View style={styles.emptyActions}>{actions}</View> : null}
    </View>
  );

  return <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.screen, { backgroundColor: theme.neutral }]} testID="workspace-forms-screen">
    <FormScreenBand onBack={onBack} testID="forms-library-header" />
    <View style={[styles.body, wide && hasEntries && styles.wide]} testID={wide ? "forms-library-split" : "forms-library-list"}>
      <View style={styles.pane} testID="forms-library-pane">
        {header}
        {notice ? <View style={styles.notice}>{notice}</View> : null}

        {firstRun ? (canManage
          ? emptyState(<ListChecks size={22} color={theme.plum} />, "Create your first form or checklist",
            "Build custom forms and repeatable routines to keep your operations running smoothly.",
            <>
              <FormPrimaryButton label="Create new" onPress={onCreate} fullWidth testID="forms-empty-create" />
              <Button label="Browse templates" variant="secondary" onPress={onTemplates} fullWidth testID="forms-empty-templates" />
            </>, "forms-empty-first-run", true)
          : emptyState(<FileText size={22} color={theme.plum} />, "Nothing here yet", "Published forms and checklists will appear here.", undefined, "forms-empty-first-run", true)
        ) : null}

        {hasEntries ? <>
          <View style={styles.controls}>
            <View style={styles.controlRow}>
              <View style={[styles.search, { backgroundColor: theme.control, borderColor: theme.border }]}>
                <Search size={16} color={theme.secondary} />
                <TextInput value={search} onChangeText={setSearch} placeholder="Search forms & checklists" placeholderTextColor={theme.secondary}
                  accessibilityLabel="Search forms and checklists" clearButtonMode="while-editing" returnKeyType="search"
                  style={[styles.input, { color: theme.ink }]} testID="forms-library-search" />
              </View>
              <FilterButton filters={applied} open={filterOpen} onPress={filterOpen ? closeFilters : openFilters} />
              {popover && filterOpen ? <FilterPopover draft={draft} onChange={setDraft} onReset={() => setDraft(NO_FILTERS)} onApply={applyFilters} showStatus={canManage} /> : null}
            </View>
          </View>
          <FilterChips filters={applied} onRemove={(key) => setApplied({ ...applied, [key]: "All" })} onClear={() => setApplied(NO_FILTERS)} />
          <View style={styles.utility}>
            <FormText kind="supporting" color={theme.secondary} testID="forms-library-count">{resultCountLabel(visible.length)}</FormText>
            <SortControl sort={sort} onPress={() => setSortOpen(true)} />
          </View>
          {popover && filterOpen ? <Pressable style={styles.backdrop} onPress={closeFilters} accessibilityLabel="Close filters" testID="forms-filter-backdrop" /> : null}
          <ScrollView {...scrollProps} style={styles.scroll} contentContainerStyle={styles.list}>
            {!pending && !visible.length ? (filtered
              ? emptyState(<Search size={20} color={theme.plum} />, "No matching results", "Try a different search, or clear your filters to see everything.",
                <Button label="Clear filters" variant="secondary" onPress={clearAll} testID="forms-clear-filters" />, "forms-empty-no-match")
              : hasActive
                ? emptyState(<FileText size={20} color={theme.plum} />, "Nothing here yet", "Published forms and checklists will appear here.", undefined, "forms-empty-none")
                : emptyState(<Archive size={20} color={theme.plum} />, "Everything is archived", "Archived forms and checklists are hidden by default.",
                  <Button label="View archived" variant="secondary" onPress={() => setApplied({ ...NO_FILTERS, status: "Archived" })} testID="forms-view-archived" />, "forms-empty-archived")
            ) : null}
            {visible.map((entry) => {
              const active = wide && selected?.id === entry.id;
              const published = entry.status === "Published";
              const Icon = iconOf(entry);
              return <View key={entry.id} style={[styles.row, { backgroundColor: theme.surface, borderColor: active ? theme.accent : theme.border }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${statusLabel(entry)}, ${scheduleLabel(entry.schedule)}: ${titleOf(entry)}`}
                  accessibilityState={wide ? { selected: active } : undefined}
                  onPress={() => wide ? setSelection(entry.id) : onOpen(published && !entry.archived ? "fill" : "edit", entry.id)}
                  style={styles.rowMain}
                  testID={`forms-${entry.status.toLowerCase()}-${entry.id}`}>
                  <View style={[styles.tile, { backgroundColor: theme.neutral }]}><Icon size={16} color={theme.plum} /></View>
                  <View style={styles.grow}>
                    <FormText kind="rowTitle" color={theme.ink} numberOfLines={2}>{titleOf(entry)}</FormText>
                    {entry.definition.description.trim() ? <FormText kind="supporting" color={theme.secondary} numberOfLines={1}>{entry.definition.description}</FormText> : null}
                    <FormText kind="meta" color={theme.secondary} numberOfLines={2}>
                      <FormText kind="meta" color={published && !entry.archived ? tones.success.fg : theme.secondary} style={styles.status}>{statusLabel(entry)}</FormText>
                      {` · ${scheduleLabel(entry.schedule)} · ${entry.metadata}`}
                    </FormText>
                  </View>
                </Pressable>
                {canManage ? <Pressable accessibilityRole="button" accessibilityLabel={`More actions for ${titleOf(entry)}`}
                  onPress={() => setMenu(entry)} hitSlop={6} style={styles.more} testID={`forms-menu-${entry.id}`}>
                  <MoreHorizontal size={18} color={theme.secondary} />
                </Pressable> : null}
              </View>;
            })}
          </ScrollView>
        </> : null}
      </View>
      {wide && hasEntries ? selected ? <FormDetailPanel key={selected.id} teamId={teamId} userId={userId} entry={selected} canManage={canManage}
        duplicating={duplicating} onOpen={onOpen} onDelete={onDelete} onDuplicate={onDuplicate} onArchive={onArchive} /> : <FormCard style={styles.detailPane} testID="forms-library-panel-empty">
        <FormCardHeader icon={<Layers size={formCardChrome.headerGlyph} color={theme.accent} />} title="Form details"
          meta={pending ? "Loading forms…" : "Nothing to show"} />
        <View style={styles.placeholder}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.surface, borderColor: theme.border }]}><FileText size={18} color={theme.plum} /></View>
          <FormText kind="rowTitle" color={theme.ink} style={styles.center}>Nothing selected</FormText>
          <FormText kind="supporting" color={theme.secondary} style={styles.center}>
            {visible.length ? "Choose a template on the left to see its details." : "No forms or checklists match the current filters."}
          </FormText>
        </View>
      </FormCard> : null}
    </View>
    {!popover ? <FilterSheet visible={filterOpen} draft={draft} onChange={setDraft} onReset={() => setDraft(NO_FILTERS)} onApply={applyFilters} onClose={closeFilters} showStatus={canManage} /> : null}
    <SortSheet visible={sortOpen} sort={sort} onPick={(next) => { setSort(next); setSortOpen(false); }} onClose={() => setSortOpen(false)} />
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
  body: { flex: 1, width: "100%", maxWidth: 740, alignSelf: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  wide: { flexDirection: "row", maxWidth: 1180, gap: 16 },
  pane: { flex: 1, minWidth: 0, minHeight: 0, gap: 12 },
  detailPane: { flex: 1, minWidth: 0, minHeight: 0 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerCopy: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  notice: { gap: 8 },
  // Above the list and the backdrop so the popover can overlap both.
  controls: { zIndex: 10, elevation: 10 },
  controlRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  search: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, height: CONTROL_HEIGHT, borderRadius: CONTROL_RADIUS, borderWidth: 1, gap: 8 },
  input: { flex: 1, height: CONTROL_HEIGHT, fontSize: 14, paddingVertical: 0 },
  utility: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 24 },
  backdrop: { ...StyleSheet.absoluteFill, zIndex: 5, elevation: 5 },
  scroll: { flex: 1, minHeight: 0, zIndex: 1 },
  list: { gap: 8, paddingBottom: 24 },
  grow: { flex: 1, minWidth: 0, gap: 1 },
  tile: { width: formCardChrome.headerIcon, height: formCardChrome.headerIcon, borderRadius: formCardChrome.headerIconRadius, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", minHeight: 60, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 12, paddingRight: 4, gap: 4 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 11 },
  status: { fontWeight: "600" },
  more: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, paddingHorizontal: 2 },
  menuText: { fontSize: 13, lineHeight: 17, fontWeight: "600" },
  empty: { alignItems: "center", gap: 6, paddingVertical: 32, paddingHorizontal: 12 },
  emptyFill: { flex: 1, justifyContent: "center", paddingVertical: 0, paddingBottom: 48 },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  emptyBody: { maxWidth: 300 },
  emptyActions: { width: "100%", maxWidth: 280, gap: 8, marginTop: 14, alignItems: "center" },
  center: { textAlign: "center" },
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, padding: 24 },
});
