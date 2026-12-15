// @ts-expect-error Bun supplies this module at test runtime, outside Expo's types.
import { expect, test } from "bun:test";
import {
  NO_FILTERS, activeFilterCount, appliedFilterLabels, filterLibrary, resultCountLabel, sortLibrary,
  type FilterableEntry,
} from "./form-library-filters";

const entry = (title: string, over: Partial<FilterableEntry> = {}): FilterableEntry => ({
  status: "Published", archived: false, definition: { title, description: "" }, updatedAt: "2026-12-10T10:00:00Z", ...over,
});

const rows = [
  entry("Opening checklist", { updatedAt: "2026-12-12T10:00:00Z", schedule: { recurrence: "DAILY" } as never }),
  entry("Incident report", { updatedAt: "2026-12-11T10:00:00Z" }),
  entry("Audit", { status: "Draft", updatedAt: "2026-12-09T10:00:00Z", schedule: { recurrence: "ONCE" } as never }),
  entry("Old routine", { archived: true, updatedAt: "2026-12-01T10:00:00Z" }),
];

test("no filters hides archived and keeps everything else", () => {
  expect(filterLibrary(rows, NO_FILTERS, "").map((row) => row.definition.title)).toEqual(["Opening checklist", "Incident report", "Audit"]);
});

test("execution type and publication status narrow the list together", () => {
  expect(filterLibrary(rows, { mode: "recurring", status: "All" }, "")).toHaveLength(1);
  expect(filterLibrary(rows, { mode: "assigned", status: "Published" }, "")).toHaveLength(0);
  expect(filterLibrary(rows, { mode: "All", status: "Draft" }, "").map((row) => row.definition.title)).toEqual(["Audit"]);
});

test("Archived shows only archived rows", () => {
  expect(filterLibrary(rows, { mode: "All", status: "Archived" }, "").map((row) => row.definition.title)).toEqual(["Old routine"]);
});

test("search matches title and description, ignoring case", () => {
  expect(filterLibrary(rows, NO_FILTERS, "  INCIDENT ")).toHaveLength(1);
  expect(filterLibrary([entry("A", { definition: { title: "A", description: "Walk the floor" } })], NO_FILTERS, "floor")).toHaveLength(1);
});

test("counts and labels only the applied filters", () => {
  expect(activeFilterCount(NO_FILTERS)).toBe(0);
  expect(activeFilterCount({ mode: "recurring", status: "All" })).toBe(1);
  expect(activeFilterCount({ mode: "recurring", status: "Draft" })).toBe(2);
  expect(appliedFilterLabels(NO_FILTERS)).toEqual([]);
  expect(appliedFilterLabels({ mode: "on_demand", status: "Draft" }).map((chip) => chip.label)).toEqual(["On demand", "Draft"]);
});

test("sorts by recency, age or name", () => {
  const titles = (sort: "updated" | "oldest" | "name") => sortLibrary(rows, sort).map((row) => row.definition.title);
  expect(titles("updated")[0]).toBe("Opening checklist");
  expect(titles("oldest")[0]).toBe("Old routine");
  expect(titles("name")).toEqual(["Audit", "Incident report", "Old routine", "Opening checklist"]);
});

test("count label is singular for one", () => {
  expect(resultCountLabel(1)).toBe("1 form or checklist");
  expect(resultCountLabel(3)).toBe("3 forms & checklists");
});
