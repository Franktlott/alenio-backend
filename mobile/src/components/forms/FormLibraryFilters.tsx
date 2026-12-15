import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ArrowUpDown, Check, SlidersHorizontal, X } from "lucide-react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { FormPrimaryButton } from "./FormScreenChrome";
import {
  MODE_OPTIONS, SORT_OPTIONS, STATUS_OPTIONS, appliedFilterLabels, activeFilterCount,
  type LibraryFilters, type LibrarySort,
} from "@/lib/form-library-filters";
import { FormText, useFormCardTheme } from "./FormCard";

/** The control height shared by the search field and the filter button. */
export const CONTROL_HEIGHT = 40;
export const CONTROL_RADIUS = 12;

/** Compact sliders button with a small count when filters are narrowing the list. */
export function FilterButton({ filters, open, onPress }: { filters: LibraryFilters; open: boolean; onPress: () => void }) {
  const theme = useFormCardTheme();
  const count = activeFilterCount(filters);
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }}
    accessibilityLabel={count ? `Filters, ${count} applied` : "Filters"} hitSlop={4}
    style={[styles.filterButton, { backgroundColor: theme.control, borderColor: count || open ? theme.accent : theme.border }]}
    testID="forms-filter-button">
    <SlidersHorizontal size={17} color={count || open ? theme.accent : theme.secondary} />
    {count ? <View style={[styles.count, { backgroundColor: theme.accent, borderColor: theme.neutral }]} testID="forms-filter-count">
      <FormText kind="meta" color="#FFFFFF" style={styles.countText}>{count}</FormText>
    </View> : null}
  </Pressable>;
}

/** Removable chips for the filters that are actually narrowing the list. Nothing renders for "All". */
export function FilterChips({ filters, onRemove, onClear }: { filters: LibraryFilters; onRemove: (key: keyof LibraryFilters) => void; onClear: () => void }) {
  const theme = useFormCardTheme();
  const chips = appliedFilterLabels(filters);
  if (!chips.length) return null;
  return <View style={styles.chips} testID="forms-filter-chips">
    {chips.map((chip) => <Pressable key={chip.key} onPress={() => onRemove(chip.key)} accessibilityRole="button"
      accessibilityLabel={`Remove filter: ${chip.label}`} hitSlop={4}
      style={[styles.chip, { backgroundColor: theme.control, borderColor: theme.border }]} testID={`forms-chip-${chip.key}`}>
      <FormText kind="meta" color={theme.ink} style={styles.chipText}>{chip.label}</FormText>
      <X size={12} color={theme.secondary} />
    </Pressable>)}
    {chips.length > 1 ? <Pressable onPress={onClear} accessibilityRole="button" hitSlop={6} style={styles.clear} testID="forms-chip-clear">
      <FormText kind="meta" color={theme.accent} style={styles.chipText}>Clear all</FormText>
    </Pressable> : null}
  </View>;
}

function Option({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID: string }) {
  const theme = useFormCardTheme();
  return <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={label} style={styles.option} testID={testID}>
    <FormText kind="rowTitle" color={selected ? theme.accent : theme.ink} style={[styles.optionText, selected && styles.optionOn]}>{label}</FormText>
    {selected ? <Check size={16} color={theme.accent} strokeWidth={2.4} /> : null}
  </Pressable>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useFormCardTheme();
  return <View style={styles.section} accessibilityRole="radiogroup" accessibilityLabel={title}>
    <FormText kind="meta" color={theme.secondary} style={styles.sectionTitle} accessibilityRole="header">{title}</FormText>
    {children}
  </View>;
}

/** Execution type and publication status. Status is for managers: members only ever see published work. */
function FilterOptions({ draft, onChange, showStatus }: { draft: LibraryFilters; onChange: (next: LibraryFilters) => void; showStatus: boolean }) {
  return <View style={styles.sections}>
    <Section title="Execution type">
      {MODE_OPTIONS.map((option) => <Option key={option.value} label={option.label} selected={draft.mode === option.value}
        onPress={() => onChange({ ...draft, mode: option.value })} testID={`forms-filter-mode-${option.value.replace("_", "-")}`} />)}
    </Section>
    {showStatus ? <Section title="Publication status">
      {STATUS_OPTIONS.map((option) => <Option key={option.value} label={option.label} selected={draft.status === option.value}
        onPress={() => onChange({ ...draft, status: option.value })} testID={`forms-filter-status-${option.value.toLowerCase()}`} />)}
    </Section> : null}
  </View>;
}

function ResetButton({ onPress, disabled }: { onPress: () => void; disabled: boolean }) {
  const theme = useFormCardTheme();
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" hitSlop={8} style={[styles.reset, disabled && { opacity: 0.4 }]} testID="forms-filter-reset">
    <FormText kind="rowTitle" color={theme.accent} style={styles.resetText}>Reset</FormText>
  </Pressable>;
}

type PanelProps = {
  draft: LibraryFilters;
  onChange: (next: LibraryFilters) => void;
  onReset: () => void;
  onApply: () => void;
  onClose: () => void;
  showStatus: boolean;
};

/** Phones: a native-style bottom sheet. */
export function FilterSheet({ visible, draft, onChange, onReset, onApply, onClose, showStatus }: PanelProps & { visible: boolean }) {
  const theme = useFormCardTheme();
  const resettable = draft.mode !== "All" || draft.status !== "All";
  return <AlenioBottomSheet visible={visible} title="Filters" compact showCloseButton onClose={onClose}
    headerLeading={<SlidersHorizontal size={20} color={theme.plum} />}
    headerRight={<ResetButton onPress={onReset} disabled={!resettable} />}
    footer={<FormPrimaryButton label="Apply filters" onPress={onApply} fullWidth testID="forms-filter-apply" />}
    testID="forms-filter-sheet">
    <FilterOptions draft={draft} onChange={onChange} showStatus={showStatus} />
  </AlenioBottomSheet>;
}

/** Tablet and desktop: a popover anchored under the filter button. Render inside the control row's wrapper. */
export function FilterPopover({ draft, onChange, onReset, onApply, showStatus }: Omit<PanelProps, "onClose">) {
  const theme = useFormCardTheme();
  const resettable = draft.mode !== "All" || draft.status !== "All";
  return <View style={[styles.popover, { backgroundColor: theme.surface, borderColor: theme.border }]} accessibilityViewIsModal testID="forms-filter-popover">
    <View style={styles.popoverHeader}>
      <FormText kind="heading" color={theme.ink} accessibilityRole="header">Filters</FormText>
      <ResetButton onPress={onReset} disabled={!resettable} />
    </View>
    <FilterOptions draft={draft} onChange={onChange} showStatus={showStatus} />
    <FormPrimaryButton label="Apply filters" onPress={onApply} fullWidth testID="forms-filter-apply" />
  </View>;
}

/** "Recently updated ⌄" on the right of the utility row. */
export function SortControl({ sort, onPress }: { sort: LibrarySort; onPress: () => void }) {
  const theme = useFormCardTheme();
  const label = SORT_OPTIONS.find((option) => option.value === sort)?.label ?? "Recently updated";
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Sort by: ${label}`} hitSlop={8} style={styles.sort} testID="forms-sort-button">
    <ArrowUpDown size={13} color={theme.secondary} />
    <FormText kind="supporting" color={theme.ink} style={styles.sortText}>{label}</FormText>
  </Pressable>;
}

export function SortSheet({ visible, sort, onPick, onClose }: { visible: boolean; sort: LibrarySort; onPick: (sort: LibrarySort) => void; onClose: () => void }) {
  const theme = useFormCardTheme();
  return <AlenioBottomSheet visible={visible} title="Sort by" compact showCloseButton onClose={onClose}
    headerLeading={<ArrowUpDown size={20} color={theme.plum} />} testID="forms-sort-sheet">
    <View accessibilityRole="radiogroup" accessibilityLabel="Sort by">
      {SORT_OPTIONS.map((option) => <Option key={option.value} label={option.label} selected={sort === option.value}
        onPress={() => onPick(option.value)} testID={`forms-sort-${option.value}`} />)}
    </View>
  </AlenioBottomSheet>;
}

const styles = StyleSheet.create({
  filterButton: { width: CONTROL_HEIGHT, height: CONTROL_HEIGHT, borderRadius: CONTROL_RADIUS, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: -6, right: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", borderWidth: 2 },
  countText: { fontSize: 10, lineHeight: 12, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 28, paddingLeft: 10, paddingRight: 8, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontWeight: "600" },
  clear: { minHeight: 28, justifyContent: "center", paddingHorizontal: 4 },
  sections: { gap: 14 },
  section: { gap: 2 },
  sectionTitle: { fontWeight: "600", letterSpacing: 0.2, textTransform: "uppercase", marginBottom: 2 },
  option: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  optionText: { flex: 1, minWidth: 0 },
  optionOn: { fontWeight: "600" },
  reset: { minHeight: 32, justifyContent: "center", paddingHorizontal: 4 },
  resetText: { fontWeight: "600" },
  popover: {
    position: "absolute", top: CONTROL_HEIGHT + 8, right: 0, width: 300, zIndex: 20, elevation: 8,
    borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 12,
    shadowColor: "#19172B", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.12, shadowRadius: 24,
  },
  popoverHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sort: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 28 },
  sortText: { fontWeight: "500" },
});
