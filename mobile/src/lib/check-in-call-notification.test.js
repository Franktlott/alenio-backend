import { expect, test } from "bun:test";
import { isCheckInCallPush } from "./check-in-call-notification";

test("recognizes a check-in start notification with a joinable room ID", () => {
  expect(isCheckInCallPush({
    type: "video_call",
    callKind: "check_in",
    roomId: "event-1",
    roomName: "Weekly check-in",
  })).toBe(true);
});

test("leaves chat calls, regular calendar calls, and meeting reminders unchanged", () => {
  expect(isCheckInCallPush({ type: "video_call", roomId: "chat-1", sessionId: "session-1" })).toBe(false);
  expect(isCheckInCallPush({ type: "video_call", roomId: "event-1", teamId: "team-1" })).toBe(false);
  expect(isCheckInCallPush({ type: "meeting_reminder", callKind: "check_in", roomId: "event-1" })).toBe(false);
});

test("does not silence an invalid check-in payload", () => {
  expect(isCheckInCallPush({ type: "video_call", callKind: "check_in" })).toBe(false);
  expect(isCheckInCallPush({ type: "video_call", callKind: "check_in", roomId: " " })).toBe(false);
});
