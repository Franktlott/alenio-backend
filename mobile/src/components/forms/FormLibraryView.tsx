import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, useColorScheme, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Archive, ArchiveRestore, Check, Copy, FileText, Info, ListChecks, MoreHorizontal, Search, SlidersHorizontal, Trash2 } from "lucide-react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { Button } from "@/components/ui";
import { workspaceColorsFor } from "@/components/workspace/workspace-colors";
import { formHingeSplit, usesFormLibrarySplit } from "@/lib/form-phone-layout";
import { useFormDisplay } from "@/lib/use-form-display";
import { hasCompletionFields } from "@/lib/form-answers";
import { countFields } from "@/lib/form-library-stats";
import {
  NO_FILTERS, activeFilterCount, filterLibrary, resultCountLabel, sortLibrary,
  type LibraryFilters, type LibrarySort,
} from "@/lib/form-library-filters";
import type { FormDefinition } from "@/lib/forms";
import { FormScreenBand, FormText, formCardChrome } from "./FormCard";
import { FormDetails, type FormDetailAction } from "./FormDetails";
import { CONTROL_HEIGHT, CONTROL_RADIUS, FilterButton, FilterChips, FilterPopover, FilterSheet } from "./FormLibraryFilters";
import { FormPrimaryButton } from "./FormScreenChrome";
import { FormStatusBadge } from "./FormStatusBadge";

export type FormLibraryEntry = {
  id: string;
  status: "Draft" | "Published";
  /** Archived templates are accessible only in Manage. */
  archived: boolean;
  definition: FormDefinition;
  updatedAt: string;
  version?: number;
  /** Managers only: how many responses it has. */
  responseCount?: number;
};

const titleOf = (entry: FormLibraryEntry) => entry.definition.title.trim() || "Untitled form";
/** The icon follows what the form is made of: a checklist when it has completion items, otherwise a form. */
const iconOf = (entry: FormLibraryEntry) => (hasCompletionFields(entry.definition) ? ListChecks : FileText);
/** "12 fields" or "5 items" for checklists. */
const sizeLabel = (entry: FormLibraryEntry) => {
  const count = countFields(entry.definition);
  const noun = hasCompletionFields(entry.definition) ? "item" : "field";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
};
const detailLine = (entry: FormLibraryEntry) => [
  sizeLabel(entry),
  ...(entry.responseCount === undefined ? [] : [`${entry.responseCount} ${entry.responseCount === 1 ? "response" : "responses"}`]),
].join(" · ");
const statusLabel = (entry: FormLibraryEntry) => (entry.archived ? "Archived" : entry.status);
const FORM_TYPE_OPTIONS = [
  { value: "all", label: "All types" },
  { value: "form", label: "Standard forms" },
  { value: "checklist", label: "Checklists" },
] as const;
type FormType = (typeof FORM_TYPE_OPTIONS)[number]["value"];
/** Filters become an anchored popover once there is room for one; phones get a bottom sheet. */
const POPOVER_MIN_WIDTH = 700;

export function FormLibraryView({
  teamId, userId, mode = "library", hiddenCount = 0, entries, canManage, pending, notice, create, duplicating, focusId, onBack, onOpen, onDelete, onDuplicate, onArchive, onManage, onCreate, onTemplates,
}: {
  teamId: string;
  userId: string;
  /** "library" lists published forms to complete. "manage" is the manager's view of every form. */
  mode?: "library" | "manage";
  /** Forms left out of the library view: drafts and archived. Used to explain an empty library. */
  hiddenCount?: number;
  entries: FormLibraryEntry[];
  canManage: boolean;
  pending: boolean;
  notice?: ReactNode;
  create?: ReactNode;
  onBack: () => void;
  duplicating: boolean;
  /** Prefer this form in the split details pane (Duo / wide). */
  focusId?: string;
  onOpen: (action: FormDetailAction, id: string, responseId?: string) => void;
  onDelete: (entry: FormLibraryEntry) => void;
  onDuplicate: (entry: FormLibraryEntry) => void;
  onArchive: (entry: FormLibraryEntry, archived: boolean) => void;
  /** Opens the manager view. */
  onManage?: () => void;
  /** Opens the Create sheet. Shown in the empty state for managers. */
  onCreate?: () => void;
  /** Opens the Create sheet on its templates step. */
  onTemplates?: () => void;
}) {
  const theme = workspaceColorsFor(useColorScheme() === "dark");
  const { width, height } = useWindowDimensions();
  const manage = mode === "manage";
  const { hingeX, spanned, iconRailEdge, systemBarEdge, sceneInsetLeft, sceneInsetRight } = useFormDisplay();
  const duo = Boolean(spanned || iconRailEdge || systemBarEdge);
  const wide = usesFormLibrarySplit(width, height, { duo, openingDetails: Boolean(focusId) });
  const panesRef = useRef<View>(null);
  const [paneFrame, setPaneFrame] = useState<{ x: number; width: number }>();
  const measurePanes = useCallback(() => {
    panesRef.current?.measureInWindow((x, _y, paneWidth) => {
      if (paneWidth > 0) setPaneFrame((previous) => previous?.x === x && previous.width === paneWidth ? previous : { x, width: paneWidth });
    });
  }, []);
  useLayoutEffect(() => {
    if (!spanned) return;
    const frame = requestAnimationFrame(measurePanes);
    return () => cancelAnimationFrame(frame);
  }, [spanned, width, height, hingeX, measurePanes]);
  const hingePanes = spanned && paneFrame ? formHingeSplit(paneFrame.x, paneFrame.width, hingeX, 1) : undefined;
  const popover = width >= POPOVER_MIN_WIDTH;
  const [applied, setApplied] = useState<LibraryFilters>(NO_FILTERS);
  const [draft, setDraft] = useState<LibraryFilters>(NO_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const sort: LibrarySort = "updated";
  const [formType, setFormType] = useState<FormType>("all");
  const [typeOpen, setTypeOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<string | undefined>(focusId);
  const [menu, setMenu] = useState<FormLibraryEntry>();
  useEffect(() => {
    if (focusId) setSelection(focusId);
  }, [focusId]);
  // Parent already scopes the list; keep a safety filter so library never shows archived.
  const source = manage && canManage ? entries : entries.filter((entry) => !entry.archived);
  const filters = manage && canManage ? applied : NO_FILTERS;
  const typeFiltered = !manage && formType !== "all";
  const filtered = activeFilterCount(filters) > 0 || typeFiltered || Boolean(search.trim());
  const matching = filterLibrary(source, filters, search);
  const visible = sortLibrary(typeFiltered ? matching.filter((entry) => hasCompletionFields(entry.definition) === (formType === "checklist")) : matching, sort);
  const selected = visible.find((entry) => entry.id === selection)
    ?? visible.find((entry) => entry.id === focusId)
    ?? visible[0];
  const scrollProps = { keyboardShouldPersistTaps: "handled" as const, keyboardDismissMode: "on-drag" as const };
  const hasEntries = source.length > 0;
  const split = wide && hasEntries;
  const unpublishedCount = Math.max(hiddenCount, entries.length - source.length);
  // The first-run state only makes sense once we know the workspace really has nothing.
  const firstRun = !pending && !hasEntries && !(!manage && canManage && unpublishedCount > 0);
  const hasActive = source.some((entry) => !entry.archived);

  const openFilters = () => { setDraft(applied); setFilterOpen(true); };
  const closeFilters = () => setFilterOpen(false);
  const applyFilters = () => { setApplied(draft); setFilterOpen(false); };
  const clearAll = () => { setApplied(NO_FILTERS); setFormType("all"); setSearch(""); };

  const header = <View style={styles.header} testID="forms-library-header-block">
    <View style={styles.headerCopy}>
      <FormText kind="heading" color={theme.ink} accessibilityRole="header" numberOfLines={1} style={styles.title}>{manage ? "Manage forms" : "Form Library"}</FormText>
      <FormText kind="supporting" color={theme.secondary} numberOfLines={2}>
        {manage ? "Edit and review responses for your forms." : "Your workspace’s reusable forms and checklists."}
      </FormText>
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

  const listPane = (
      <View style={[styles.pane, split && styles.libraryListPane,
        split && styles.splitPane, split && { backgroundColor: theme.neutral, borderRightColor: theme.border },
        split && hingePanes && { flexGrow: 0, flexShrink: 0, flexBasis: hingePanes.library, width: hingePanes.library, maxWidth: hingePanes.library }]} testID="forms-library-pane">
        {split ? <View style={styles.paneHeader} testID="forms-library-header-block">
          <FormText kind="heading" color={theme.ink} accessibilityRole="header" style={styles.paneTitle}>
            {manage ? "Manage forms" : "Forms"}
          </FormText>
          {create}
        </View> : null}
        <View style={[styles.listBody, split && styles.splitListBody]}>
        {firstRun ? (canManage
          ? emptyState(<ListChecks size={22} color={theme.plum} />, "Create your first form",
            "Build custom forms and repeatable routines to keep your operations running smoothly.",
            <>
              <FormPrimaryButton label="Create new" onPress={onCreate} fullWidth testID="forms-empty-create" />
              <Button label="Browse templates" variant="secondary" onPress={onTemplates} fullWidth testID="forms-empty-templates" />
            </>, "forms-empty-first-run", true)
          : emptyState(<FileText size={22} color={theme.plum} />, "Nothing here yet", "Published forms will appear here.", undefined, "forms-empty-first-run", true)
        ) : null}
        {!firstRun && !pending && !hasEntries && !manage && canManage && unpublishedCount > 0 ? emptyState(
          <Info size={22} color={theme.plum} />, "Nothing active yet", "Create a form with New, or review archived forms below.",
          <Button label="View archived" variant="secondary" onPress={() => onManage?.()} fullWidth testID="forms-empty-manage" />, "forms-empty-unpublished", true) : null}

        {hasEntries ? <>
          <View style={styles.controls}>
            <View style={styles.controlRow}>
              <View style={[styles.search, { backgroundColor: theme.control, borderColor: theme.border }]}>
                <Search size={16} color={theme.secondary} />
                <TextInput value={search} onChangeText={setSearch} placeholder="Search forms" placeholderTextColor={theme.secondary}
                  accessibilityLabel="Search forms" clearButtonMode="while-editing" returnKeyType="search"
                  style={[styles.input, { color: theme.ink }]} testID="forms-library-search" />
              </View>
              {!manage ? <Pressable accessibilityRole="button" accessibilityLabel={typeFiltered ? "Form type filter applied" : "Filter by form type"}
                accessibilityState={{ expanded: typeOpen }} onPress={() => setTypeOpen(true)}
                style={[styles.typeButton, { backgroundColor: typeFiltered ? theme.soft : theme.control, borderColor: typeFiltered ? theme.accent : theme.border }]}
                testID="forms-type-filter">
                <SlidersHorizontal size={17} color={typeFiltered ? theme.accent : theme.secondary} />
              </Pressable> : null}
              {manage && canManage ? <FilterButton filters={applied} open={filterOpen} onPress={filterOpen ? closeFilters : openFilters} /> : null}
              {manage && canManage && popover && filterOpen ? <FilterPopover draft={draft} onChange={setDraft} onReset={() => setDraft(NO_FILTERS)} onApply={applyFilters} showStatus /> : null}
            </View>
          </View>
          <FilterChips filters={filters} onRemove={(key) => setApplied({ ...applied, [key]: "All" })} onClear={() => setApplied(NO_FILTERS)} />
          <View style={styles.utility}>
            <FormText kind="meta" color={theme.secondary} style={styles.count} testID="forms-library-count">
              {manage ? resultCountLabel(visible.length) : `Forms (${visible.length})`}
            </FormText>
          </View>
          {manage && canManage && popover && filterOpen ? <Pressable style={styles.backdrop} onPress={closeFilters} accessibilityLabel="Close filters" testID="forms-filter-backdrop" /> : null}
          <ScrollView {...scrollProps} style={styles.scroll} contentContainerStyle={styles.list} testID="forms-library-rows">
            {!pending && !visible.length ? (filtered
              ? emptyState(<Search size={20} color={theme.plum} />, "No matching results", "Try a different search, or clear your filters to see everything.",
                <Button label="Clear filters" variant="secondary" onPress={clearAll} testID="forms-clear-filters" />, "forms-empty-no-match")
              : hasActive
                ? emptyState(<FileText size={20} color={theme.plum} />, "Nothing here yet", "Published forms will appear here.", undefined, "forms-empty-none")
                : emptyState(<Archive size={20} color={theme.plum} />, "Everything is archived", "Archived forms are hidden by default.",
                  <Button label="View archived" variant="secondary" onPress={() => setApplied({ ...NO_FILTERS, status: "Archived" })} testID="forms-view-archived" />, "forms-empty-archived")
            ) : null}
            {visible.map((entry) => {
              const active = split && selected?.id === entry.id;
              const published = entry.status === "Published";
              const showStatus = canManage || entry.status === "Draft" || entry.archived;
              const Icon = iconOf(entry);
              return <View key={entry.id} style={[styles.row, {
                backgroundColor: active ? "rgba(98, 67, 165, 0.08)" : "transparent",
                borderColor: "transparent",
              }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${statusLabel(entry)}, ${detailLine(entry)}: ${titleOf(entry)}`}
                  accessibilityState={split ? { selected: active } : undefined}
                  onPress={() => split ? setSelection(entry.id) : onOpen("details", entry.id)}
                  style={styles.rowMain}
                  testID={`forms-${entry.status.toLowerCase()}-${entry.id}`}>
                  <View style={[styles.tile, (!published || manage) && { backgroundColor: theme.neutral }]}><Icon size={17} color={theme.accent} /></View>
                  <View style={styles.grow}>
                    <View style={styles.titleRow}>
                      <FormText kind="rowTitle" color={theme.ink} numberOfLines={1} style={styles.titleText}>{titleOf(entry)}</FormText>
                      {showStatus ? <FormStatusBadge status={entry.status} archived={entry.archived} /> : null}
                    </View>
                    <FormText kind="meta" color={theme.secondary} numberOfLines={1}>{detailLine(entry)}</FormText>
                  </View>
                </Pressable>
                {canManage ? <Pressable accessibilityRole="button" accessibilityLabel={`More actions for ${titleOf(entry)}`}
                  onPress={() => setMenu(entry)} style={styles.more} testID={`forms-menu-${entry.id}`}>
                  <MoreHorizontal size={18} color={theme.secondary} />
                </Pressable> : null}
              </View>;
            })}
          </ScrollView>
          {canManage && !manage ? <Pressable accessibilityRole="button" accessibilityLabel="Archived forms"
            onPress={() => onManage?.()} style={styles.archiveFooter} testID="forms-archived-footer">
            <Archive size={14} color={theme.secondary} />
            <FormText kind="meta" color={theme.secondary} style={styles.archiveFooterText}>Archived forms</FormText>
          </Pressable> : null}
          {canManage && manage ? <Pressable accessibilityRole="button" accessibilityLabel="View archived forms"
            onPress={() => setApplied({ ...NO_FILTERS, status: "Archived" })} style={styles.archiveFooter} testID="forms-archived-footer">
            <Archive size={14} color={theme.secondary} />
            <FormText kind="meta" color={theme.secondary} style={styles.archiveFooterText}>Archived forms</FormText>
          </Pressable> : null}
        </> : null}
        </View>
      </View>
  );
  const detailPane = split ? (
    <View style={[styles.detailPane, styles.libraryDetailPane, { backgroundColor: theme.surface },
      hingePanes && { flexGrow: 0, flexShrink: 0, flexBasis: hingePanes.details, width: hingePanes.details, maxWidth: hingePanes.details }]}>
      {selected ? <FormDetails key={selected.id} teamId={teamId} userId={userId} entry={selected} canManage={canManage} compact
        duplicating={duplicating} onOpen={onOpen} onDelete={onDelete} onDuplicate={onDuplicate} onArchive={onArchive} /> : <View style={styles.placeholder} testID="forms-library-panel-empty">
          <View style={[styles.emptyIcon, { backgroundColor: theme.neutral, borderColor: theme.border }]}><FileText size={18} color={theme.plum} /></View>
          <FormText kind="rowTitle" color={theme.ink} style={styles.center}>{pending ? "Loading forms…" : "Nothing selected"}</FormText>
          <FormText kind="supporting" color={theme.secondary} style={styles.center}>
            {pending ? "Form details will appear here." : "No forms match the current filters."}
          </FormText>
        </View>}
    </View>
  ) : null;

  return <SafeAreaView edges={["bottom"]} style={[styles.screen, { backgroundColor: theme.surface }]} testID="workspace-forms-screen">
    <FormScreenBand title="Forms" onBack={onBack} testID="forms-library-header" />
    <View style={[styles.body, split && styles.wideSplit, {
      paddingLeft: (split ? 0 : 16) + sceneInsetLeft,
      paddingRight: (split ? 0 : 16) + sceneInsetRight,
    }]}>
      <View style={[styles.stage, split && styles.splitStage]}>
        {!split ? header : null}
        {notice ? <View style={styles.notice}>{notice}</View> : null}
        <View ref={panesRef} collapsable={false} onLayout={spanned ? measurePanes : undefined}
          style={[styles.panes, split && styles.split]} testID={split ? "forms-library-split" : "forms-library-list"}>
          {listPane}
          {detailPane}
        </View>
      </View>
    </View>
    {manage && canManage && !popover ? <FilterSheet visible={filterOpen} draft={draft} onChange={setDraft} onReset={() => setDraft(NO_FILTERS)} onApply={applyFilters} onClose={closeFilters} showStatus /> : null}
    {!manage ? <AlenioBottomSheet visible={typeOpen} title="Form type" compact showCloseButton onClose={() => setTypeOpen(false)}
      headerLeading={<SlidersHorizontal size={20} color={theme.accent} />} testID="forms-type-filter-sheet">
      <View accessibilityRole="radiogroup" accessibilityLabel="Form type">
        {FORM_TYPE_OPTIONS.map(({ value, label }) => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: formType === value }}
          onPress={() => { setFormType(value); setTypeOpen(false); }} style={styles.typeOption} testID={`forms-type-${value}`}>
          <FormText kind="rowTitle" color={formType === value ? theme.accent : theme.ink}>{label}</FormText>
          {formType === value ? <Check size={16} color={theme.accent} /> : null}
        </Pressable>)}
      </View>
    </AlenioBottomSheet> : null}
    <AlenioBottomSheet visible={Boolean(menu)} title={menu ? titleOf(menu) : ""} subtitle={menu ? `${statusLabel(menu)} · ${detailLine(menu)}` : undefined} compact onClose={() => setMenu(undefined)} testID="forms-menu-sheet">
      {menu ? <View>
        {([
          { label: "Duplicate", icon: Copy, show: canManage, run: () => onDuplicate(menu), id: "duplicate" },
          { label: menu.archived ? "Restore" : "Archive", icon: menu.archived ? ArchiveRestore : Archive, show: canManage, run: () => onArchive(menu, !menu.archived), id: "archive" },
          { label: "Delete", icon: Trash2, show: canManage, run: () => onDelete(menu), id: "delete", danger: true },
        ] as const).filter((item) => item.show).map((item, index) => {
          const Icon = item.icon;
          const ink = "danger" in item ? theme.overdue : theme.ink;
          return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label} disabled={item.id === "duplicate" && duplicating}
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
  body: { flex: 1, width: "100%", paddingTop: 14, paddingBottom: 8 },
  wideSplit: { paddingTop: 0, paddingBottom: 0 },
  stage: { flex: 1, minHeight: 0, gap: 12 },
  splitStage: { gap: 0 },
  panes: { flex: 1, minHeight: 0 },
  split: { flexDirection: "row", gap: 0, overflow: "hidden" },
  pane: { flex: 1, minWidth: 0, minHeight: 0, zIndex: 1, overflow: "hidden" },
  splitPane: { borderRightWidth: 1 },
  paneHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8,
    paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10,
  },
  paneTitle: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontWeight: "700" },
  listBody: { flex: 1, minHeight: 0, gap: 8 },
  splitListBody: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  detailPane: { flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden" },
  libraryListPane: { flexGrow: 40, flexShrink: 0, flexBasis: 0, minWidth: 260 },
  libraryDetailPane: { flexGrow: 60, flexShrink: 1, flexBasis: 0, minWidth: 300 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerCopy: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  notice: { gap: 8, paddingHorizontal: 16 },
  controls: { zIndex: 2 },
  controlRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  search: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, height: CONTROL_HEIGHT, borderRadius: CONTROL_RADIUS, borderWidth: 1, gap: 8 },
  input: { flex: 1, height: CONTROL_HEIGHT, fontSize: 14, paddingVertical: 0 },
  typeButton: { width: CONTROL_HEIGHT, height: CONTROL_HEIGHT, borderRadius: CONTROL_RADIUS, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  typeOption: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  utility: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 24 },
  count: { flexShrink: 1 },
  backdrop: { ...StyleSheet.absoluteFill, zIndex: 5, elevation: 5 },
  scroll: { flex: 1, minHeight: 0, zIndex: 1 },
  list: { gap: 4, paddingBottom: 12 },
  grow: { flex: 1, minWidth: 0, gap: 3 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 7, minWidth: 0 },
  titleText: { flexShrink: 1, minWidth: 0 },
  tile: { width: formCardChrome.headerIcon, height: formCardChrome.headerIcon, borderRadius: formCardChrome.headerIconRadius, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", minHeight: 52, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 8, paddingRight: 2, gap: 2 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8 },
  more: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  archiveFooter: {
    flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingTop: 4,
  },
  archiveFooterText: { fontWeight: "600" },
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
