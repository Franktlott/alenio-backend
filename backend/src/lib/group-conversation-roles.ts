import type { ConversationParticipantRole } from "@prisma/client";

export type GroupParticipantWithRole = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  isWorkplaceConnected: boolean;
  role: ConversationParticipantRole;
};

/** Any group participant can invite people (owner / admin / member). */
export function canAddGroupMembers(
  role: ConversationParticipantRole | null | undefined,
): boolean {
  return role === "owner" || role === "admin" || role === "member";
}

/** Owner/admin only — photo, name, and removing people. */
export function canManageGroupMembers(role: ConversationParticipantRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

export function canDeleteGroup(role: ConversationParticipantRole | null | undefined): boolean {
  return role === "owner";
}

export function canTransferGroupOwnership(role: ConversationParticipantRole | null | undefined): boolean {
  return role === "owner";
}

export function canManageGroupAdmins(role: ConversationParticipantRole | null | undefined): boolean {
  return role === "owner";
}

/** Owners can remove admins/members; admins can remove members only. Nobody can remove the owner. */
export function canRemoveGroupParticipant(
  actorRole: ConversationParticipantRole,
  targetRole: ConversationParticipantRole,
): boolean {
  if (targetRole === "owner") return false;
  if (actorRole === "owner") return true;
  if (actorRole === "admin") return targetRole === "member";
  return false;
}

export function formatGroupParticipants(
  participants: Array<{
    role: ConversationParticipantRole;
    user: {
      id: string;
      name: string | null;
      email: string | null;
      image: string | null;
      _count?: { teamMembers: number };
    };
  }>,
): GroupParticipantWithRole[] {
  return participants.map((participant) => ({
    id: participant.user.id,
    name: participant.user.name,
    email: participant.user.email,
    image: participant.user.image,
    isWorkplaceConnected: (participant.user._count?.teamMembers ?? 0) > 0,
    role: participant.role,
  }));
}
