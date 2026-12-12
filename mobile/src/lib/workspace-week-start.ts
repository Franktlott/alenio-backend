export type WorkspaceWeekStartsOn = 0 | 1;

export const DEFAULT_WORKSPACE_WEEK_STARTS_ON: WorkspaceWeekStartsOn = 0;

const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const SHORT_WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const WORKSPACE_WEEK_START_OPTIONS: {
  value: WorkspaceWeekStartsOn;
  label: string;
  detail: string;
}[] = [
  { value: 0, label: "Sunday", detail: "Week runs Sunday–Saturday" },
  { value: 1, label: "Monday", detail: "Week runs Monday–Sunday" },
];

export function resolveWorkspaceWeekStartsOn(
  raw: number | null | undefined,
): WorkspaceWeekStartsOn {
  if (raw === 0 || raw === 1) return raw;
  return DEFAULT_WORKSPACE_WEEK_STARTS_ON;
}

export function formatWorkspaceWeekStartsOnLabel(
  raw: number | null | undefined,
): string {
  return WEEKDAY_LABELS[resolveWorkspaceWeekStartsOn(raw)]!;
}

/** Rotate Sun–Sat labels so index 0 is the workspace first day. */
export function workspaceWeekdayLabels(weekStartsOn: number | null | undefined): string[] {
  const start = resolveWorkspaceWeekStartsOn(weekStartsOn);
  return [
    ...SHORT_WEEKDAY_LABELS.slice(start),
    ...SHORT_WEEKDAY_LABELS.slice(0, start),
  ];
}

/** Start of the workspace week containing `date` (local noon-safe). */
export function startOfWorkspaceWeek(
  date: Date,
  weekStartsOn: number | null | undefined = DEFAULT_WORKSPACE_WEEK_STARTS_ON,
): Date {
  const start = resolveWorkspaceWeekStartsOn(weekStartsOn);
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const offset = (day.getDay() - start + 7) % 7;
  day.setDate(day.getDate() - offset);
  return day;
}
