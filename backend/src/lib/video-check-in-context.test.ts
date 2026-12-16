import { describe, expect, test } from "bun:test";
import type { PrismaClient } from "@prisma/client";
import {
  contextIncludesCheckInSelection,
  getCalendarVideoCallRecipientIds,
  isInvitedToCalendarVideoMeeting,
  parseVideoMeetingParticipantIds,
  resolveVideoCheckInContext,
  VideoRoomAccessError,
} from "./video-check-in-context";

const legacyCheckIn = {
  id: "check-in",
  teamId: "team-1",
  isOneOnOne: true,
  createdById: "leader",
  oneOnOneMemberUserId: "member",
  reminderMinutes: "[15]",
};

function calendarPrisma(event: Parameters<typeof getCalendarVideoCallRecipientIds>[1] & { id: string }) {
  const memberships = [
    { teamId: "team-1", userId: "leader", role: "owner" },
    { teamId: "team-1", userId: "member", role: "member" },
    { teamId: "team-1", userId: "invitee", role: "member" },
    { teamId: "team-1", userId: "uninvited", role: "member" },
    { teamId: "team-2", userId: "leader", role: "owner" },
    { teamId: "team-2", userId: "former-member", role: "member" },
  ];
  return {
    calendarEvent: { findUnique: async () => event },
    teamMember: {
      findUnique: async (args: {
        where: { userId_teamId: { userId: string; teamId: string } };
      }) => {
        const { userId, teamId } = args.where.userId_teamId;
        return memberships.find((m) => m.userId === userId && m.teamId === teamId) ?? null;
      },
      findMany: async ({ where }: {
        where: {
          teamId?: string | { in: string[] };
          userId?: string | { in?: string[]; not?: string };
          role?: { in: string[] };
        };
      }) => memberships
        .filter((m) => (
          (typeof where.teamId === "string" ? m.teamId === where.teamId : where.teamId?.in.includes(m.teamId) ?? true) &&
          (typeof where.userId === "string" ? m.userId === where.userId : (
            (where.userId?.in?.includes(m.userId) ?? true) && m.userId !== where.userId?.not
          )) &&
          (where.role?.in.includes(m.role) ?? true)
        ))
        .map((m) => ({
          ...m,
          team: { id: m.teamId, name: m.teamId },
          user: { id: m.userId, name: m.userId, email: `${m.userId}@example.com`, image: null },
        })),
    },
  } as unknown as PrismaClient;
}

describe("calendar video call recipients", () => {
  test("rings only distinct recorded check-in peers who still belong to the workspace", async () => {
    const event = {
      ...legacyCheckIn,
      reminderMinutes: JSON.stringify({
        assigneeIds: ["leader", "invitee", "invitee", "former-member"],
      }),
    };
    const prisma = calendarPrisma(event);

    expect(await getCalendarVideoCallRecipientIds(prisma, event, "leader")).toEqual([
      "member",
      "invitee",
    ]);
    expect(await getCalendarVideoCallRecipientIds(prisma, event, "member")).toEqual([
      "leader",
      "invitee",
    ]);
    expect(await getCalendarVideoCallRecipientIds(prisma, event, "uninvited")).toEqual([]);
  });

  test("legacy reminder arrays and malformed reminders ring only the other named participant", async () => {
    for (const reminderMinutes of ["[15]", "not-json"]) {
      const event = { ...legacyCheckIn, reminderMinutes };
      const prisma = calendarPrisma(event);
      expect(await getCalendarVideoCallRecipientIds(prisma, event, "leader")).toEqual(["member"]);
      expect(await getCalendarVideoCallRecipientIds(prisma, event, "member")).toEqual(["leader"]);
    }
  });

  test("does not fall back to the workspace without a current recorded peer", async () => {
    for (const oneOnOneMemberUserId of [null, "former-member"]) {
      const event = { ...legacyCheckIn, oneOnOneMemberUserId };
      expect(await getCalendarVideoCallRecipientIds(calendarPrisma(event), event, "leader")).toEqual([]);
    }
  });

  test("keeps regular calendar ringing workspace-wide even with assignees", async () => {
    const event = {
      ...legacyCheckIn,
      isOneOnOne: false,
      reminderMinutes: JSON.stringify({ assigneeIds: ["leader", "member"] }),
    };
    expect(await getCalendarVideoCallRecipientIds(calendarPrisma(event), event, "leader")).toEqual([
      "member",
      "invitee",
      "uninvited",
    ]);
    expect(isInvitedToCalendarVideoMeeting(event, "uninvited")).toBe(false);
    expect(isInvitedToCalendarVideoMeeting({ ...event, reminderMinutes: "[15]" }, "uninvited")).toBe(true);
  });
});

describe("video check-in context", () => {
  test("parses unique calendar participant ids and rejects legacy arrays", () => {
    expect(
      parseVideoMeetingParticipantIds(
        JSON.stringify({ assigneeIds: ["leader", "member", "member", 42] }),
      ),
    ).toEqual(["leader", "member"]);
    expect(parseVideoMeetingParticipantIds(JSON.stringify(["member"]))).toEqual([]);
    expect(parseVideoMeetingParticipantIds("not-json")).toEqual([]);
  });

  test("legacy check-in visibility and room access agree for current workspace members", async () => {
    const prisma = calendarPrisma(legacyCheckIn);
    for (const userId of ["leader", "member"]) {
      expect(isInvitedToCalendarVideoMeeting(legacyCheckIn, userId)).toBe(true);
      const context = await resolveVideoCheckInContext(prisma, userId, legacyCheckIn.id);
      expect(context.calendarEventId).toBe(legacyCheckIn.id);
    }
    expect(isInvitedToCalendarVideoMeeting(legacyCheckIn, "uninvited")).toBe(false);
    await expect(
      resolveVideoCheckInContext(prisma, "uninvited", legacyCheckIn.id),
    ).rejects.toThrow("Not invited to this meeting");
  });

  test("rejects former members and does not surface them through another workspace", async () => {
    const event = {
      ...legacyCheckIn,
      oneOnOneMemberUserId: "former-member",
      reminderMinutes: JSON.stringify({ assigneeIds: ["member", "former-member"] }),
    };
    const prisma = calendarPrisma(event);
    const context = await resolveVideoCheckInContext(prisma, "leader", event.id);
    expect(context.eligiblePairs.map(({ member }) => member.id)).toEqual(["member"]);
    await expect(
      resolveVideoCheckInContext(prisma, "former-member", event.id),
    ).rejects.toThrow("Not a team member");
  });

  test("returns only participant/workspace pairs managed by the caller", async () => {
    const prisma = {
      calendarEvent: {
        findUnique: async () => ({
          id: "event-1",
          teamId: "team-1",
          isOneOnOne: false,
          createdById: "leader",
          oneOnOneMemberUserId: null,
          reminderMinutes: JSON.stringify({
            assigneeIds: ["leader", "member", "outsider"],
          }),
        }),
      },
      conversationParticipant: { findUnique: async () => null },
      teamMember: {
        findUnique: async () => ({ userId: "leader" }),
        findMany: async (args: {
          where: {
            userId?: string | { in: string[] };
            teamId?: string | { in: string[] };
            role?: { in: string[] };
          };
        }) => {
          if (args.where.role) return [{ teamId: "team-1" }];
          if (
            typeof args.where.teamId === "object" &&
            typeof args.where.userId === "object"
          ) {
            return [
              {
                team: { id: "team-1", name: "Workspace" },
                user: {
                  id: "member",
                  name: "Member",
                  email: "member@example.com",
                  image: null,
                },
              },
            ];
          }
          return [];
        },
      },
    } as unknown as PrismaClient;

    const context = await resolveVideoCheckInContext(
      prisma,
      "leader",
      "event-1",
    );

    expect(context).toEqual({
      sourceVideoRoomId: "event-1",
      roomKind: "calendar",
      calendarEventId: "event-1",
      eligiblePairs: [
        {
          workspace: { id: "team-1", name: "Workspace" },
          member: {
            id: "member",
            name: "Member",
            email: "member@example.com",
            image: null,
          },
        },
      ],
    });
    expect(contextIncludesCheckInSelection(context, "team-1", "member")).toBe(true);
    expect(contextIncludesCheckInSelection(context, "team-1", "outsider")).toBe(false);
  });

  test("rejects a calendar room when the caller is not invited", async () => {
    const prisma = {
      calendarEvent: {
        findUnique: async () => ({
          id: "event-1",
          teamId: "team-1",
          isOneOnOne: false,
          createdById: "leader",
          oneOnOneMemberUserId: null,
          reminderMinutes: JSON.stringify({ assigneeIds: ["member"] }),
        }),
      },
      teamMember: {
        findUnique: async () => ({ userId: "leader" }),
      },
    } as unknown as PrismaClient;

    await expect(
      resolveVideoCheckInContext(prisma, "leader", "event-1"),
    ).rejects.toEqual(
      expect.objectContaining({
        message: "Not invited to this meeting",
        status: 403,
      } satisfies Partial<VideoRoomAccessError>),
    );
  });

  test("resolves a group room and preserves multi-workspace choices", async () => {
    const prisma = {
      calendarEvent: { findUnique: async () => null },
      conversationParticipant: {
        findUnique: async () => ({
          conversation: {
            isGroup: true,
            participants: [{ userId: "leader" }, { userId: "member" }],
          },
        }),
      },
      teamMember: {
        findMany: async (args: {
          where: {
            role?: { in: string[] };
            teamId?: { in: string[] };
            userId?: { in: string[] };
          };
        }) => {
          if (args.where.role) {
            return [{ teamId: "team-1" }, { teamId: "team-2" }];
          }
          if (args.where.teamId && args.where.userId) {
            return [
              {
                team: { id: "team-1", name: "One" },
                user: {
                  id: "member",
                  name: "Member",
                  email: "member@example.com",
                  image: null,
                },
              },
              {
                team: { id: "team-2", name: "Two" },
                user: {
                  id: "member",
                  name: "Member",
                  email: "member@example.com",
                  image: null,
                },
              },
            ];
          }
          return [];
        },
      },
    } as unknown as PrismaClient;

    const context = await resolveVideoCheckInContext(
      prisma,
      "leader",
      "group-1",
    );
    expect(context.roomKind).toBe("group");
    expect(context.eligiblePairs.map((pair) => pair.workspace.id)).toEqual([
      "team-1",
      "team-2",
    ]);
  });

  test("resolves a direct-message room with no eligible peer", async () => {
    const prisma = {
      calendarEvent: { findUnique: async () => null },
      conversationParticipant: {
        findUnique: async () => ({
          conversation: {
            isGroup: false,
            participants: [{ userId: "leader" }],
          },
        }),
      },
    } as unknown as PrismaClient;

    const context = await resolveVideoCheckInContext(
      prisma,
      "leader",
      "dm-1",
    );
    expect(context.roomKind).toBe("dm");
    expect(context.eligiblePairs).toEqual([]);
  });

  test("resolves a team room but hides tools from non-leaders", async () => {
    const prisma = {
      calendarEvent: { findUnique: async () => null },
      conversationParticipant: { findUnique: async () => null },
      teamMember: {
        findMany: async (args: {
          where: {
            userId?: string;
            teamId?: string;
            role?: { in: string[] };
          };
        }) => {
          if (args.where.role) return [];
          if (args.where.userId === "member") return [{ teamId: "team-1" }];
          if (args.where.teamId === "team-1") {
            return [{ userId: "member" }, { userId: "peer" }];
          }
          return [];
        },
      },
    } as unknown as PrismaClient;

    const context = await resolveVideoCheckInContext(
      prisma,
      "member",
      "team-1",
    );
    expect(context.roomKind).toBe("team");
    expect(context.eligiblePairs).toEqual([]);
  });
});
