import type { QueryClient } from "@tanstack/react-query";
import type { Task } from "@/lib/types";

type TasksPage = {
  tasks?: Task[];
  nextCursor?: string | null;
};

function withNoteCount(task: Task, taskId: string, noteCount: number): Task {
  if (task.id !== taskId) return task;
  if (task.noteCount === noteCount) return task;
  return { ...task, noteCount };
}

/** Keep list cards in sync when notes load or change (and when the API omits noteCount). */
export function syncTaskNoteCount(
  queryClient: QueryClient,
  teamId: string,
  taskId: string,
  noteCount: number,
) {
  queryClient.setQueryData<Task>(["task", taskId, teamId], (current) =>
    current ? withNoteCount(current, taskId, noteCount) : current,
  );

  queryClient.setQueriesData<TasksPage>(
    { queryKey: ["tasks", teamId] },
    (current) => {
      if (!current?.tasks?.length) return current;
      let changed = false;
      const tasks = current.tasks.map((task) => {
        const next = withNoteCount(task, taskId, noteCount);
        if (next !== task) changed = true;
        return next;
      });
      return changed ? { ...current, tasks } : current;
    },
  );
}
