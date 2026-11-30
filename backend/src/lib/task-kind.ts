export const TASK_KINDS = ["workspace_task", "location_task", "reminder"] as const;

export type TaskKind = (typeof TASK_KINDS)[number];

/** Team-visible tasks (not private reminders). */
export const SHARED_TASK_KINDS = ["workspace_task", "location_task"] as const;

export type SharedTaskKind = (typeof SHARED_TASK_KINDS)[number];

export type TaskClassification = {
  kind: TaskKind;
  /** Immutable creation-time snapshot; reminders and location tasks must always be false. */
  momentumEligible: boolean;
};

/** Safe classification for tasks and recurrence series created before kinds existed. */
export const LEGACY_TASK_CLASSIFICATION: Readonly<TaskClassification> = Object.freeze({
  kind: "workspace_task",
  momentumEligible: false,
});

export function isTaskKind(value: unknown): value is TaskKind {
  return typeof value === "string" && TASK_KINDS.includes(value as TaskKind);
}

export function isSharedTaskKind(value: unknown): value is SharedTaskKind {
  return typeof value === "string" && SHARED_TASK_KINDS.includes(value as SharedTaskKind);
}

export function isLocationTaskKind(value: unknown): value is "location_task" {
  return value === "location_task";
}
