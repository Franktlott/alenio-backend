import {
  publishRealtime,
  userRealtimeKey,
  type CallEndedEvent,
  type CallInviteEvent,
} from "./realtime-hub";

export type VideoCallInviteStatus = "ringing" | "active" | "ended";

export type VideoCallInvite = {
  id: string;
  roomId: string;
  roomName: string;
  conversationId: string | null;
  callerId: string;
  callerName: string;
  callerImage: string | null;
  recipientIds: string[];
  status: VideoCallInviteStatus;
  createdAt: number;
  expiresAt: number;
};

export type VideoCallEndReason = "cancelled" | "ended" | "joined" | "expired";

const INVITE_TTL_MS = 10 * 60 * 1000;
const invitesByRoom = new Map<string, VideoCallInvite>();

function pruneExpired(now = Date.now()) {
  const expiredRoomIds: string[] = [];
  for (const [roomId, invite] of invitesByRoom) {
    if (invite.status === "ended" || invite.expiresAt <= now) {
      expiredRoomIds.push(roomId);
    }
  }
  for (const roomId of expiredRoomIds) {
    const invite = invitesByRoom.get(roomId);
    if (!invite) continue;
    if (invite.status === "ended") {
      invitesByRoom.delete(roomId);
      continue;
    }
    endInvite(roomId, "expired", { silentIfMissing: true });
  }
}

function toInvitePayload(invite: VideoCallInvite): CallInviteEvent["invite"] {
  return {
    id: invite.id,
    roomId: invite.roomId,
    roomName: invite.roomName,
    conversationId: invite.conversationId ?? undefined,
    callerId: invite.callerId,
    callerName: invite.callerName,
    callerImage: invite.callerImage,
    status: invite.status === "active" ? "active" : "ringing",
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt,
  };
}

function publishInvite(invite: VideoCallInvite) {
  const event: CallInviteEvent = {
    type: "call.invite",
    channel: "call",
    invite: toInvitePayload(invite),
  };
  for (const userId of invite.recipientIds) {
    publishRealtime(event, userRealtimeKey(userId));
  }
}

function publishEnded(
  invite: VideoCallInvite,
  reason: VideoCallEndReason,
) {
  const event: CallEndedEvent = {
    type: "call.ended",
    channel: "call",
    roomId: invite.roomId,
    inviteId: invite.id,
    reason,
  };
  const audience = new Set([...invite.recipientIds, invite.callerId]);
  for (const userId of audience) {
    publishRealtime(event, userRealtimeKey(userId));
  }
}

export function getInviteForRoom(roomId: string): VideoCallInvite | null {
  pruneExpired();
  const invite = invitesByRoom.get(roomId);
  if (!invite || invite.status === "ended") return null;
  if (invite.expiresAt <= Date.now()) {
    endInvite(roomId, "expired");
    return null;
  }
  return invite;
}

export function getRingingInviteForRoom(roomId: string): VideoCallInvite | null {
  const invite = getInviteForRoom(roomId);
  return invite?.status === "ringing" ? invite : null;
}

/** Ringing or in-progress call the user can still join. */
export function getIncomingInviteForUser(userId: string): VideoCallInvite | null {
  pruneExpired();
  const now = Date.now();
  for (const invite of invitesByRoom.values()) {
    if (invite.status === "ended") continue;
    if (invite.expiresAt <= now) continue;
    if (invite.callerId === userId) continue;
    if (!invite.recipientIds.includes(userId)) continue;
    return invite;
  }
  return null;
}

export function startVideoCallInvite(input: {
  roomId: string;
  roomName: string;
  conversationId?: string | null;
  callerId: string;
  callerName: string;
  callerImage?: string | null;
  recipientIds: string[];
}): { invite: VideoCallInvite; created: boolean } | null {
  pruneExpired();
  const recipientIds = [...new Set(input.recipientIds.filter((id) => id && id !== input.callerId))];
  if (recipientIds.length === 0) return null;

  const existing = invitesByRoom.get(input.roomId);
  if (
    existing &&
    existing.status !== "ended" &&
    existing.expiresAt > Date.now()
  ) {
    // Already ringing or in progress — never re-notify.
    return { invite: existing, created: false };
  }

  const now = Date.now();
  const invite: VideoCallInvite = {
    id: `call_${input.roomId}_${now.toString(36)}`,
    roomId: input.roomId,
    roomName: input.roomName,
    conversationId: input.conversationId ?? null,
    callerId: input.callerId,
    callerName: input.callerName,
    callerImage: input.callerImage ?? null,
    recipientIds,
    status: "ringing",
    createdAt: now,
    expiresAt: now + INVITE_TTL_MS,
  };
  invitesByRoom.set(input.roomId, invite);
  publishInvite(invite);
  return { invite, created: true };
}

export function endInvite(
  roomId: string,
  reason: VideoCallEndReason,
  opts?: { silentIfMissing?: boolean; actorUserId?: string },
): VideoCallInvite | null {
  const invite = invitesByRoom.get(roomId);
  if (!invite) {
    if (!opts?.silentIfMissing) return null;
    return null;
  }
  if (invite.status === "ended") {
    invitesByRoom.delete(roomId);
    return invite;
  }
  invite.status = "ended";
  publishEnded(invite, reason);
  invitesByRoom.delete(roomId);
  return invite;
}

/**
 * Someone joined an existing ring:
 * - Clears peer banners (reason joined)
 * - Keeps room as `active` so later joiners do not re-notify
 */
export function markInviteJoined(roomId: string, joinerUserId: string): VideoCallInvite | null {
  const invite = getInviteForRoom(roomId);
  if (!invite) return null;

  if (invite.status === "active") {
    // Call already in progress — quiet join.
    return invite;
  }

  if (invite.status !== "ringing") return null;
  if (joinerUserId === invite.callerId) return null;
  if (!invite.recipientIds.includes(joinerUserId)) return null;

  invite.status = "active";
  // Extend TTL while the call is live.
  invite.expiresAt = Date.now() + INVITE_TTL_MS;
  publishEnded(invite, "joined");
  return invite;
}

/** Caller pressed Join — room is live even before anyone answers. */
export function markInviteActive(roomId: string): VideoCallInvite | null {
  const invite = getInviteForRoom(roomId);
  if (!invite) return null;
  if (invite.status === "active") return invite;
  if (invite.status !== "ringing") return null;
  invite.status = "active";
  invite.expiresAt = Date.now() + INVITE_TTL_MS;
  return invite;
}

export function listRingingInvitesForTests(): VideoCallInvite[] {
  pruneExpired();
  return [...invitesByRoom.values()].filter((i) => i.status === "ringing");
}

export function listLiveInvitesForTests(): VideoCallInvite[] {
  pruneExpired();
  return [...invitesByRoom.values()].filter(
    (i) => i.status === "ringing" || i.status === "active",
  );
}

export function clearVideoCallInvitesForTests() {
  invitesByRoom.clear();
}
