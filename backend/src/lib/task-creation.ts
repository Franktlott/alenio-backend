import type { Prisma } from "@prisma/client";
import type { TaskClassification } from "./task-kind";

/**
 * Shared, system-created work items (for example a checklist follow-up) are team-wide
 * "location" tasks: visible on the Operations Agenda, never assigned, never momentum-eligible.
 * The creating user is only recorded as the creator; they do not need task-manager rights.
 */
export const OPERATIONAL_TASK_CLASSIFICATION: Readonly<TaskClassification> = Object.freeze({
  kind: "location_task",
  momentumEligible: false,
});

export type OperationalTaskInput = {
  teamId: string;
  creatorId: string;
  title: string;
  description?: string | null;
  dueDate?: Date | null;
  priority?: "low" | "medium" | "high";
};

/**
 * Creates one operational Task inside the caller's transaction, so the task and whatever
 * caused it (for example a form response and its idempotency link) commit or roll back together.
 */
export async function createOperationalTask(tx: Prisma.TransactionClient, input: OperationalTaskInput) {
  return tx.task.create({
    data: {
      teamId: input.teamId,
      creatorId: input.creatorId,
      title: input.title.trim().slice(0, 300),
      description: input.description?.trim() || null,
      priority: input.priority ?? "medium",
      status: "todo",
      dueDate: input.dueDate ?? null,
      kind: OPERATIONAL_TASK_CLASSIFICATION.kind,
      momentumEligible: OPERATIONAL_TASK_CLASSIFICATION.momentumEligible,
      incognito: false,
      isJoint: false,
    },
    select: { id: true },
  });
}
