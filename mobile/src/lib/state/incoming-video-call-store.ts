import { create } from "zustand";

export type IncomingVideoCallInvite = {
  inviteId?: string;
  sessionId?: string;
  roomId: string;
  roomName: string;
  callerName: string;
  conversationId?: string;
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
