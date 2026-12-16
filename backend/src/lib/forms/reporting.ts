import type { PrismaClient } from "@prisma/client";
import type {
  FormAnalytics, FormAnswers, FormDefinition, FormExecution, FormField, FormFieldAnalytics, FormOccurrenceStatus,
} from "./contracts";
import { FormsError } from "./validation";

const DAY = 86_400_000;
const MAX_ANALYZED_RESPONSES = 2000;
const MAX_CSV_ROWS = 5000;
const NUMERIC = new Set(["number", "rating", "slider", "amount", "formula"]);
const CHOICE = new Set(["dropdown", "image_selection"]);
const BOOLEAN = new Set(["yes_no", "completion", "checkbox"]);

const isAsset = (value: unknown): value is { assetId: string; name: string } =>
  typeof value === "object" && value !== null && "assetId" in value;

/** Spreadsheet apps run text that starts with these as formulas; keep exported answers inert. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function formatCsvAnswer(field: FormField, value: unknown): string {
  if (value === undefined || value === null) return "";
  if (field.type === "completion") return value === true ? "Completed" : "Not completed";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (isAsset(value)) return value.name;
  if (Array.isArray(value)) return "[drawn]";
  if (typeof value === "object") {
    const point = value as { latitude?: number; longitude?: number };
    return typeof point.latitude === "number" ? `${point.latitude}, ${point.longitude}` : "";
  }
  return String(value);
}

export function summarizeField(field: FormField, answers: FormAnswers[]): FormFieldAnalytics {
  const values = answers.map((answer) => answer[field.id]).filter((value) => value !== undefined);
  const summary: FormFieldAnalytics = { fieldId: field.id, label: field.label, type: field.type, answered: values.length };
  if (BOOLEAN.has(field.type)) {
    summary.yes = values.filter((value) => value === true).length;
    summary.no = values.filter((value) => value === false).length;
  } else if (NUMERIC.has(field.type)) {
    const numbers = values.filter((value): value is number => typeof value === "number");
    if (numbers.length) {
      summary.average = Math.round((numbers.reduce((sum, value) => sum + value, 0) / numbers.length) * 100) / 100;
      summary.min = Math.min(...numbers);
      summary.max = Math.max(...numbers);
    }
  } else if (CHOICE.has(field.type)) {
    const counts = new Map<string, number>();
    for (const value of values) if (typeof value === "string") counts.set(value, (counts.get(value) ?? 0) + 1);
    summary.choices = [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 20);
  }
  return summary;
}

const analyzable = (field: FormField) => field.type !== "description" && field.type !== "signature";

export function createFormReporting(prisma: PrismaClient, refreshStatuses: (teamId: string) => Promise<void>) {
  async function latestDefinition(teamId: string, formId: string): Promise<FormDefinition> {
    const form = await prisma.workspaceForm.findUnique({ where: { teamId_id: { teamId, id: formId } }, select: { id: true } });
    if (!form) throw new FormsError(404, "NOT_FOUND", "Form not found");
    const version = await prisma.formVersion.findFirst({
      where: { teamId, formId }, orderBy: { version: "desc" }, select: { definition: true },
    });
    if (!version) throw new FormsError(404, "NOT_FOUND", "Form not found");
    return version.definition as FormDefinition;
  }

  return {
    async analytics(teamId: string, formId: string): Promise<FormAnalytics> {
      const definition = await latestDefinition(teamId, formId);
      const [total, recent7, last, recent, rows] = await Promise.all([
        prisma.formResponse.count({ where: { teamId, formId } }),
        prisma.formResponse.count({ where: { teamId, formId, submittedAt: { gte: new Date(Date.now() - 7 * DAY) } } }),
        prisma.formResponse.findFirst({ where: { teamId, formId }, orderBy: { submittedAt: "desc" }, select: { submittedAt: true } }),
        prisma.formResponse.findMany({
          where: { teamId, formId }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: 5,
          select: { id: true, submittedAt: true, submittedByName: true },
        }),
        prisma.formResponse.findMany({
          where: { teamId, formId }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: MAX_ANALYZED_RESPONSES, select: { answers: true },
        }),
      ]);
      const answers = rows.map((row) => row.answers as FormAnswers);
      return {
        totalResponses: total,
        last7Days: recent7,
        lastResponseAt: last?.submittedAt.toISOString() ?? null,
        recent: recent.map((row) => ({ id: row.id, submittedAt: row.submittedAt.toISOString(), submittedByName: row.submittedByName })),
        fields: definition.sections.flatMap((section) => section.fields).filter(analyzable).map((field) => summarizeField(field, answers)),
      };
    },

    async execution(teamId: string, formId: string, range: { from: Date; to: Date }, now = new Date(), scheduleId?: string): Promise<FormExecution> {
      await latestDefinition(teamId, formId);
      await refreshStatuses(teamId);
      const rows = await prisma.formOccurrence.findMany({
        where: { teamId, formId, ...(scheduleId ? { scheduleId } : {}), status: { not: "CANCELLED" }, windowStart: { gte: range.from, lte: range.to } },
        orderBy: [{ windowStart: "desc" }, { id: "desc" }],
        select: { id: true, windowStart: true, dueAt: true, status: true, assigneeUserId: true, completedAt: true, completedByUserId: true },
      });
      const live = (await prisma.formSchedule.count({
        where: { teamId, formId, ...(scheduleId ? { id: scheduleId } : {}), isActive: true, cancelledAt: null, recurrence: { not: "ON_DEMAND" } },
      })) > 0;
      const count = (...statuses: FormOccurrenceStatus[]) => rows.filter((row) => statuses.includes(row.status as FormOccurrenceStatus)).length;
      const completed = count("COMPLETED", "COMPLETED_LATE");
      const completedLate = count("COMPLETED_LATE");
      const missed = count("MISSED");
      const overdue = rows.filter((row) => row.status === "AVAILABLE" && row.dueAt < now).length;
      const upcoming = count("UPCOMING");
      const open = count("AVAILABLE") - overdue;
      const due = completed + missed + overdue;
      const completerIds = [...new Set(rows.flatMap((row) => row.completedByUserId ?? []))];
      const history = rows.slice(0, 50);
      const [users, responses, followUps] = await Promise.all([
        completerIds.length ? prisma.user.findMany({ where: { id: { in: completerIds } }, select: { id: true, name: true } }) : [],
        history.length
          ? prisma.formResponse.findMany({ where: { teamId, occurrenceId: { in: history.map((row) => row.id) } }, select: { id: true, occurrenceId: true } })
          : [],
        prisma.formFollowUp.findMany({ where: { teamId, formId }, select: { taskId: true } }),
      ]);
      const outstandingFollowUps = followUps.length
        ? await prisma.task.count({ where: { id: { in: followUps.map((row) => row.taskId) }, status: { not: "done" } } })
        : 0;
      const nameById = new Map(users.map((user) => [user.id, user.name]));
      const responseByOccurrence = new Map(responses.map((response) => [response.occurrenceId, response.id]));
      return {
        applicable: live || rows.length > 0,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        scheduled: rows.length,
        upcoming, open, overdue, completed, completedLate, missed,
        onTimePct: due ? Math.round(((completed - completedLate) / due) * 100) : null,
        completionPct: due ? Math.round((completed / due) * 100) : null,
        outstandingFollowUps,
        history: history.map((row) => ({
          id: row.id, windowStart: row.windowStart.toISOString(), dueAt: row.dueAt.toISOString(),
          status: row.status as FormOccurrenceStatus, assigneeUserId: row.assigneeUserId,
          completedAt: row.completedAt?.toISOString() ?? null,
          completedByName: row.completedByUserId ? nameById.get(row.completedByUserId) ?? null : null,
          responseId: responseByOccurrence.get(row.id) ?? null,
        })),
      };
    },

    async csv(teamId: string, formId: string): Promise<string> {
      const definition = await latestDefinition(teamId, formId);
      const fields = definition.sections.flatMap((section) => section.fields).filter(analyzable);
      const rows = await prisma.formResponse.findMany({
        where: { teamId, formId }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: MAX_CSV_ROWS,
        select: { id: true, submittedAt: true, submittedByName: true, occurrenceId: true, answers: true },
      });
      const header = ["Submitted at", "Submitted by", "Scheduled", ...fields.flatMap((field) => [
        field.label,
        ...(field.type === "yes_no" || (field.type === "completion" && field.evidence === "note") ? [`${field.label} (note)`] : []),
        ...(field.type === "completion" && field.evidence === "photo" ? [`${field.label} (photo)`] : []),
      ])];
      const lines = [header.map(csvCell).join(",")];
      for (const row of rows) {
        const answers = row.answers as FormAnswers;
        lines.push([
          row.submittedAt.toISOString(), row.submittedByName ?? "", row.occurrenceId ? "Yes" : "No",
          ...fields.flatMap((field) => [
            formatCsvAnswer(field, answers[field.id]),
            ...(field.type === "yes_no" || (field.type === "completion" && field.evidence === "note")
              ? [formatCsvAnswer(field, answers[`${field.id}:note`])] : []),
            ...(field.type === "completion" && field.evidence === "photo" ? [formatCsvAnswer(field, answers[`${field.id}:photo`])] : []),
          ]),
        ].map((cell) => csvCell(cell)).join(","));
      }
      return `${lines.join("\r\n")}\r\n`;
    },
  };
}

export type FormReporting = ReturnType<typeof createFormReporting>;
