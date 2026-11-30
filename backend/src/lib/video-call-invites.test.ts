import { describe, expect, test, beforeEach } from "bun:test";
import {
  clearVideoCallInvitesForTests,
  endInvite,
  getIncomingInviteForUser,
  getInviteForRoom,
  getRingingInviteForRoom,
  listLiveInvitesForTests,
  listRingingInvitesForTests,
  markInviteActive,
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

  test("does not duplicate while already ringing or active", () => {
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

    markInviteJoined("room-1", "frank");
    const third = startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      callerId: "other",
      callerName: "Other",
      recipientIds: ["frank"],
    });
    expect(third?.created).toBe(false);
    expect(listLiveInvitesForTests()).toHaveLength(1);
    expect(getInviteForRoom("room-1")?.status).toBe("active");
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

  test("recipient join marks active without dropping joinability", () => {
    startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      callerId: "caller",
      callerName: "Alex",
      recipientIds: ["frank", "sam"],
    });
    markInviteJoined("room-1", "frank");
    expect(getInviteForRoom("room-1")?.status).toBe("active");
    // Other peers can still see the live call to join quietly.
    expect(getIncomingInviteForUser("sam")?.status).toBe("active");
    expect(getIncomingInviteForUser("frank")?.status).toBe("active");
  });

  test("quiet re-join while active does not create a new ring", () => {
    startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      callerId: "caller",
      callerName: "Alex",
      recipientIds: ["frank"],
    });
    markInviteActive("room-1");
    const again = startVideoCallInvite({
      roomId: "room-1",
      roomName: "Alex",
      callerId: "frank",
      callerName: "Frank",
      recipientIds: ["caller"],
    });
    expect(again?.created).toBe(false);
  });
});
