import { create } from "zustand";

export type IncomingVideoCallInvite = {
  inviteId?: string;
  roomId: string;
  roomName: string;
  callerName: string;
  conversationId?: string;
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
  restoreBanner: () => void;
  /** Clear entirely (joined, left, cancelled, or expired). */
  clearInvite: (roomId?: string) => void;
};

export const useIncomingVideoCallStore = create<IncomingVideoCallState>(
  (set, get) => ({
    invite: null,
    bannerVisible: false,
    showInvite: (invite) => {
      const current = get().invite;
      const receivedAt = invite.receivedAt ?? Date.now();
      // Newer server invite for another room wins only if current banner is idle.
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
          receivedAt,
        },
        bannerVisible: true,
      });
    },
    minimizeInvite: (roomId) => {
      const current = get().invite;
      if (!current) return;
      if (roomId && current.roomId !== roomId) return;
      set({ bannerVisible: false });
    },
    restoreBanner: () => {
      if (!get().invite) return;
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
