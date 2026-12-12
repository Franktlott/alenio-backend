import { api } from "./api/api";
import { workspaceTasksOnly } from "./task-kind";
import { operationsAgendaDueMonths } from "./workspace-overview-agenda";
import type { Task } from "./types";

type TaskPage = { tasks: Task[]; nextCursor: string | null };

export async function fetchOperationsAgendaTasks(teamId: string, sunday: Date, signal: AbortSignal) {
  async function loadPages(filters: Record<string, string>) {
    const params = new URLSearchParams({ limit: "200", ...filters });
    const path = `/api/teams/${encodeURIComponent(teamId)}/tasks`;
    const tasks: Task[] = [];
    const seenCursors = new Set<string>();
    for (;;) {
      if (signal.aborted) throw new Error("Operations agenda request cancelled");
      const page = await api.get<TaskPage>(`${path}?${params}`);
      tasks.push(...workspaceTasksOnly(page.tasks));
      if (!page.nextCursor) return tasks;
      if (seenCursors.has(page.nextCursor)) throw new Error("Could not load all operations tasks");
      seenCursors.add(page.nextCursor);
      params.set("cursor", page.nextCursor);
    }
  }

  const results = await Promise.all([
    loadPages({ activeOnly: "true" }),
    ...operationsAgendaDueMonths(sunday).map(({ year, month }) =>
      loadPages({ status: "done", dueYear: String(year), dueMonth: String(month) }),
    ),
  ]);
  return results.flat();
}
