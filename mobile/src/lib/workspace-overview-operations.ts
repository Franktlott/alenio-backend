import type { OperationalActivitySource } from "@/lib/workspace-overview-agenda";

/** Catalog of operational tools Operations can surface. */
export type OperationsToolId =
  | "ehaccp"
  | "checklists"
  | "briefings"
  | "operational_walks"
  | "development"
  | "cascades";

export type OperationsToolDefinition = {
  id: OperationsToolId;
  label: string;
  /** Compact label for narrow cells. */
  shortLabel: string;
  accessibilityLabel: string;
  /**
   * Shipped and eligible for workspace activation.
   * Unreleased tools stay in the catalog for Manage Tools prep but never show metrics.
   */
  released: boolean;
  /** Shared completion source with Operations Agenda when wired. */
  agendaSource?: OperationalActivitySource;
};

/**
 * Full catalog. None are released yet — Stage 3 prepares the architecture only.
 * Activate released tools via workspace configuration when backends exist.
 */
export const OPERATIONS_TOOL_CATALOG: readonly OperationsToolDefinition[] = [
  {
    id: "ehaccp",
    label: "eHACCP",
    shortLabel: "eHACCP",
    accessibilityLabel: "eHACCP",
    released: false,
    agendaSource: "ehaccp",
  },
  {
    id: "checklists",
    label: "Checklists",
    shortLabel: "Checklists",
    accessibilityLabel: "Checklists",
    released: false,
    agendaSource: "checklist",
  },
  {
    id: "briefings",
    label: "Briefings",
    shortLabel: "Briefings",
    accessibilityLabel: "Briefings",
    released: false,
    agendaSource: "briefing",
  },
  {
    id: "operational_walks",
    label: "Op. Walks",
    shortLabel: "Op. Walks",
    accessibilityLabel: "Operational Walks",
    released: false,
    agendaSource: "operational_walk",
  },
  {
    id: "development",
    label: "Development",
    shortLabel: "Develop.",
    accessibilityLabel: "Development",
    released: false,
    agendaSource: "development",
  },
  {
    id: "cascades",
    label: "Cascades",
    shortLabel: "Cascades",
    accessibilityLabel: "Cascades",
    released: false,
    agendaSource: "cascade",
  },
] as const;

export type OperationsToolPerformanceState =
  | "not_started"
  | "in_progress"
  | "completed"
  | "needs_attention"
  | "no_activities"
  | "loading"
  | "unavailable";

export type OperationsToolMetricTone = "neutral" | "progress" | "success" | "attention" | "danger";

/**
 * Live metric for an activated tool.
 * Callers supply state from shared operational data — never invent thresholds here.
 */
export type OperationsToolMetric = {
  id: OperationsToolId;
  state: OperationsToolPerformanceState;
  completed?: number;
  total?: number;
  /** 0–100 when the tool reports a percentage. */
  percent?: number;
  /** Genuine attention severity from the tool — not inferred from raw %. */
  attentionLevel?: "amber" | "red";
};

export type OperationsToolPresentation = {
  id: OperationsToolId;
  label: string;
  shortLabel: string;
  accessibilityLabel: string;
  displayValue: string;
  spokenValue: string;
  /** null = no progress arc (dash / loading / unavailable). */
  ringFraction: number | null;
  tone: OperationsToolMetricTone;
  state: OperationsToolPerformanceState;
};

export type OperationsToolActivation = {
  id: OperationsToolId;
  /** Workspace-enabled; ignored when the catalog entry is unreleased. */
  active: boolean;
  /** Optional workspace order; lower sorts first. */
  order?: number;
};

function catalogMap(catalog: readonly OperationsToolDefinition[] = OPERATIONS_TOOL_CATALOG) {
  return new Map(catalog.map((tool) => [tool.id, tool]));
}

export function operationsToolDefinition(
  id: OperationsToolId,
  catalog: readonly OperationsToolDefinition[] = OPERATIONS_TOOL_CATALOG,
) {
  return catalogMap(catalog).get(id);
}

/** Released + activated tools in Manage Tools order. */
export function resolveActivatedOperationsTools(
  activations: readonly OperationsToolActivation[] = [],
  catalog: readonly OperationsToolDefinition[] = OPERATIONS_TOOL_CATALOG,
): OperationsToolDefinition[] {
  const byId = catalogMap(catalog);
  const activeOrder = new Map<OperationsToolId, number>();
  activations.forEach((entry, index) => {
    if (!entry.active) return;
    const definition = byId.get(entry.id);
    if (!definition?.released) return;
    activeOrder.set(entry.id, entry.order ?? index);
  });
  return [...activeOrder.entries()]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([id]) => byId.get(id)!)
    .filter(Boolean);
}

export function presentOperationsToolMetric(
  definition: OperationsToolDefinition,
  metric?: OperationsToolMetric | null,
): OperationsToolPresentation {
  const state = metric?.state ?? "unavailable";
  const base = {
    id: definition.id,
    label: definition.label,
    shortLabel: definition.shortLabel,
    accessibilityLabel: definition.accessibilityLabel,
    state,
  };

  if (state === "loading") {
    return {
      ...base,
      displayValue: "…",
      spokenValue: "loading",
      ringFraction: null,
      tone: "neutral",
    };
  }

  if (state === "no_activities" || state === "unavailable") {
    return {
      ...base,
      displayValue: "—",
      spokenValue: state === "no_activities" ? "no activities scheduled" : "data unavailable",
      ringFraction: null,
      tone: "neutral",
    };
  }

  const hasRatio =
    typeof metric?.completed === "number" &&
    typeof metric?.total === "number" &&
    metric.total > 0;
  const hasPercent = typeof metric?.percent === "number";

  let fraction = 0;
  let displayValue = "—";
  let spokenValue = "no data";

  if (hasRatio) {
    const completed = Math.max(0, Math.min(metric!.completed!, metric!.total!));
    const total = metric!.total!;
    fraction = completed / total;
    displayValue = `${completed}/${total}`;
    spokenValue = `${completed} of ${total}`;
  } else if (hasPercent) {
    const percent = Math.max(0, Math.min(100, Math.round(metric!.percent!)));
    fraction = percent / 100;
    displayValue = `${percent}%`;
    spokenValue = `${percent} percent`;
  } else if (state === "not_started") {
    displayValue = "0%";
    spokenValue = "not started, 0 percent";
    fraction = 0;
  } else if (state === "completed") {
    displayValue = "100%";
    spokenValue = "completed, 100 percent";
    fraction = 1;
  }

  let tone: OperationsToolMetricTone = "progress";
  if (state === "completed") tone = "success";
  else if (state === "needs_attention") {
    tone = metric?.attentionLevel === "red" ? "danger" : "attention";
  } else if (state === "not_started") tone = "neutral";
  else if (state === "in_progress") tone = "progress";

  return {
    ...base,
    displayValue,
    spokenValue,
    ringFraction: state === "not_started" && fraction === 0 ? 0 : fraction,
    tone,
  };
}

/** Up to four indicators per row; extra tools wrap to new rows. */
export const OPERATIONS_GRID_MAX_COLUMNS = 4;
export const OPERATIONS_GRID_MIN_CELL = 72;

export function operationsGridColumns(availableWidth: number, preferWide = false): number {
  if (!(availableWidth > 0)) return preferWide ? 4 : 2;
  const fitted = Math.floor(availableWidth / OPERATIONS_GRID_MIN_CELL);
  return Math.max(1, Math.min(OPERATIONS_GRID_MAX_COLUMNS, fitted || 1));
}

export function chunkOperationsTools<T>(tools: readonly T[], columns: number): T[][] {
  const size = Math.max(1, columns);
  if (tools.length === 0) return [];
  const rows: T[][] = [];
  for (let index = 0; index < tools.length; index += size) {
    rows.push(tools.slice(index, index + size));
  }
  return rows;
}

/**
 * Build presentations for activated tools using live metrics only.
 * Missing metrics render as unavailable — never simulated.
 */
export function buildOperationsToolPresentations(
  activations: readonly OperationsToolActivation[],
  metrics: readonly OperationsToolMetric[] = [],
  catalog: readonly OperationsToolDefinition[] = OPERATIONS_TOOL_CATALOG,
): OperationsToolPresentation[] {
  const metricById = new Map(metrics.map((metric) => [metric.id, metric]));
  return resolveActivatedOperationsTools(activations, catalog).map((definition) =>
    presentOperationsToolMetric(definition, metricById.get(definition.id)),
  );
}
