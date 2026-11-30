import { describe, expect, test, beforeEach } from "bun:test";
import {
  clearVideoCallInvitesForTests,
  endInvite,
  getIncomingInviteForUser,
  getRingingInviteForRoom,
  listRingingInvitesForTests,
  markInviteJoined,
  startVideoCallInvite,
} from "./video-call-invites";

describe("video-call-invites", () => {
  beforeEach(() => {
    clearVideoCallInvitesForTests();
  });

  test("starts a ringing invite for peers", () => {
    const started = startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      conversationId: "room-1",
      callerId: "caller",
      callerName: "Alex",
      recipientIds: ["frank", "caller"],
    });
    expect(started?.created).toBe(true);
    expect(started?.invite.recipientIds).toEqual(["frank"]);
    expect(getIncomingInviteForUser("frank")?.roomId).toBe("room-1");
    expect(getIncomingInviteForUser("caller")).toBeNull();
    expect(listRingingInvitesForTests()).toHaveLength(1);
  });

  test("does not duplicate while already ringing", () => {
    const first = startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      callerId: "caller",
      callerName: "Alex",
      recipientIds: ["frank"],
    });
    const second = startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      callerId: "caller",
      callerName: "Alex",
      recipientIds: ["frank"],
    });
    expect(second?.created).toBe(false);
    expect(second?.invite.id).toBe(first?.invite.id);
    expect(listRingingInvitesForTests()).toHaveLength(1);
  });

  test("ending clears the invite for recipients", () => {
    startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      callerId: "caller",
      callerName: "Alex",
      recipientIds: ["frank"],
    });
    endInvite("room-1", "cancelled");
    expect(getRingingInviteForRoom("room-1")).toBeNull();
    expect(getIncomingInviteForUser("frank")).toBeNull();
  });

  test("recipient join ends the ring", () => {
    startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      callerId: "caller",
      callerName: "Alex",
      recipientIds: ["frank"],
    });
    markInviteJoined("room-1", "frank");
    expect(getIncomingInviteForUser("frank")).toBeNull();
  });
});
