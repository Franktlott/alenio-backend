import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Search, SlidersHorizontal } from "lucide-react-native";
import type { WorkspaceFiltersState } from "./workspace-types";
import { overviewChrome, overviewType } from "./workspace-ui";
import type { WorkspaceColors } from "./workspace-colors";

type Props = {
  filters: WorkspaceFiltersState;
  searchQuery: string;
  onChangeSearch: (value: string) => void;
  onOpenFilterView: () => void;
  theme: WorkspaceColors;
};

const CONTROL_HEIGHT = overviewChrome.touchMin;
const CONTROL_RADIUS = overviewChrome.headerIconRadius;

export function TaskShowingRow({
  filters,
  searchQuery,
  onChangeSearch,
  onOpenFilterView,
  theme,
}: Props) {
  const filtersActive =
    filters.dueDate !== "all" ||
    filters.priority !== "all" ||
    (filters.statusTab === "completed" || filters.statusTab === "archived"
      ? filters.sort !== "newest"
      : filters.sort !== "due");

  return (
    <View testID="task-showing-row">
      <View style={styles.row}>
        <View style={[styles.search, { backgroundColor: theme.neutral, borderColor: theme.border }]} testID="task-search-control">
          <Search size={14} color={theme.secondary} strokeWidth={2.1} />
          <TextInput
            value={searchQuery}
            onChangeText={onChangeSearch}
            placeholder="Search tasks..."
            placeholderTextColor={theme.muted}
            returnKeyType="search"
            clearButtonMode="while-editing"
            autoCorrect={false}
            style={[styles.searchInput, { color: theme.ink }]}
            accessibilityLabel="Search tasks"
            testID="task-search-input"
          />
        </View>

        <Pressable
          onPress={onOpenFilterView}
          style={[
            styles.filter,
            { backgroundColor: filtersActive ? theme.soft : theme.control, borderColor: theme.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Open task filters"
          testID="task-filter-button"
        >
          <SlidersHorizontal
            size={14}
            color={filtersActive ? theme.accent : theme.secondary}
            strokeWidth={2.2}
          />
          <Text style={[styles.filterLabel, { color: filtersActive ? theme.accent : theme.ink }]}>Filters</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  search: {
    flex: 1,
    height: CONTROL_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    borderRadius: CONTROL_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    marginLeft: 5,
    paddingVertical: 0,
    fontSize: 12.5,
    lineHeight: 16,
    textAlignVertical: "center",
  },
  filter: {
    height: CONTROL_HEIGHT,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: CONTROL_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
  },
  filterLabel: {
    ...overviewType.supporting,
    fontWeight: "600",
  },
});
