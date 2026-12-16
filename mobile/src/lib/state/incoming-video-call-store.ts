import { create } from "zustand";

export type IncomingVideoCallInvite = {
  inviteId?: string;
  sessionId?: string;
  roomId: string;
  roomName: string;
  callerName: string;
  conversationId?: string;
  callKind?: "check_in";
  status?: "ringing" | "active";
  participantCount?: number;
  startedAt?: number;
  receivedAt: number;
  expiresAt?: number;
};

type IncomingVideoCallState = {
  invite: IncomingVideoCallInvite | null;
  /** Full banner visible. When false, invite stays as a header camcorder chip. */
  bannerVisible: boolean;
  showInvite: (invite: Omit<IncomingVideoCallInvite, "receivedAt"> & { receivedAt?: number }) => void;
  /** Hide the banner but keep the header icon so the call is still reachable. */
  minimizeInvite: (roomId?: string) => void;
  /** Keep a live join chip after someone answers (no more banner). */
  markActive: (roomId?: string) => void;
  /**
   * Track a live call for the nav Join chip even if we never got a ring invite
   * (e.g. opened the chat first, or missed the realtime invite).
   */
  trackActiveCall: (
    invite: Omit<IncomingVideoCallInvite, "receivedAt" | "status"> & {
      receivedAt?: number;
      status?: "ringing" | "active";
    },
  ) => void;
  restoreBanner: () => void;
  /** Clear entirely (call ended / cancelled / expired). */
  clearInvite: (roomId?: string) => void;
};

export const useIncomingVideoCallStore = create<IncomingVideoCallState>(
  (set, get) => ({
    invite: null,
    bannerVisible: false,
    showInvite: (invite) => {
      const current = get().invite;
      const receivedAt = invite.receivedAt ?? Date.now();
      if (
        current &&
        current.roomId !== invite.roomId &&
        get().bannerVisible &&
        Date.now() - current.receivedAt < 45_000
      ) {
        return;
      }
      set({
        invite: {
          ...invite,
          status: invite.status ?? "ringing",
          receivedAt,
        },
        bannerVisible: invite.status !== "active",
      });
    },
    minimizeInvite: (roomId) => {
      const current = get().invite;
      if (!current) return;
      if (roomId && current.roomId !== roomId) return;
      set({ bannerVisible: false });
    },
    markActive: (roomId) => {
      const current = get().invite;
      if (!current) return;
      if (roomId && current.roomId !== roomId) return;
      set({
        invite: { ...current, status: "active" },
        bannerVisible: false,
      });
    },
    trackActiveCall: (invite) => {
      const current = get().invite;
      const receivedAt = invite.receivedAt ?? current?.receivedAt ?? Date.now();
      set({
        invite: {
          inviteId: invite.inviteId ?? invite.sessionId ?? current?.inviteId,
          sessionId: invite.sessionId ?? invite.inviteId ?? current?.sessionId,
          roomId: invite.roomId,
          roomName: invite.roomName || current?.roomName || "Video call",
          callerName: invite.callerName || current?.callerName || "Someone",
          conversationId: invite.conversationId ?? current?.conversationId,
          participantCount: invite.participantCount ?? current?.participantCount,
          startedAt: invite.startedAt ?? current?.startedAt,
          expiresAt: invite.expiresAt ?? current?.expiresAt,
          status: invite.status ?? "active",
          receivedAt,
        },
        // Live call → chip only (full ringing banner is for call.invite).
        bannerVisible: false,
      });
    },
    restoreBanner: () => {
      const current = get().invite;
      if (!current || current.status === "active") return;
      set({ bannerVisible: true });
    },
    clearInvite: (roomId) => {
      const current = get().invite;
      if (!current) return;
      if (roomId && current.roomId !== roomId) return;
      set({ invite: null, bannerVisible: false });
    },
  }),
);
