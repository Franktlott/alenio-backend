import { describe, expect, test } from "bun:test";
import { checkInEmptyCopy } from "./check-in-empty-copy";

describe("checkInEmptyCopy", () => {
  test("leaders can start now or schedule later for another member", () => {
    expect(
      checkInEmptyCopy({
        isSelf: false,
        canCreate: true,
        memberName: "John Doe",
      }),
    ).toEqual({
      title: "No check-ins yet",
      body: "Start a check-in with John now, or schedule one for later.",
      startLabel: "Start a check-in",
      scheduleLabel: "Schedule a check-in",
    });
  });

  test("leaders viewing themselves do not get self check-in CTAs", () => {
    expect(
      checkInEmptyCopy({
        isSelf: true,
        canCreate: true,
        memberName: "Frank Lott",
      }),
    ).toEqual({
      title: "No check-ins yet",
      body: "When a leader completes a check-in with you, it will show up here.",
      startLabel: null,
      scheduleLabel: null,
    });
  });

  test("members wait for a leader", () => {
    expect(
      checkInEmptyCopy({
        isSelf: true,
        canCreate: false,
        memberName: "John Doe",
      }),
    ).toEqual({
      title: "No check-ins yet",
      body: "Your check-ins will appear here once a leader runs one.",
      startLabel: null,
      scheduleLabel: null,
    });
  });

  test("read-only viewers wait for a leader for that person", () => {
    expect(
      checkInEmptyCopy({
        isSelf: false,
        canCreate: false,
        memberName: "John Doe",
      }),
    ).toEqual({
      title: "No check-ins yet",
      body: "Check-ins with John will appear here once a leader runs one.",
      startLabel: null,
      scheduleLabel: null,
    });
  });
});
