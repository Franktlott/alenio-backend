export type StatusFilter = "All" | "Published" | "Draft" | "Archived";
export type LibrarySort = "updated" | "oldest" | "name";

export type LibraryFilters = { status: StatusFilter };

export const NO_FILTERS: LibraryFilters = { status: "All" };

export const STATUS_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
  { value: "All", label: "All statuses" },
  { value: "Published", label: "Published" },
  { value: "Draft", label: "Draft" },
  { value: "Archived", label: "Archived" },
];

export const SORT_OPTIONS: readonly { value: LibrarySort; label: string }[] = [
  { value: "updated", label: "Recently updated" },
  { value: "oldest", label: "Oldest updated" },
  { value: "name", label: "Name A–Z" },
];

/** What filtering and sorting need from a library row. */
export type FilterableEntry = {
  status: "Draft" | "Published";
  archived: boolean;
  definition: { title: string; description: string };
  updatedAt: string;
};

const titleOf = (entry: FilterableEntry) => entry.definition.title.trim() || "Untitled form";

/** How many filters are narrowing the list. Search is not a filter. */
export function activeFilterCount(filters: LibraryFilters) {
  return filters.status !== "All" ? 1 : 0;
}

/** Chip text for an applied filter; the "All" values never get a chip. */
export function appliedFilterLabels(filters: LibraryFilters): { key: keyof LibraryFilters; label: string }[] {
  return [
    ...(filters.status !== "All" ? [{ key: "status" as const, label: filters.status }] : []),
  ];
}

/** Archived rows stay out of the way unless Archived is picked. */
export function filterLibrary<T extends FilterableEntry>(entries: readonly T[], filters: LibraryFilters, search: string): T[] {
  const query = search.trim().toLocaleLowerCase();
  return entries.filter((entry) => (
    (filters.status === "Archived" ? entry.archived : !entry.archived && (filters.status === "All" || entry.status === filters.status)) &&
    (!query || [titleOf(entry), entry.definition.description].some((text) => text.toLocaleLowerCase().includes(query)))
  ));
}

export function sortLibrary<T extends FilterableEntry>(entries: readonly T[], sort: LibrarySort): T[] {
  const copy = [...entries];
  if (sort === "name") return copy.sort((a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: "base" }));
  return copy.sort((a, b) => (sort === "oldest" ? a.updatedAt.localeCompare(b.updatedAt) : b.updatedAt.localeCompare(a.updatedAt)));
}

/** "12 forms", singular for one. */
export function resultCountLabel(count: number) {
  return `${count} ${count === 1 ? "form" : "forms"}`;
}
