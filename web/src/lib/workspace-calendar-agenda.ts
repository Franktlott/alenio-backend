type AgendaItem = {
  id: string;
  kind: "event" | "task" | "reminder" | "holiday";
  at: string;
  done?: boolean;
  allDay?: boolean;
  task?: { completedAt: string | null };
};

export function isDateOnlyDueValue(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.\d+)?(?:Z|[+-]00:00)?)?$/.test(value);
}

export function isDateOnlyCalendarDue(due: Date): boolean {
  return due.getHours() === 23 && due.getMinutes() === 59 && due.getSeconds() === 59;
}

/** The first instant a calendar task or reminder can appear in Needs attention. */
export function calendarOverdueAt(item: AgendaItem): number | null {
  if (item.done || item.task?.completedAt || (item.kind !== "task" && item.kind !== "reminder")) return null;
  const due = new Date(item.at);
  if (!Number.isFinite(due.getTime())) return null;
  if (isDateOnlyDueValue(item.at)) {
    return new Date(`${item.at.slice(0, 10)}T23:59:59.999`).getTime() + 1;
  }
  if (isDateOnlyCalendarDue(due)) {
    return new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1).getTime();
  }
  return due.getTime() + 1;
}

function chronologicalTime(item: AgendaItem, dateOnlyAtEndOfDay: boolean) {
  if ((item.kind === "task" || item.kind === "reminder") && isDateOnlyDueValue(item.at)) {
    const clock = dateOnlyAtEndOfDay ? "23:59:59" : "00:00:00";
    return new Date(`${item.at.slice(0, 10)}T${clock}`).getTime();
  }
  return Date.parse(item.at);
}

/** Keep the original selected-day ordering outside today's agenda. */
export function partitionWorkspaceAgenda<T extends AgendaItem>(
  selectedItems: readonly T[],
  personalItems: readonly T[],
  isToday: boolean,
  now: Date,
) {
  if (!isToday) return { attention: [], agenda: selectedItems };

  const attention = new Map<string, T>();
  for (const item of personalItems) {
    const overdueAt = calendarOverdueAt(item);
    if (overdueAt !== null && overdueAt <= now.getTime() && !attention.has(item.id)) {
      attention.set(item.id, item);
    }
  }
  const seen = new Set(attention.keys());
  return {
    attention: [...attention.values()].sort((a, b) =>
      chronologicalTime(a, false) - chronologicalTime(b, false) || a.id.localeCompare(b.id),
    ),
    agenda: selectedItems.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    }).sort((a, b) =>
      Number(Boolean(b.allDay || b.kind === "holiday")) - Number(Boolean(a.allDay || a.kind === "holiday")) ||
      chronologicalTime(a, true) - chronologicalTime(b, true),
    ),
  };
}
