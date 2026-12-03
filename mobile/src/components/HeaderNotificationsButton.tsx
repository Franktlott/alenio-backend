import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  Alert,
  Linking,
} from "react-native";
import {
  useQueries,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Bell,
  Check,
  Crown,
  Smartphone,
  Mail,
  Settings,
  X,
} from "lucide-react-native";
import { router } from "expo-router";
import { toast } from "burnt";
import { api } from "@/lib/api/api";
import { useSession } from "@/lib/auth/use-session";
import { useTeamStore } from "@/lib/state/team-store";
import type { ConnectionEntry, ConnectionsResponse, Team } from "@/lib/types";
import { UserAvatar } from "@/components/UserAvatar";
import { formatRelativeTime } from "@/components/activity/types";
import { connectionRequestErrorMessage } from "@/lib/connection-request-error";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
} from "@/components/AlenioBottomSheet";
import {
  cancelTeamInvite,
  fetchTeamInvites,
  resendTeamInvite,
  type TeamInvite,
} from "@/lib/team-invites-api";
import {
  acceptOwnershipTransfer,
  cancelOwnershipTransfer,
  completeOwnershipTransferPayment,
  declineOwnershipTransfer,
  fetchIncomingOwnershipTransfers,
  fetchOutgoingOwnershipTransfers,
  openOwnershipCelebration,
  type OwnershipTransfer,
} from "@/lib/ownership-transfer-api";
import {
  HEADER_BUTTON_HIT_SLOP,
  HEADER_LIGHT_ICON_COLOR,
} from "@/lib/header-brand";

type JoinRequest = {
  id: string;
  status: string;
  teamId: string;
  createdAt: string;
  user?: { id: string; name: string; email: string; image: string | null };
};

type GoLoginRequest = {
  id: string;
  status: string;
  teamId: string;
  deviceId: string;
  deviceLabel: string | null;
  createdAt: string;
};

type MyJoinRequest = {
  id: string;
  status: string;
  createdAt: string;
  team: { id: string; name: string; image: string | null };
};

type PendingEvent = {
  id: string;
  title: string;
  startDate: string;
  teamId?: string;
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function formatOwnershipExpiry(iso: string) {
  const end = new Date(iso);
  if (Number.isNaN(end.getTime())) return "Expires soon";
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const startOfEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const days = Math.round(
    (startOfEnd.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000),
  );
  const dateLabel = end.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  if (days < 0) return `Expired ${dateLabel}`;
  if (days === 0) return "Expires today";
  if (days === 1) return "Expires tomorrow";
  if (days <= 7) return `Expires in ${days} days (${dateLabel})`;
  return `Expires ${dateLabel}`;
}

function ActionPair({
  busy,
  onDecline,
  onApprove,
  testIdPrefix,
}: {
  busy: boolean;
  onDecline: () => void;
  onApprove: () => void;
  testIdPrefix: string;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Pressable
        onPress={onDecline}
        disabled={busy}
        style={{
          width: 32,
          height: 32,
          borderRadius: 8,
          backgroundColor: "#F8FAFC",
          borderWidth: 1,
          borderColor: "#E2E8F0",
          alignItems: "center",
          justifyContent: "center",
          opacity: busy ? 0.5 : 1,
        }}
        testID={`${testIdPrefix}-decline`}
      >
        <X size={15} color="#64748B" />
      </Pressable>
      <Pressable
        onPress={onApprove}
        disabled={busy}
        style={{
          width: 32,
          height: 32,
          borderRadius: 8,
          backgroundColor: "#4361EE",
          alignItems: "center",
          justifyContent: "center",
          opacity: busy ? 0.5 : 1,
        }}
        testID={`${testIdPrefix}-approve`}
      >
        {busy ? (
          <ActivityIndicator size="small" color="white" />
        ) : (
          <Check size={15} color="white" />
        )}
      </Pressable>
    </View>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <Text
      style={{
        fontSize: 11,
        fontWeight: "700",
        color: "#94A3B8",
        letterSpacing: 0.6,
        textTransform: "uppercase",
        marginBottom: 2,
      }}
    >
      {children}
    </Text>
  );
}

export function HeaderNotificationsButton({
  testID = "header-notifications-button",
  tone = "brand",
  size = "large",
}: {
  testID?: string;
  tone?: "brand" | "light";
  size?: "default" | "large";
}) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [connectionRequestToCancel, setConnectionRequestToCancel] =
    useState<ConnectionEntry | null>(null);
  const large = size === "large";
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const currentUserId = session?.user?.id ?? "";
  const activeTeamId = useTeamStore((s) => s.activeTeamId);

  const { data: teams = [] } = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<Team[]>("/api/teams"),
    staleTime: 60_000,
  });

  const { data: connections } = useQuery({
    queryKey: ["connections", currentUserId],
    queryFn: () => api.get<ConnectionsResponse>("/api/connections"),
    enabled: currentUserId.length > 0,
    staleTime: 15_000,
    refetchInterval: 25_000,
  });
  const incomingConnectionRequests = connections?.incoming ?? [];
  const outgoingConnectionRequests = connections?.outgoing ?? [];

  const manageableTeams = useMemo(
    () => teams.filter((t) => t.role === "owner" || t.role === "team_leader"),
    [teams],
  );
  const manageableIds = useMemo(
    () => manageableTeams.map((t) => t.id),
    [manageableTeams],
  );
  const teamNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of teams) map.set(t.id, t.name);
    return map;
  }, [teams]);

  const joinQueries = useQueries({
    queries: manageableIds.map((teamId) => ({
      queryKey: ["team-join-requests", teamId] as const,
      queryFn: () =>
        api.get<JoinRequest[]>(`/api/teams/${teamId}/join-requests`),
      enabled: manageableIds.length > 0,
      staleTime: 15_000,
      refetchInterval: 25_000,
    })),
  });

  const goQueries = useQueries({
    queries: manageableIds.map((teamId) => ({
      queryKey: ["team-go-login-requests", teamId] as const,
      queryFn: () =>
        api.get<GoLoginRequest[]>(`/api/teams/${teamId}/go-login-requests`),
      enabled: manageableIds.length > 0,
      staleTime: 15_000,
      refetchInterval: 25_000,
    })),
  });

  const { data: pendingInvites = [] } = useQuery({
    queryKey: ["team-invites", activeTeamId],
    queryFn: () => fetchTeamInvites(activeTeamId!),
    enabled: !!activeTeamId && manageableIds.includes(activeTeamId),
    staleTime: 20_000,
    refetchInterval: 30_000,
  });

  const { data: myJoinRequests = [] } = useQuery({
    queryKey: ["join-requests-mine"],
    queryFn: () => api.get<MyJoinRequest[]>("/api/join-requests/mine"),
    staleTime: 20_000,
    refetchInterval: 30_000,
  });

  const { data: ownershipTransfers = [] } = useQuery({
    queryKey: ["ownership-transfers-mine"],
    queryFn: () => fetchIncomingOwnershipTransfers(),
    staleTime: 15_000,
    refetchInterval: 25_000,
  });

  const { data: outgoingOwnershipTransfers = [] } = useQuery({
    queryKey: ["ownership-transfers-outgoing"],
    queryFn: () => fetchOutgoingOwnershipTransfers(),
    staleTime: 15_000,
    refetchInterval: 25_000,
  });

  const { data: pendingEvents = [] } = useQuery({
    queryKey: ["calendar-events-pending", activeTeamId],
    queryFn: () =>
      api.get<PendingEvent[]>(`/api/teams/${activeTeamId}/events/pending`),
    enabled: !!activeTeamId && manageableIds.includes(activeTeamId),
    staleTime: 20_000,
    refetchInterval: 30_000,
  });

  const joinRequests = useMemo(() => {
    const rows: (JoinRequest & { teamName: string })[] = [];
    joinQueries.forEach((q, i) => {
      const teamId = manageableIds[i];
      if (!teamId || !Array.isArray(q.data)) return;
      for (const r of q.data) {
        if (r.status !== "pending") continue;
        rows.push({
          ...r,
          teamId: r.teamId || teamId,
          teamName: teamNameById.get(r.teamId || teamId) ?? "Workspace",
        });
      }
    });
    return rows.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [joinQueries, manageableIds, teamNameById]);

  const goRequests = useMemo(() => {
    const rows: (GoLoginRequest & { teamName: string })[] = [];
    goQueries.forEach((q, i) => {
      const teamId = manageableIds[i];
      if (!teamId || !Array.isArray(q.data)) return;
      for (const r of q.data) {
        if (r.status !== "pending") continue;
        rows.push({
          ...r,
          teamId: r.teamId || teamId,
          teamName: teamNameById.get(r.teamId || teamId) ?? "Workspace",
        });
      }
    });
    return rows.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [goQueries, manageableIds, teamNameById]);

  const outgoingPending = useMemo(
    () => myJoinRequests.filter((r) => r.status === "pending"),
    [myJoinRequests],
  );

  const openInvites = useMemo(
    () => pendingInvites.filter((i) => i.status === "pending"),
    [pendingInvites],
  );

  const badgeCount =
    incomingConnectionRequests.length +
    joinRequests.length +
    goRequests.length +
    openInvites.length +
    outgoingPending.length +
    pendingEvents.length +
    ownershipTransfers.length +
    outgoingOwnershipTransfers.length;

  const invalidateConnectionQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["connections"] });
    queryClient.invalidateQueries({ queryKey: ["connection-suggestions"] });
    queryClient.invalidateQueries({ queryKey: ["person"] });
  };

  const respondToConnectionRequest = useMutation({
    mutationFn: ({
      request,
      action,
    }: {
      request: ConnectionEntry;
      action: "accept" | "decline";
    }) => api.post(`/api/connections/${action}`, { userId: request.person.id }),
    onMutate: ({ request }) => setBusyId(request.id),
    onSettled: () => setBusyId(null),
    onSuccess: (_result, { request, action }) => {
      const name = request.person.name?.trim() || "Alenio member";
      toast({
        title:
          action === "accept" ? `Connected with ${name}` : `Declined ${name}`,
        preset: "done",
      });
      invalidateConnectionQueries();
    },
    onError: (error: unknown) => {
      toast({ title: connectionRequestErrorMessage(error), preset: "error" });
    },
  });

  const cancelConnectionRequest = useMutation({
    mutationFn: (request: ConnectionEntry) =>
      api.delete("/api/connections", { userId: request.person.id }),
    onMutate: (request) => setBusyId(request.id),
    onSettled: () => setBusyId(null),
    onSuccess: (_result, request) => {
      const name = request.person.name?.trim() || "Alenio member";
      setConnectionRequestToCancel(null);
      toast({ title: `Request to ${name} cancelled`, preset: "done" });
      invalidateConnectionQueries();
    },
    onError: (error: unknown) => {
      toast({ title: connectionRequestErrorMessage(error), preset: "error" });
    },
  });

  const approveJoin = useMutation({
    mutationFn: ({
      teamId,
      requestId,
    }: {
      teamId: string;
      requestId: string;
    }) =>
      api.post(`/api/teams/${teamId}/join-requests/${requestId}/approve`, {}),
    onMutate: ({ requestId }) => setBusyId(requestId),
    onSettled: () => setBusyId(null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-join-requests"] });
      queryClient.invalidateQueries({ queryKey: ["teams"] });
    },
  });

  const rejectJoin = useMutation({
    mutationFn: ({
      teamId,
      requestId,
    }: {
      teamId: string;
      requestId: string;
    }) =>
      api.post(`/api/teams/${teamId}/join-requests/${requestId}/reject`, {}),
    onMutate: ({ requestId }) => setBusyId(requestId),
    onSettled: () => setBusyId(null),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["team-join-requests"] }),
  });

  const approveGo = useMutation({
    mutationFn: ({
      teamId,
      requestId,
    }: {
      teamId: string;
      requestId: string;
    }) =>
      api.post(
        `/api/teams/${teamId}/go-login-requests/${requestId}/approve`,
        {},
      ),
    onMutate: ({ requestId }) => setBusyId(requestId),
    onSettled: () => setBusyId(null),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["team-go-login-requests"] }),
  });

  const rejectGo = useMutation({
    mutationFn: ({
      teamId,
      requestId,
    }: {
      teamId: string;
      requestId: string;
    }) =>
      api.post(
        `/api/teams/${teamId}/go-login-requests/${requestId}/reject`,
        {},
      ),
    onMutate: ({ requestId }) => setBusyId(requestId),
    onSettled: () => setBusyId(null),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["team-go-login-requests"] }),
  });

  const withdrawMine = useMutation({
    mutationFn: (requestId: string) =>
      api.delete(`/api/join-requests/${requestId}`),
    onMutate: (requestId) => setBusyId(requestId),
    onSettled: () => setBusyId(null),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["join-requests-mine"] }),
  });

  const cancelInvite = useMutation({
    mutationFn: (invite: TeamInvite) =>
      cancelTeamInvite(invite.teamId, invite.id),
    onMutate: (invite) => setBusyId(invite.id),
    onSettled: () => setBusyId(null),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["team-invites"] }),
  });

  const resendInvite = useMutation({
    mutationFn: (invite: TeamInvite) =>
      resendTeamInvite(invite.teamId, invite.id),
    onMutate: (invite) => setBusyId(invite.id),
    onSettled: () => setBusyId(null),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["team-invites"] }),
  });

  const approveEvent = useMutation({
    mutationFn: (event: PendingEvent) =>
      api.post(
        `/api/teams/${event.teamId || activeTeamId}/events/${event.id}/approve`,
        {},
      ),
    onMutate: (event) => setBusyId(event.id),
    onSettled: () => setBusyId(null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["calendar-events-pending"] });
      queryClient.invalidateQueries({ queryKey: ["calendar-events"] });
    },
  });

  const rejectEvent = useMutation({
    mutationFn: (event: PendingEvent) =>
      api.post(
        `/api/teams/${event.teamId || activeTeamId}/events/${event.id}/reject`,
        {},
      ),
    onMutate: (event) => setBusyId(event.id),
    onSettled: () => setBusyId(null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["calendar-events-pending"] });
      queryClient.invalidateQueries({ queryKey: ["calendar-events"] });
    },
  });

  const acceptOwnership = useMutation({
    mutationFn: async (row: OwnershipTransfer) => {
      if (row.awaitingPaymentMethod) {
        const res = await completeOwnershipTransferPayment(row.teamId, row.id, {
          returnToApp: true,
        });
        if (!res.completed && res.paymentSetupUrl) {
          await Linking.openURL(res.paymentSetupUrl);
        }
        return { res, row };
      }
      const res = await acceptOwnershipTransfer(row.teamId, row.id, {
        returnToApp: true,
      });
      if (res.paymentSetupUrl) {
        await Linking.openURL(res.paymentSetupUrl);
      }
      return { res, row };
    },
    onMutate: (row) => setBusyId(row.id),
    onSettled: () => setBusyId(null),
    onSuccess: ({ res, row }) => {
      queryClient.invalidateQueries({ queryKey: ["ownership-transfers-mine"] });
      queryClient.invalidateQueries({ queryKey: ["teams"] });
      if (res.completed) {
        setOpen(false);
        openOwnershipCelebration({
          teamId: row.teamId,
          transferId: row.id,
          teamName: res.transfer?.teamName ?? row.teamName,
        });
      }
    },
    onError: (err: Error) => {
      Alert.alert(
        "Ownership transfer",
        err.message || "Could not accept this transfer.",
      );
    },
  });

  const declineOwnership = useMutation({
    mutationFn: (row: OwnershipTransfer) =>
      declineOwnershipTransfer(row.teamId, row.id),
    onMutate: (row) => setBusyId(row.id),
    onSettled: () => setBusyId(null),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["ownership-transfers-mine"] }),
  });

  const cancelOutgoingOwnership = useMutation({
    mutationFn: (row: OwnershipTransfer) =>
      cancelOwnershipTransfer(row.teamId, row.id),
    onMutate: (row) => setBusyId(row.id),
    onSettled: () => setBusyId(null),
    onSuccess: (_data, row) => {
      queryClient.invalidateQueries({
        queryKey: ["ownership-transfers-outgoing"],
      });
      queryClient.invalidateQueries({
        queryKey: ["ownership-transfer-pending", row.teamId],
      });
      queryClient.invalidateQueries({ queryKey: ["ownership-transfers-mine"] });
    },
    onError: (err: Error) => {
      Alert.alert(
        "Ownership transfer",
        err.message || "Could not cancel this transfer.",
      );
    },
  });

  const empty = badgeCount === 0 && outgoingConnectionRequests.length === 0;

  const openPerson = (userId: string) => {
    setConnectionRequestToCancel(null);
    setOpen(false);
    router.push({ pathname: "/person", params: { userId } });
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={HEADER_BUTTON_HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel={
          badgeCount > 0
            ? `Approvals and requests, ${badgeCount} pending`
            : "Approvals and requests"
        }
        testID={testID}
        style={({ pressed }) => ({
          width: large ? 34 : 30,
          height: large ? 34 : 30,
          borderRadius: large ? 17 : 15,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "transparent",
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Bell
          size={large ? 21 : 17}
          color={tone === "light" ? HEADER_LIGHT_ICON_COLOR : "white"}
          strokeWidth={2.2}
        />
        {badgeCount > 0 ? (
          <View
            style={{
              position: "absolute",
              top: -1,
              right: 0,
              minWidth: badgeCount > 9 ? 14 : 11,
              height: 11,
              borderRadius: 6,
              paddingHorizontal: badgeCount > 9 ? 2 : 0,
              backgroundColor: "#EF4444",
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: tone === "light" ? "#FFFFFF" : "#5B21B6",
            }}
          >
            <Text
              style={{
                color: "white",
                fontSize: 7,
                lineHeight: 8,
                fontWeight: "800",
              }}
            >
              {badgeCount > 9 ? "9+" : String(badgeCount)}
            </Text>
          </View>
        ) : null}
      </Pressable>

      <AlenioBottomSheet
        visible={open}
        title="Notification Hub"
        subtitle="Connection requests, invites, and items that need your attention"
        onClose={() => {
          setConnectionRequestToCancel(null);
          setOpen(false);
        }}
        compact
        showCloseButton
        testID="header-notifications-sheet"
        footer={
          <>
            <Pressable
              onPress={() => {
                setOpen(false);
                router.push("/notifications");
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                paddingVertical: 10,
              }}
              testID="header-notifications-settings"
            >
              <Settings size={14} color="#64748B" />
              <Text
                style={{ fontSize: 13, fontWeight: "600", color: "#64748B" }}
              >
                Notification settings
              </Text>
            </Pressable>
          </>
        }
      >
        {empty ? (
          <AlenioSheetCard tint="slate" compact>
            <Text
              style={{
                fontSize: 14,
                fontWeight: "700",
                color: "#334155",
                textAlign: "center",
              }}
            >
              You&apos;re all caught up
            </Text>
            <Text
              style={{
                fontSize: 12,
                color: "#64748B",
                textAlign: "center",
                marginTop: 4,
                lineHeight: 17,
              }}
            >
              Connection requests, join requests, transfers, logins, invites,
              and approvals will show up here.
            </Text>
          </AlenioSheetCard>
        ) : null}

        {incomingConnectionRequests.length > 0 ? (
          <View style={{ gap: 6 }} testID="notification-connections-received">
            <SectionLabel>Connection requests · Received</SectionLabel>
            {incomingConnectionRequests.map((request) => {
              const name = request.person.name?.trim() || "Alenio member";
              const detail =
                request.person.profileTitle?.trim() ||
                (request.person.username
                  ? `@${request.person.username}`
                  : null);
              const busy = busyId === request.id;
              return (
                <AlenioSheetCard key={request.id} compact>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <Pressable
                      onPress={() => openPerson(request.person.id)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${name}'s profile`}
                      testID={`notification-connection-profile-${request.person.id}`}
                    >
                      <UserAvatar
                        user={request.person}
                        size={36}
                        radius={18}
                        backgroundColor="#EEF2FF"
                        textColor="#4361EE"
                        fontSize={13}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "700",
                            color: "#0F172A",
                          }}
                          numberOfLines={1}
                        >
                          {name}
                        </Text>
                        <Text
                          style={{ fontSize: 10.5, color: "#64748B" }}
                          numberOfLines={1}
                        >
                          {detail ? `${detail} · ` : null}Requested{" "}
                          {formatRelativeTime(request.createdAt)}
                        </Text>
                      </View>
                    </Pressable>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Pressable
                        onPress={() =>
                          respondToConnectionRequest.mutate({
                            request,
                            action: "decline",
                          })
                        }
                        disabled={busy}
                        style={{
                          height: 30,
                          paddingHorizontal: 10,
                          borderRadius: 8,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "#F8FAFC",
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                          opacity: busy ? 0.5 : 1,
                        }}
                        testID={`notification-connection-decline-${request.person.id}`}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: "700",
                            color: "#64748B",
                          }}
                        >
                          Decline
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          respondToConnectionRequest.mutate({
                            request,
                            action: "accept",
                          })
                        }
                        disabled={busy}
                        style={{
                          height: 30,
                          minWidth: 58,
                          paddingHorizontal: 10,
                          borderRadius: 8,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "#4361EE",
                          opacity: busy ? 0.6 : 1,
                        }}
                        testID={`notification-connection-accept-${request.person.id}`}
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: "700",
                              color: "#FFFFFF",
                            }}
                          >
                            Accept
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                </AlenioSheetCard>
              );
            })}
          </View>
        ) : null}

        {outgoingConnectionRequests.length > 0 ? (
          <View style={{ gap: 6 }} testID="notification-connections-sent">
            <SectionLabel>Connection requests · Sent</SectionLabel>
            {outgoingConnectionRequests.map((request) => {
              const name = request.person.name?.trim() || "Alenio member";
              const detail =
                request.person.profileTitle?.trim() ||
                (request.person.username
                  ? `@${request.person.username}`
                  : null);
              const confirming = connectionRequestToCancel?.id === request.id;
              const busy = busyId === request.id;
              return (
                <AlenioSheetCard key={request.id} tint="slate" compact>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <Pressable
                      onPress={() => openPerson(request.person.id)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${name}'s profile`}
                      testID={`notification-connection-profile-${request.person.id}`}
                    >
                      <UserAvatar
                        user={request.person}
                        size={36}
                        radius={18}
                        backgroundColor="#F1F5F9"
                        textColor="#475569"
                        fontSize={13}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "700",
                            color: "#0F172A",
                          }}
                          numberOfLines={1}
                        >
                          {name}
                        </Text>
                        <Text
                          style={{ fontSize: 10.5, color: "#64748B" }}
                          numberOfLines={1}
                        >
                          {detail ? `${detail} · ` : null}Sent{" "}
                          {formatRelativeTime(request.createdAt)}
                        </Text>
                      </View>
                    </Pressable>
                    {!confirming ? (
                      <Pressable
                        onPress={() => setConnectionRequestToCancel(request)}
                        disabled={busy}
                        style={{
                          height: 30,
                          paddingHorizontal: 10,
                          borderRadius: 8,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "#F8FAFC",
                          borderWidth: 1,
                          borderColor: "#E2E8F0",
                        }}
                        testID={`notification-connection-cancel-${request.person.id}`}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: "700",
                            color: "#64748B",
                          }}
                        >
                          Cancel
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {confirming ? (
                    <View
                      style={{
                        marginTop: 9,
                        paddingTop: 9,
                        borderTopWidth: 1,
                        borderTopColor: "#E2E8F0",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                      testID={`notification-connection-cancel-confirmation-${request.person.id}`}
                    >
                      <Text style={{ flex: 1, fontSize: 11, color: "#64748B" }}>
                        Cancel this request?
                      </Text>
                      <Pressable
                        onPress={() => setConnectionRequestToCancel(null)}
                        disabled={busy}
                        style={{ paddingHorizontal: 8, paddingVertical: 6 }}
                        testID={`notification-connection-cancel-keep-${request.person.id}`}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: "700",
                            color: "#64748B",
                          }}
                        >
                          Keep
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => cancelConnectionRequest.mutate(request)}
                        disabled={busy}
                        style={{
                          minWidth: 92,
                          height: 30,
                          paddingHorizontal: 10,
                          borderRadius: 8,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "#FEF2F2",
                        }}
                        testID={`notification-connection-cancel-confirm-${request.person.id}`}
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color="#DC2626" />
                        ) : (
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: "700",
                              color: "#DC2626",
                            }}
                          >
                            Cancel request
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  ) : null}
                </AlenioSheetCard>
              );
            })}
          </View>
        ) : null}

        {ownershipTransfers.length > 0 ? (
          <View style={{ gap: 6 }}>
            <SectionLabel>Ownership transfers</SectionLabel>
            {ownershipTransfers.map((row) => {
              const fromName =
                row.fromUser.name ?? row.fromUser.email ?? "Owner";
              return (
                <AlenioSheetCard key={row.id} compact>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        backgroundColor: "#EEF2FF",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Crown size={15} color="#4361EE" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#0F172A",
                        }}
                        numberOfLines={1}
                      >
                        Become owner of {row.teamName}
                      </Text>
                      <Text
                        style={{ fontSize: 11, color: "#64748B" }}
                        numberOfLines={2}
                      >
                        {fromName} wants to transfer ownership
                        {row.awaitingPaymentMethod
                          ? " · previous owner’s card still on file — add yours"
                          : ""}
                        {" · "}
                        {formatOwnershipExpiry(row.expiresAt)}
                      </Text>
                    </View>
                    <ActionPair
                      busy={busyId === row.id}
                      testIdPrefix={`notif-ownership-${row.id}`}
                      onApprove={() => acceptOwnership.mutate(row)}
                      onDecline={() => declineOwnership.mutate(row)}
                    />
                  </View>
                  {row.awaitingPaymentMethod ? (
                    <Text
                      style={{
                        fontSize: 10,
                        color: "#6366F1",
                        fontWeight: "600",
                        marginTop: 8,
                      }}
                    >
                      Tap ✓ to add a different card (previous owner’s card won’t
                      work)
                    </Text>
                  ) : null}
                </AlenioSheetCard>
              );
            })}
          </View>
        ) : null}

        {outgoingOwnershipTransfers.length > 0 ? (
          <View style={{ gap: 6 }}>
            <SectionLabel>Transfers you started</SectionLabel>
            {outgoingOwnershipTransfers.map((row) => {
              const toName = row.toUser.name ?? row.toUser.email ?? "Member";
              return (
                <AlenioSheetCard key={`out-${row.id}`} compact>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        backgroundColor: "#F5F3FF",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Crown size={15} color="#7C3AED" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: "#0F172A",
                        }}
                        numberOfLines={1}
                      >
                        Waiting on {toName}
                      </Text>
                      <Text
                        style={{ fontSize: 11, color: "#64748B" }}
                        numberOfLines={2}
                      >
                        Ownership of {row.teamName}
                        {row.awaitingPaymentMethod
                          ? " · awaiting their card"
                          : ""}
                        {" · "}
                        {formatOwnershipExpiry(row.expiresAt)}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        Alert.alert(
                          "Cancel transfer?",
                          `${toName} will no longer be able to accept ownership of ${row.teamName}.`,
                          [
                            { text: "Keep waiting", style: "cancel" },
                            {
                              text: "Cancel transfer",
                              style: "destructive",
                              onPress: () =>
                                cancelOutgoingOwnership.mutate(row),
                            },
                          ],
                        );
                      }}
                      disabled={busyId === row.id}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 8,
                        backgroundColor: "#F8FAFC",
                        borderWidth: 1,
                        borderColor: "#E2E8F0",
                        opacity: busyId === row.id ? 0.5 : 1,
                        minWidth: 72,
                        alignItems: "center",
                      }}
                      testID={`notif-ownership-outgoing-cancel-${row.id}`}
                    >
                      {busyId === row.id ? (
                        <ActivityIndicator size="small" color="#64748B" />
                      ) : (
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: "700",
                            color: "#64748B",
                          }}
                        >
                          Cancel
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </AlenioSheetCard>
              );
            })}
          </View>
        ) : null}

        {joinRequests.length > 0 ? (
          <View style={{ gap: 6 }}>
            <SectionLabel>Pending members</SectionLabel>
            {joinRequests.map((req) => {
              const name = req.user?.name?.trim() || "Someone";
              const profileId = req.user?.id;
              return (
                <AlenioSheetCard key={req.id} compact>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <Pressable
                      onPress={() => {
                        if (profileId) openPerson(profileId);
                      }}
                      disabled={!profileId}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${name}'s profile`}
                      testID={`notif-join-profile-${profileId ?? req.id}`}
                    >
                      <UserAvatar
                        user={
                          req.user ?? {
                            name: "Someone",
                            email: null,
                            image: null,
                          }
                        }
                        size={32}
                        radius={16}
                        backgroundColor="#EEF2FF"
                        textColor="#4361EE"
                        fontSize={12}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "700",
                            color: "#0F172A",
                          }}
                          numberOfLines={1}
                        >
                          {name}
                        </Text>
                        <Text
                          style={{ fontSize: 11, color: "#64748B" }}
                          numberOfLines={1}
                        >
                          Join {req.teamName} · {formatDate(req.createdAt)}
                        </Text>
                      </View>
                    </Pressable>
                    <ActionPair
                      busy={busyId === req.id}
                      testIdPrefix={`notif-join-${req.id}`}
                      onApprove={() =>
                        approveJoin.mutate({
                          teamId: req.teamId,
                          requestId: req.id,
                        })
                      }
                      onDecline={() =>
                        rejectJoin.mutate({
                          teamId: req.teamId,
                          requestId: req.id,
                        })
                      }
                    />
                  </View>
                </AlenioSheetCard>
              );
            })}
          </View>
        ) : null}

        {goRequests.length > 0 ? (
          <View style={{ gap: 6 }}>
            <SectionLabel>Alenio Go logins</SectionLabel>
            {goRequests.map((req) => (
              <AlenioSheetCard key={req.id} compact>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      backgroundColor: "#EEF2FF",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Smartphone size={15} color="#4361EE" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: "700",
                        color: "#0F172A",
                      }}
                      numberOfLines={1}
                    >
                      {req.deviceLabel || "Tablet device"}
                    </Text>
                    <Text
                      style={{ fontSize: 11, color: "#64748B" }}
                      numberOfLines={1}
                    >
                      {req.teamName} · {formatDate(req.createdAt)}
                    </Text>
                  </View>
                  <ActionPair
                    busy={busyId === req.id}
                    testIdPrefix={`notif-go-${req.id}`}
                    onApprove={() =>
                      approveGo.mutate({
                        teamId: req.teamId,
                        requestId: req.id,
                      })
                    }
                    onDecline={() =>
                      rejectGo.mutate({ teamId: req.teamId, requestId: req.id })
                    }
                  />
                </View>
              </AlenioSheetCard>
            ))}
          </View>
        ) : null}

        {pendingEvents.length > 0 ? (
          <View style={{ gap: 6 }}>
            <SectionLabel>Calendar approvals</SectionLabel>
            {pendingEvents.map((event) => (
              <AlenioSheetCard key={event.id} compact>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: "700",
                        color: "#0F172A",
                      }}
                      numberOfLines={1}
                    >
                      {event.title}
                    </Text>
                    <Text
                      style={{ fontSize: 11, color: "#64748B" }}
                      numberOfLines={1}
                    >
                      {formatDate(event.startDate)}
                    </Text>
                  </View>
                  <ActionPair
                    busy={busyId === event.id}
                    testIdPrefix={`notif-event-${event.id}`}
                    onApprove={() => approveEvent.mutate(event)}
                    onDecline={() => rejectEvent.mutate(event)}
                  />
                </View>
              </AlenioSheetCard>
            ))}
          </View>
        ) : null}

        {openInvites.length > 0 ? (
          <View style={{ gap: 6 }}>
            <SectionLabel>Pending invites</SectionLabel>
            {openInvites.map((invite) => (
              <AlenioSheetCard key={invite.id} compact>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      backgroundColor: "#F8FAFC",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Mail size={15} color="#64748B" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: "700",
                        color: "#0F172A",
                      }}
                      numberOfLines={1}
                    >
                      {invite.email}
                    </Text>
                    <Text
                      style={{ fontSize: 11, color: "#64748B" }}
                      numberOfLines={1}
                    >
                      Invited {formatDate(invite.createdAt)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => resendInvite.mutate(invite)}
                    disabled={busyId === invite.id}
                    style={{ paddingHorizontal: 8, paddingVertical: 6 }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "600",
                        color: "#4361EE",
                      }}
                    >
                      Resend
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => cancelInvite.mutate(invite)}
                    disabled={busyId === invite.id}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: "#F8FAFC",
                      borderWidth: 1,
                      borderColor: "#E2E8F0",
                    }}
                  >
                    {busyId === invite.id ? (
                      <ActivityIndicator size="small" color="#64748B" />
                    ) : (
                      <X size={15} color="#64748B" />
                    )}
                  </Pressable>
                </View>
              </AlenioSheetCard>
            ))}
          </View>
        ) : null}

        {outgoingPending.length > 0 ? (
          <View style={{ gap: 6 }}>
            <SectionLabel>Your join requests</SectionLabel>
            {outgoingPending.map((req) => (
              <AlenioSheetCard key={req.id} tint="slate" compact>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: "700",
                        color: "#0F172A",
                      }}
                      numberOfLines={1}
                    >
                      {req.team.name}
                    </Text>
                    <Text style={{ fontSize: 11, color: "#64748B" }}>
                      Waiting for approval
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => withdrawMine.mutate(req.id)}
                    disabled={busyId === req.id}
                    style={{ paddingHorizontal: 8, paddingVertical: 6 }}
                  >
                    {busyId === req.id ? (
                      <ActivityIndicator size="small" color="#64748B" />
                    ) : (
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "600",
                          color: "#EF4444",
                        }}
                      >
                        Withdraw
                      </Text>
                    )}
                  </Pressable>
                </View>
              </AlenioSheetCard>
            ))}
          </View>
        ) : null}
      </AlenioBottomSheet>
    </>
  );
}
