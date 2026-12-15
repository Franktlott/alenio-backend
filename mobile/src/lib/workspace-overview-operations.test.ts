import { expect, test } from "bun:test";
import {
  buildOperationsToolPresentations,
  chunkOperationsTools,
  OPERATIONS_TOOL_CATALOG,
  operationsGridColumns,
  presentOperationsToolMetric,
  resolveActivatedOperationsTools,
  type OperationsToolDefinition,
  type OperationsToolMetric,
} from "./workspace-overview-operations";

function withReleased(
  ids: OperationsToolDefinition["id"][],
): OperationsToolDefinition[] {
  return OPERATIONS_TOOL_CATALOG.map((tool) => ({
    ...tool,
    released: ids.includes(tool.id),
  }));
}

test("catalog excludes core Development and presents one Forms & Checklists tool", () => {
  expect(OPERATIONS_TOOL_CATALOG.map((tool) => tool.id)).toEqual([
    "ehaccp",
    "briefings",
    "operational_walks",
    "cascades",
    "forms",
  ]);
  expect(OPERATIONS_TOOL_CATALOG.find((tool) => tool.id === "forms")).toMatchObject({
    label: "Forms & Checklists",
    description: "Build custom forms, checklists and recurring operational routines.",
  });
  expect(OPERATIONS_TOOL_CATALOG.some((tool) => tool.id === ("checklists" as string))).toBe(false);
  expect(OPERATIONS_TOOL_CATALOG.filter((tool) => tool.released).map((tool) => tool.id)).toEqual([
    "forms",
  ]);
  expect(
    resolveActivatedOperationsTools([
      { id: "ehaccp", active: true },
      { id: "briefings", active: true },
    ]),
  ).toEqual([]);
  expect(resolveActivatedOperationsTools([])).toEqual([]);
  expect(
    resolveActivatedOperationsTools([{ id: "forms", active: true }]).map((tool) => tool.id),
  ).toEqual(["forms"]);
});

test("only released and activated tools appear, in Manage Tools order", () => {
  const catalog = withReleased(["ehaccp", "forms", "briefings", "cascades"]);
  const active = resolveActivatedOperationsTools(
    [
      { id: "briefings", active: true, order: 2 },
      { id: "ehaccp", active: true, order: 0 },
      { id: "forms", active: false, order: 1 },
      { id: "cascades", active: true, order: 1 },
      { id: "operational_walks", active: true, order: 3 },
    ],
    catalog,
  );
  expect(active.map((tool) => tool.id)).toEqual(["ehaccp", "cascades", "briefings"]);
});

test("presentations never invent simulated scores", () => {
  const tool = OPERATIONS_TOOL_CATALOG.find((entry) => entry.id === "forms")!;
  expect(
    presentOperationsToolMetric(tool, { id: "forms", state: "no_activities" }),
  ).toMatchObject({
    displayValue: "—",
    ringFraction: null,
    tone: "neutral",
  });
  expect(
    presentOperationsToolMetric(tool, { id: "forms", state: "unavailable" }).displayValue,
  ).toBe("—");
  expect(
    presentOperationsToolMetric(tool, { id: "forms", state: "loading" }).displayValue,
  ).toBe("…");
  expect(
    presentOperationsToolMetric(tool, {
      id: "forms",
      state: "not_started",
      completed: 0,
      total: 4,
    }),
  ).toMatchObject({
    displayValue: "0/4",
    ringFraction: 0,
    tone: "neutral",
  });
  expect(
    presentOperationsToolMetric(tool, {
      id: "forms",
      state: "in_progress",
      completed: 2,
      total: 5,
    }),
  ).toMatchObject({
    displayValue: "2/5",
    ringFraction: 0.4,
    tone: "progress",
  });
  expect(
    presentOperationsToolMetric(tool, {
      id: "forms",
      state: "completed",
      completed: 5,
      total: 5,
    }),
  ).toMatchObject({
    displayValue: "5/5",
    ringFraction: 1,
    tone: "success",
  });
  expect(
    presentOperationsToolMetric(tool, {
      id: "forms",
      state: "needs_attention",
      completed: 1,
      total: 4,
      attentionLevel: "amber",
    }).tone,
  ).toBe("attention");
  expect(
    presentOperationsToolMetric(tool, {
      id: "forms",
      state: "needs_attention",
      percent: 20,
      attentionLevel: "red",
    }).tone,
  ).toBe("danger");
  expect(presentOperationsToolMetric(tool).state).toBe("unavailable");
});

test("grid keeps indicator size and wraps for one through eight tools", () => {
  expect(operationsGridColumns(320)).toBe(4);
  expect(operationsGridColumns(200)).toBe(2);
  expect(operationsGridColumns(70)).toBe(1);
  expect(chunkOperationsTools([1], 4)).toEqual([[1]]);
  expect(chunkOperationsTools([1, 2], 4)).toEqual([[1, 2]]);
  expect(chunkOperationsTools([1, 2, 3], 4)).toEqual([[1, 2, 3]]);
  expect(chunkOperationsTools([1, 2, 3, 4], 4)).toEqual([[1, 2, 3, 4]]);
  expect(chunkOperationsTools([1, 2, 3, 4, 5, 6], 4)).toEqual([
    [1, 2, 3, 4],
    [5, 6],
  ]);
  expect(chunkOperationsTools([1, 2, 3, 4, 5, 6, 7, 8], 4)).toEqual([
    [1, 2, 3, 4],
    [5, 6, 7, 8],
  ]);
  expect(chunkOperationsTools([], 4)).toEqual([]);
});

test("buildOperationsToolPresentations ignores unreleased tools", () => {
  expect(
    buildOperationsToolPresentations(
      [
        { id: "ehaccp", active: true },
        { id: "briefings", active: true },
        { id: "operational_walks", active: true },
        { id: "cascades", active: true },
      ],
      [{ id: "ehaccp", state: "completed", percent: 100 }],
    ),
  ).toEqual([]);
});

test("buildOperationsToolPresentations maps live metrics for activated released tools", () => {
  const catalog = withReleased(["ehaccp", "forms", "briefings", "operational_walks"]);
  const metrics: OperationsToolMetric[] = [
    { id: "ehaccp", state: "completed", percent: 100 },
    { id: "forms", state: "in_progress", completed: 3, total: 4 },
    { id: "briefings", state: "no_activities" },
  ];
  const presentations = buildOperationsToolPresentations(
    [
      { id: "ehaccp", active: true, order: 0 },
      { id: "forms", active: true, order: 1 },
      { id: "briefings", active: true, order: 2 },
      { id: "operational_walks", active: true, order: 3 },
    ],
    metrics,
    catalog,
  );
  expect(presentations.map((tool) => [tool.id, tool.displayValue, tool.tone])).toEqual([
    ["ehaccp", "100%", "success"],
    ["forms", "3/4", "progress"],
    ["briefings", "—", "neutral"],
    ["operational_walks", "—", "neutral"],
  ]);
});
