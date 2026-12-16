import { Prisma, type PrismaClient } from "@prisma/client";
import { canManageWorkspaceSettings } from "../workspace-role-policy";
import { getWorkspaceTimeZone } from "../workspace-timezone";
import { occurrenceAssignedToViewer } from "../walks/assign-filter";
import { localDateParts, startOfZonedDay, zonedLocalToUtc } from "../zoned-time";
import type {
  FormDefinition, FormOccurrence, FormOccurrenceStatus, FormSchedule, FormScheduleInput, FormScheduleStatus,
} from "./contracts";
import { planSlots, scheduleProblem, slotStatus, type PlanSchedule } from "./schedule-plan";
import { FormsError } from "./validation";

const OPEN = ["UPCOMING", "AVAILABLE"] as const;
const MAX_REMINDER_MS = 7 * 24 * 3_600_000;
const scheduleInclude = { windows: { orderBy: { sortOrder: "asc" as const } } };
type ScheduleRow = Prisma.FormScheduleGetPayload<{ include: typeof scheduleInclude }>;

const idList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === "string" && id.length > 0) : [];
const dateKey = (date: Date, timezone: string) => {
  const { year, month, day } = localDateParts(date, timezone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const ROLE_LABELS: Record<string, string> = { owner: "Owners", team_leader: "Team leaders", member: "Members" };

/** "Team leaders", "Alex Kim", "Alex Kim, Sam Lee" or "Alex Kim +2". Null when it is open to every eligible member. */
function assignedLabel(
  schedule: { assignScope: string; assignRole: string | null; assignUserIds: unknown },
  names: Map<string, string | null>,
): string | null {
  if (schedule.assignScope === "ROLE") return schedule.assignRole ? ROLE_LABELS[schedule.assignRole] ?? schedule.assignRole : null;
  if (schedule.assignScope !== "USER") return null;
  const people = idList(schedule.assignUserIds).map((id) => names.get(id) || "Member");
  if (!people.length) return null;
  return people.length <= 2 ? people.join(", ") : `${people[0]} +${people.length - 1}`;
}

function scheduleStatus(row: ScheduleRow, now: Date): FormScheduleStatus {
  if (row.cancelledAt) return "CANCELLED";
  if (!row.isActive) return "PAUSED";
  if (row.effectiveTo && row.effectiveTo < now) return "COMPLETED";
  return row.effectiveFrom > now ? "UPCOMING" : "ACTIVE";
}

type ScheduleExtras = { formTitle: string; names: Map<string, string | null>; now: Date; nextDueAt: Date | null; recent: FormSchedule["recent"] };

function scheduleDto(row: ScheduleRow, extras: ScheduleExtras): FormSchedule {
  return {
    id: row.id,
    formId: row.formId,
    name: row.name?.trim() || extras.formTitle,
    timezone: row.timezone,
    recurrence: row.recurrence as FormSchedule["recurrence"],
    daysOfWeek: Array.isArray(row.daysOfWeek) ? (row.daysOfWeek as number[]) : [],
    dayOfMonth: row.dayOfMonth,
    startDate: dateKey(row.effectiveFrom, row.timezone),
    // effectiveTo is the end of the last local day; step back one millisecond to read that day.
    endDate: row.effectiveTo ? dateKey(new Date(row.effectiveTo.getTime() - 1), row.timezone) : null,
    windows: row.windows.map(({ startMinutes, dueMinutes, graceMinutes }) => ({ startMinutes, dueMinutes, graceMinutes })),
    assignScope: row.assignScope as FormSchedule["assignScope"],
    assignRole: row.assignRole,
    assignUserIds: idList(row.assignUserIds),
    completionMode: row.completionMode as FormSchedule["completionMode"],
    reminderMinutes: row.reminderMinutes,
    isActive: row.isActive,
    status: scheduleStatus(row, extras.now),
    assignedTo: assignedLabel(row, extras.names),
    nextDueAt: extras.nextDueAt?.toISOString() ?? null,
    recent: extras.recent,
  };
}

const planOf = (row: ScheduleRow): PlanSchedule => ({
  timezone: row.timezone,
  recurrence: row.recurrence,
  daysOfWeek: Array.isArray(row.daysOfWeek) ? (row.daysOfWeek as number[]) : [],
  dayOfMonth: row.dayOfMonth,
  effectiveFrom: row.effectiveFrom,
  effectiveTo: row.effectiveTo,
  windows: row.windows,
});

type ClaimInput = {
  teamId: string;
  formId: string;
  occurrenceId: string;
  userId: string;
  now: Date;
};

/**
 * Validates and completes an occurrence inside the submit transaction, so an
 * occurrence is satisfied exactly once even when two people submit together.
 */
export async function claimOccurrence(tx: Prisma.TransactionClient, input: ClaimInput) {
  const { teamId, formId, occurrenceId, userId, now } = input;
  const occurrence = await tx.formOccurrence.findFirst({
    where: { id: occurrenceId, teamId, formId },
    include: { schedule: { select: { assignScope: true, assignRole: true, assignUserIds: true, completionMode: true } } },
  });
  if (!occurrence) throw new FormsError(404, "OCCURRENCE_NOT_FOUND", "This scheduled item no longer exists.");
  const member = await tx.teamMember.findUnique({ where: { userId_teamId: { userId, teamId } }, select: { role: true } });
  if (!member) throw new FormsError(403, "FORBIDDEN", "Not a workspace member");
  const individual = occurrence.schedule.completionMode === "INDIVIDUAL";
  const allowed = canManageWorkspaceSettings(member.role)
    || (individual ? occurrence.assigneeUserId === userId : occurrenceAssignedToViewer(occurrence.schedule, { userId, role: member.role }));
  if (!allowed) throw new FormsError(403, "NOT_ASSIGNED", "This isn't assigned to you.");
  if (occurrence.status === "COMPLETED" || occurrence.status === "COMPLETED_LATE") {
    throw new FormsError(409, "OCCURRENCE_COMPLETED", "This was already completed.");
  }
  if (occurrence.status === "CANCELLED") throw new FormsError(409, "OCCURRENCE_CANCELLED", "This was cancelled.");
  if (now < occurrence.windowStart) throw new FormsError(409, "OCCURRENCE_NOT_OPEN", "This isn't open yet.");
  if (now > occurrence.graceEndsAt) throw new FormsError(409, "OCCURRENCE_CLOSED", "The time to complete this has passed.");
  const status: FormOccurrenceStatus = now <= occurrence.dueAt ? "COMPLETED" : "COMPLETED_LATE";
  return {
    complete: async () => {
      const result = await tx.formOccurrence.updateMany({
        where: { id: occurrenceId, status: { in: [...OPEN, "MISSED"] }, graceEndsAt: { gte: now } },
        data: { status, completedAt: now, completedByUserId: userId },
      });
      if (!result.count) throw new FormsError(409, "OCCURRENCE_COMPLETED", "This was already completed.");
    },
  };
}

type Notify = (userIds: string[], title: string, body: string, data: Record<string, unknown>, teamId: string) => Promise<unknown>;

export function createFormScheduleService(prisma: PrismaClient, deps: { notify?: Notify } = {}) {
  async function enabledTeamIds(teamIds?: string[]) {
    const rows = await prisma.formSettings.findMany({
      where: { enabled: true, ...(teamIds ? { teamId: { in: teamIds } } : {}) }, select: { teamId: true },
    });
    return rows.map((row) => row.teamId);
  }

  async function assignees(schedule: ScheduleRow): Promise<string[]> {
    const members = await prisma.teamMember.findMany({ where: { teamId: schedule.teamId }, select: { userId: true, role: true } });
    const ids = new Set(idList(schedule.assignUserIds));
    return members.filter((member) =>
      schedule.assignScope === "ROLE" ? member.role === schedule.assignRole
        : schedule.assignScope === "USER" ? ids.has(member.userId) : true,
    ).map((member) => member.userId);
  }

  /** Create the occurrences a schedule should have in the near term and drop open ones it no longer should. */
  async function materialize(scheduleId: string, daysAhead = 14, now = new Date()) {
    const schedule = await prisma.formSchedule.findUnique({
      where: { id: scheduleId }, include: { ...scheduleInclude, form: { select: { archivedAt: true, versions: { take: 1, select: { id: true } } } } },
    });
    if (!schedule) return { created: 0 };
    const live = schedule.isActive && !schedule.cancelledAt && schedule.recurrence !== "ON_DEMAND" && !schedule.form.archivedAt && schedule.form.versions.length > 0
      && (await enabledTeamIds([schedule.teamId])).length > 0;
    const slots = live ? planSlots(planOf(schedule), now, daysAhead, schedule.updatedAt) : [];
    const people = live && slots.length ? (schedule.completionMode === "INDIVIDUAL" ? await assignees(schedule) : [""]) : [];
    const expected = new Map<string, { windowStart: Date; dueAt: Date; graceEndsAt: Date; scheduleWindowId: string; assigneeUserId: string }>();
    for (const slot of slots) {
      for (const assigneeUserId of people) expected.set(`${slot.windowStart.getTime()}|${assigneeUserId}`, { ...slot, assigneeUserId });
    }
    const rangeStart = new Date(startOfZonedDay(now, schedule.timezone).getTime() - 86_400_000);
    const existing = await prisma.formOccurrence.findMany({
      where: { scheduleId, windowStart: { gte: new Date(rangeStart.getTime() - 86_400_000) } },
      select: { id: true, windowStart: true, assigneeUserId: true, status: true, dueAt: true, graceEndsAt: true },
    });
    const byKey = new Map(existing.map((row) => [`${row.windowStart.getTime()}|${row.assigneeUserId}`, row]));
    const toCreate = [...expected.entries()].filter(([key]) => !byKey.has(key)).map(([, slot]) => ({
      teamId: schedule.teamId, formId: schedule.formId, scheduleId, ...slot, status: slotStatus(now, slot),
    }));
    if (toCreate.length) await prisma.formOccurrence.createMany({ data: toCreate, skipDuplicates: true });
    for (const [key, slot] of expected) {
      const row = byKey.get(key);
      if (!row || row.status === "COMPLETED" || row.status === "COMPLETED_LATE") continue;
      const status = slotStatus(now, slot);
      if (row.status !== status || row.dueAt.getTime() !== slot.dueAt.getTime() || row.graceEndsAt.getTime() !== slot.graceEndsAt.getTime()) {
        await prisma.formOccurrence.update({
          where: { id: row.id },
          data: { status, dueAt: slot.dueAt, graceEndsAt: slot.graceEndsAt, scheduleWindowId: slot.scheduleWindowId },
        });
      }
    }
    // Open occurrences that no longer belong (changed windows, paused, archived) are cancelled or removed; history stays.
    const stale = existing.filter((row) => !expected.has(`${row.windowStart.getTime()}|${row.assigneeUserId}`)
      && (row.status === "UPCOMING" || row.status === "AVAILABLE") && row.windowStart >= rangeStart);
    if (stale.length) await prisma.formOccurrence.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } });
    return { created: toCreate.length };
  }

  const lastEnsure = new Map<string, number>();

  return {
    /** Every schedule of one form (running, upcoming, paused, finished and cancelled), newest activity first. */
    async forForm(teamId: string, formId: string, now = new Date()): Promise<FormSchedule[]> {
      const form = await prisma.workspaceForm.findUnique({
        where: { teamId_id: { teamId, id: formId } },
        select: { id: true, versions: { orderBy: { version: "desc" }, take: 1, select: { definition: true } } },
      });
      if (!form) throw new FormsError(404, "NOT_FOUND", "Form not found");
      await this.refreshStatuses(teamId, now);
      const rows = await prisma.formSchedule.findMany({
        where: { teamId, formId, recurrence: { not: "ON_DEMAND" } }, include: scheduleInclude, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      if (!rows.length) return [];
      const formTitle = (form.versions[0]?.definition as FormDefinition | undefined)?.title?.trim() || "Untitled form";
      const userIds = [...new Set(rows.flatMap((row) => idList(row.assignUserIds)))];
      const [users, recent] = await Promise.all([
        userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [],
        prisma.formOccurrence.findMany({
          where: { scheduleId: { in: rows.map((row) => row.id) }, status: { not: "CANCELLED" }, windowStart: { gte: new Date(now.getTime() - 30 * 86_400_000), lte: now } },
          select: { scheduleId: true, status: true, dueAt: true },
        }),
      ]);
      const names = new Map(users.map((user) => [user.id, user.name]));
      return rows.map((row) => {
        const mine = recent.filter((occurrence) => occurrence.scheduleId === row.id);
        const completed = mine.filter((o) => o.status === "COMPLETED" || o.status === "COMPLETED_LATE").length;
        const missed = mine.filter((o) => o.status === "MISSED").length;
        const overdue = mine.filter((o) => o.status === "AVAILABLE" && o.dueAt < now).length;
        const due = completed + missed + overdue;
        const live = scheduleStatus(row, now) === "ACTIVE" || scheduleStatus(row, now) === "UPCOMING";
        const next = live ? planSlots(planOf(row), now, 62).filter((slot) => slot.dueAt > now).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0] : undefined;
        return scheduleDto(row, {
          formTitle, names, now, nextDueAt: next?.dueAt ?? null,
          recent: { completed, missed, overdue, completionPct: due ? Math.round((completed / due) * 100) : null },
        });
      });
    },

    /** Running and upcoming schedules per form, for the library. Forms without any are absent. */
    async counts(teamId: string, now = new Date()): Promise<Record<string, number>> {
      const rows = await prisma.formSchedule.findMany({
        where: { teamId, isActive: true, cancelledAt: null, recurrence: { not: "ON_DEMAND" }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] },
        select: { formId: true },
      });
      const counts: Record<string, number> = {};
      for (const { formId } of rows) counts[formId] = (counts[formId] ?? 0) + 1;
      return counts;
    },

    async create(teamId: string, formId: string, input: FormScheduleInput): Promise<FormSchedule> {
      return this.write(teamId, formId, undefined, input);
    },

    async update(teamId: string, formId: string, scheduleId: string, input: FormScheduleInput): Promise<FormSchedule> {
      return this.write(teamId, formId, scheduleId, input);
    },

    async write(teamId: string, formId: string, scheduleId: string | undefined, input: FormScheduleInput): Promise<FormSchedule> {
      const problem = scheduleProblem(input);
      if (problem) throw new FormsError(400, "VALIDATION_ERROR", problem);
      const form = await prisma.workspaceForm.findUnique({ where: { teamId_id: { teamId, id: formId } }, select: { id: true } });
      if (!form) throw new FormsError(404, "NOT_FOUND", "Form not found");
      if (scheduleId) {
        const existing = await prisma.formSchedule.findFirst({ where: { id: scheduleId, teamId, formId, recurrence: { not: "ON_DEMAND" } }, select: { cancelledAt: true } });
        if (!existing) throw new FormsError(404, "NOT_FOUND", "Schedule not found");
        if (existing.cancelledAt) throw new FormsError(409, "SCHEDULE_CANCELLED", "This schedule was cancelled.");
      }
      const timezone = input.timezone ?? await getWorkspaceTimeZone(prisma, teamId);
      const now = new Date();
      const zonedDay = (date: string, endOfDay: boolean) => {
        const [year, month, day] = date.split("-").map(Number) as [number, number, number];
        return zonedLocalToUtc(year, month, day, endOfDay ? 24 * 60 : 0, timezone);
      };
      const effectiveFrom = input.startDate ? zonedDay(input.startDate, false) : startOfZonedDay(now, timezone);
      const effectiveTo = input.recurrence === "ONCE" ? zonedDay(input.startDate!, true)
        : input.endDate ? zonedDay(input.endDate, true) : null;
      const data = {
        name: input.name?.trim() || null,
        timezone,
        recurrence: input.recurrence,
        daysOfWeek: input.recurrence === "WEEKLY" ? [...new Set(input.daysOfWeek ?? [])].sort() : undefined,
        dayOfMonth: input.recurrence === "MONTHLY" ? input.dayOfMonth ?? localDateParts(effectiveFrom, timezone).day : null,
        effectiveFrom,
        effectiveTo,
        assignScope: input.assignScope,
        assignRole: input.assignScope === "ROLE" ? input.assignRole?.trim() ?? null : null,
        assignUserIds: input.assignScope === "USER" ? [...new Set(input.assignUserIds ?? [])] : undefined,
        // One shared item is the only thing that makes sense when nobody in particular is assigned.
        completionMode: input.assignScope === "WORKSPACE" ? "SHARED" : input.completionMode,
        reminderMinutes: input.reminderMinutes ?? null,
        isActive: input.isActive,
      };
      const saved = await prisma.$transaction(async (tx) => {
        const row = scheduleId
          ? await tx.formSchedule.update({
            where: { id: scheduleId },
            data: { ...data, daysOfWeek: data.daysOfWeek ?? Prisma.DbNull, assignUserIds: data.assignUserIds ?? Prisma.DbNull },
            select: { id: true },
          })
          : await tx.formSchedule.create({ data: { teamId, formId, ...data }, select: { id: true } });
        await tx.formScheduleWindow.deleteMany({ where: { scheduleId: row.id } });
        if (input.windows.length) {
          await tx.formScheduleWindow.createMany({ data: input.windows.map((window, sortOrder) => ({ scheduleId: row.id, ...window, sortOrder })) });
        }
        return row;
      });
      await materialize(saved.id, 14, now);
      return this.one(teamId, formId, saved.id, now);
    },

    async one(teamId: string, formId: string, scheduleId: string, now = new Date()): Promise<FormSchedule> {
      const found = (await this.forForm(teamId, formId, now)).find((schedule) => schedule.id === scheduleId);
      if (!found) throw new FormsError(404, "NOT_FOUND", "Schedule not found");
      return found;
    },

    /** Pause or resume one schedule. Other schedules of the same form are untouched. */
    async setPaused(teamId: string, formId: string, scheduleId: string, paused: boolean): Promise<FormSchedule> {
      const existing = await prisma.formSchedule.findFirst({ where: { id: scheduleId, teamId, formId, recurrence: { not: "ON_DEMAND" } }, select: { cancelledAt: true } });
      if (!existing) throw new FormsError(404, "NOT_FOUND", "Schedule not found");
      if (existing.cancelledAt) throw new FormsError(409, "SCHEDULE_CANCELLED", "This schedule was cancelled.");
      await prisma.formSchedule.update({ where: { id: scheduleId }, data: { isActive: !paused } });
      await materialize(scheduleId);
      return this.one(teamId, formId, scheduleId);
    },

    /** Stops the schedule for good. Open items are cancelled; everything already completed or missed stays as history. */
    async cancel(teamId: string, formId: string, scheduleId: string): Promise<FormSchedule> {
      const existing = await prisma.formSchedule.findFirst({ where: { id: scheduleId, teamId, formId, recurrence: { not: "ON_DEMAND" } }, select: { id: true } });
      if (!existing) throw new FormsError(404, "NOT_FOUND", "Schedule not found");
      await prisma.$transaction([
        prisma.formSchedule.update({ where: { id: scheduleId }, data: { isActive: false, cancelledAt: new Date() } }),
        prisma.formOccurrence.updateMany({ where: { scheduleId, status: { in: [...OPEN] } }, data: { status: "CANCELLED" } }),
      ]);
      return this.one(teamId, formId, scheduleId);
    },

    /** Push a reminder once per occurrence, `reminderMinutes` before it is due. Safe to call on every job tick. */
    async sendReminders(now = new Date()): Promise<number> {
      if (!deps.notify) return 0;
      const rows = await prisma.formOccurrence.findMany({
        where: {
          reminderSentAt: null, status: { in: [...OPEN] }, dueAt: { gt: now, lte: new Date(now.getTime() + MAX_REMINDER_MS) },
          schedule: { isActive: true, cancelledAt: null, reminderMinutes: { not: null } }, form: { archivedAt: null },
        },
        include: { schedule: { include: scheduleInclude } },
        orderBy: { dueAt: "asc" },
        take: 500,
      });
      const due = rows.filter((row) => row.dueAt.getTime() - (row.schedule.reminderMinutes ?? 0) * 60_000 <= now.getTime());
      let sent = 0;
      for (const row of due) {
        // Claim first so two instances (or a retry) never remind twice.
        const claim = await prisma.formOccurrence.updateMany({ where: { id: row.id, reminderSentAt: null }, data: { reminderSentAt: now } });
        if (!claim.count) continue;
        const definition = (await prisma.formVersion.findFirst({ where: { teamId: row.teamId, formId: row.formId }, orderBy: { version: "desc" }, select: { definition: true } }))?.definition as FormDefinition | undefined;
        const recipients = row.assigneeUserId ? [row.assigneeUserId] : await assignees(row.schedule);
        if (!recipients.length) continue;
        const dueLabel = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: row.schedule.timezone }).format(row.dueAt);
        await deps.notify(recipients, definition?.title?.trim() || row.schedule.name || "Form due soon", `Due at ${dueLabel}`, {
          type: "form_reminder", teamId: row.teamId, formId: row.formId, occurrenceId: row.id,
        }, row.teamId).then(() => { sent += 1; }, (error) => console.error("[forms] reminder failed", error instanceof Error ? error.name : error));
      }
      return sent;
    },

    materialize,

    /** Materialize every live schedule (periodic job) or only one workspace's (lazy, throttled). */
    async materializeAll(daysAhead = 14, teamId?: string) {
      const teams = await enabledTeamIds(teamId ? [teamId] : undefined);
      if (!teams.length) return { schedules: 0, created: 0 };
      const schedules = await prisma.formSchedule.findMany({
        where: { teamId: { in: teams }, isActive: true, cancelledAt: null, recurrence: { not: "ON_DEMAND" }, form: { archivedAt: null, versions: { some: {} } } },
        select: { id: true },
      });
      let created = 0;
      for (const { id } of schedules) {
        try {
          created += (await materialize(id, daysAhead)).created;
        } catch (error) {
          console.error("[forms] materialize failed", id, error instanceof Error ? error.name : error);
        }
      }
      return { schedules: schedules.length, created };
    },

    async ensureForTeam(teamId: string, daysAhead = 2, force = false) {
      const last = lastEnsure.get(teamId) ?? 0;
      if (!force && Date.now() - last < 3 * 60_000) return;
      lastEnsure.set(teamId, Date.now());
      try {
        await this.materializeAll(daysAhead, teamId);
      } catch (error) {
        lastEnsure.delete(teamId);
        throw error;
      }
    },

    async refreshStatuses(teamId?: string, now = new Date()) {
      const scope = teamId ? { teamId } : {};
      await prisma.formOccurrence.updateMany({
        where: { ...scope, status: "UPCOMING", windowStart: { lte: now }, graceEndsAt: { gte: now } }, data: { status: "AVAILABLE" },
      });
      await prisma.formOccurrence.updateMany({
        where: { ...scope, status: { in: [...OPEN] }, graceEndsAt: { lt: now } }, data: { status: "MISSED" },
      });
    },

    async cancelOpen(teamId: string, formId: string) {
      await prisma.formOccurrence.updateMany({ where: { teamId, formId, status: { in: [...OPEN] } }, data: { status: "CANCELLED" } });
    },

    async list(
      teamId: string,
      userId: string,
      options: { from: Date; to: Date; formId?: string; status?: string },
    ): Promise<FormOccurrence[]> {
      const member = await prisma.teamMember.findUnique({ where: { userId_teamId: { userId, teamId } }, select: { role: true } });
      if (!member) throw new FormsError(403, "FORBIDDEN", "Not a workspace member");
      const viewer = { userId, role: member.role };
      // A hidden tool offers no scheduled work, even to managers; its history is untouched.
      if (!(await enabledTeamIds([teamId])).length) return [];
      await this.refreshStatuses(teamId);
      await this.ensureForTeam(teamId).catch((error) => console.error("[forms] ensure occurrences failed", error instanceof Error ? error.name : error));
      const manager = canManageWorkspaceSettings(viewer.role);
      const rows = await prisma.formOccurrence.findMany({
        where: {
          teamId, ...(options.formId ? { formId: options.formId } : {}),
          status: options.status ? options.status : { not: "CANCELLED" },
          windowStart: { gte: options.from, lte: options.to },
          form: { archivedAt: null, versions: { some: {} } },
          ...(manager ? {} : { OR: [{ assigneeUserId: viewer.userId }, { assigneeUserId: "" }] }),
        },
        include: { schedule: { select: { name: true, assignScope: true, assignRole: true, assignUserIds: true, completionMode: true } } },
        orderBy: [{ windowStart: "asc" }, { id: "asc" }],
        take: 500,
      });
      const visible = manager ? rows : rows.filter((row) => row.assigneeUserId === viewer.userId
        || (row.assigneeUserId === "" && occurrenceAssignedToViewer(row.schedule, viewer)));
      if (!visible.length) return [];
      const formIds = [...new Set(visible.map((row) => row.formId))];
      const completerIds = [...new Set(visible.flatMap((row) => row.completedByUserId ?? []))];
      const personIds = [...new Set([...completerIds, ...visible.flatMap((row) => [...idList(row.schedule.assignUserIds), ...(row.assigneeUserId ? [row.assigneeUserId] : [])])])];
      const [forms, responses, users] = await Promise.all([
        prisma.workspaceForm.findMany({
          where: { teamId, id: { in: formIds } },
          select: { id: true, versions: { orderBy: { version: "desc" }, take: 1, select: { definition: true } } },
        }),
        prisma.formResponse.findMany({
          where: { teamId, occurrenceId: { in: visible.map((row) => row.id) } }, select: { id: true, occurrenceId: true },
        }),
        personIds.length
          ? prisma.user.findMany({ where: { id: { in: personIds } }, select: { id: true, name: true } })
          : Promise.resolve([] as { id: string; name: string | null }[]),
      ]);
      const formById = new Map(forms.map((form) => [form.id, form]));
      const responseByOccurrence = new Map(responses.map((response) => [response.occurrenceId, response.id]));
      const nameById = new Map(users.map((user) => [user.id, user.name]));
      return visible.flatMap((row) => {
        const form = formById.get(row.formId);
        const definition = form?.versions[0]?.definition as FormDefinition | undefined;
        if (!form || !definition) return [];
        const scheduleName = row.schedule.name?.trim() || null;
        return [{
          id: row.id,
          formId: row.formId,
          scheduleId: row.scheduleId,
          title: definition.title,
          scheduleName: scheduleName && scheduleName !== definition.title.trim() ? scheduleName : null,
          kind: definition.sections.some((section) => section.fields.some((field) => field.type === "completion")) ? "checklist" as const : "form" as const,
          assignedTo: row.assigneeUserId ? nameById.get(row.assigneeUserId) ?? "Member" : assignedLabel(row.schedule, nameById),
          windowStart: row.windowStart.toISOString(),
          dueAt: row.dueAt.toISOString(),
          graceEndsAt: row.graceEndsAt.toISOString(),
          status: row.status as FormOccurrenceStatus,
          assigneeUserId: row.assigneeUserId,
          completionMode: row.schedule.completionMode as FormSchedule["completionMode"],
          completedAt: row.completedAt?.toISOString() ?? null,
          completedByUserId: row.completedByUserId,
          completedByName: row.completedByUserId ? nameById.get(row.completedByUserId) ?? null : null,
          responseId: responseByOccurrence.get(row.id) ?? null,
        }];
      });
    },
  };
}

export type FormScheduleService = ReturnType<typeof createFormScheduleService>;
