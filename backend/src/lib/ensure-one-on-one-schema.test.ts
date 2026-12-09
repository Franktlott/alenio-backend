import { describe, expect, test } from "bun:test";
import type { PrismaClient } from "@prisma/client";
import { ensureOneOnOneSchema } from "./ensure-one-on-one-schema";

describe("ensureOneOnOneSchema video provenance", () => {
  test("idempotently adds room and calendar provenance columns", async () => {
    const statements: string[] = [];
    const prisma = {
      $executeRawUnsafe: async (statement: string) => {
        statements.push(statement);
        return 0;
      },
      task: { findMany: async () => [] },
    } as unknown as PrismaClient;

    await ensureOneOnOneSchema(prisma);

    const sql = statements.join("\n");
    expect(sql).toContain('ADD COLUMN "sourceVideoRoomId" TEXT');
    expect(sql).toContain('ADD COLUMN "calendarEventId" TEXT');
    expect(sql).toContain('"OneOnOneMeeting_calendarEventId_idx"');
    expect(sql).toContain('"OneOnOneMeeting_calendarEventId_fkey"');
    expect(sql).toContain(
      'REFERENCES "public"."CalendarEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE',
    );
    const followUpRepairs = statements.filter((statement) =>
      statement.includes('ADD CONSTRAINT "Task_oneOnOneMeetingId_fkey"'),
    );
    expect(followUpRepairs).toHaveLength(1);
    expect(followUpRepairs[0]).toContain(
      'REFERENCES "public"."OneOnOneMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE',
    );
    expect(followUpRepairs[0]).toContain(`confrelid = 'public."OneOnOneMeeting"'::regclass`);
    expect(sql).not.toMatch(/(?:ON|REFERENCES|ALTER TABLE|CREATE TABLE IF NOT EXISTS|UPDATE) "(?:Task|OneOnOneMeeting|OneOnOneTemplate|CalendarEvent|Team|User)"(?:\s|\()/);
  });
});
