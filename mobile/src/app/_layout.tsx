import { Toaster } from "burnt/web";
import { Stack, router, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { AppState, View, useWindowDimensions } from "react-native";
import { fitsFormSheet } from "@/lib/adaptive-layout";
import { useScreenOrientation } from "@/lib/use-screen-orientation";
import { useColorScheme } from "@/lib/useColorScheme";
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
  useQuery,
} from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeKeyboardProvider } from "@/lib/safe-keyboard-controller";
import {
  useSession,
  AUTH_READY_QUERY_KEY,
  bootstrapMobileAuth,
  useMobileAuthReady,
} from "@/lib/auth/use-session";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Notifications from "expo-notifications";
import * as Haptics from "expo-haptics";
import { registerForPushNotificationsAsync } from "@/lib/notifications";
import { isCheckInCallPush } from "@/lib/check-in-call-notification";
import { IncomingVideoCallBanner } from "@/components/video/IncomingVideoCallBanner";
import { useIncomingVideoCallStore } from "@/lib/state/incoming-video-call-store";
import {
  realtimeClient,
  userRealtimeChannel,
} from "@/lib/realtime-client";
import { invalidateTaskCaches } from "@/lib/invalidate-task-caches";
import {
  ensureSessionFreshOnForeground,
  agentDebugLog,
} from "@/lib/auth/auth-client";
import {
  isAuthEntryPath,
  navigateToMobileHomeWithRetry,
} from "@/lib/auth/auth-entry";
import { AppPageBackground } from "@/components/AppPageBackground";
import { LaunchScreen } from "@/components/LaunchScreen";
import { toast } from "burnt";
import { subscribeToWorkspaceReadOnly } from "@/lib/workspace-access";
import { api } from "@/lib/api/api";
import { fetchHomeInsights } from "@/lib/home-insight-api";
import type { LaunchPhase } from "@/lib/launch-status";
import {
  calendarDayFromInstant,
  getBrowserTimeZone,
} from "@/lib/timezone";
import { useSenecaSheetStore } from "@/lib/state/seneca-sheet-store";
import { createForegroundIntervalController } from "@/lib/foreground-interval";
import type {
  ConnectionsResponse,
  HomeTodayResponse,
  Team,
} from "@/lib/types";

export const unstable_settings = {
  /** Run `index` first so session + `/api/me` gate to Chat or Sign-in stays consistent. */
  initialRouteName: "index",
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

// Fix React Query's AppState focus listener for React Native
focusManager.setEventListener((handleFocus) => {
  const subscription = AppState.addEventListener("change", (state) => {
    handleFocus(state === "active");
  });
  return () => subscription.remove();
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep data warm briefly so tab/page switches feel instant.
      staleTime: 30 * 1000,
      gcTime: 30 * 60 * 1000,
      // Avoid automatic refetch every time a screen remounts.
      refetchOnMount: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
  },
});

/** Survive Fast Refresh so the launch splash does not replay on every HMR. */
let launchSplashDismissed = false;
let coldAuthBootstrapped = false;
let pushRegistrationStarted = false;

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  /**
   * Phones stay upright. A Duo follows its status bar so the window fills
   * the display, including the status column. See `use-screen-orientation`.
   */
  const screenOrientation = useScreenOrientation();
  const { isLoading: sessionLoading } = useSession();

  const notificationListener = useRef<Notifications.EventSubscription | null>(
    null,
  );
  const openedCheckInNotification = useRef<string | null>(null);
  const [showSplash, setShowSplash] = useState(!launchSplashDismissed);
  const [animDone, setAnimDone] = useState(launchSplashDismissed);
  const [sessionSettled, setSessionSettled] = useState(launchSplashDismissed);
  const didHomeNavRef = useRef(false);
  const pathname = usePathname();
  const onLaunchDone = useCallback(() => {
    launchSplashDismissed = true;
    setShowSplash(false);
  }, []);

  const { data: authReady } = useMobileAuthReady();

  const me = authReady?.me;
  const currentUserId = me?.id ?? "";
  const hasBackendSession = !!authReady?.me?.id;
  const isAdmin = me?.isAdmin === true;
  const {
    data: bootTeams,
    isError: bootTeamsError,
    isPending: bootTeamsPending,
  } = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<Team[]>("/api/teams"),
    enabled: hasBackendSession,
    staleTime: 120_000,
  });
  const authDecisionReady = authReady !== undefined;
  const workspaceMembershipReady =
    authDecisionReady &&
    (!hasBackendSession || bootTeams !== undefined || bootTeamsError);
  const hasTeams = (bootTeams?.length ?? 0) > 0;
  const deviceTimeZone = getBrowserTimeZone();
  const todayKey = calendarDayFromInstant(new Date(), deviceTimeZone);
  const {
    isPending: connectionsPending,
    isError: connectionsError,
    isFetched: connectionsFetched,
  } = useQuery({
    queryKey: ["connections", currentUserId],
    queryFn: () => api.get<ConnectionsResponse>("/api/connections"),
    enabled: hasBackendSession && !!currentUserId,
    staleTime: 15_000,
  });
  const {
    isPending: todayPending,
    isError: todayError,
    isFetched: todayFetched,
  } = useQuery({
    queryKey: ["home-today", currentUserId, todayKey, deviceTimeZone],
    queryFn: () =>
      api.get<HomeTodayResponse>(
        `/api/activity/today?timeZone=${encodeURIComponent(deviceTimeZone)}`,
      ),
    enabled: hasBackendSession && !!currentUserId && hasTeams,
    staleTime: 30_000,
  });
  const {
    isPending: insightsPending,
    isError: insightsError,
    isFetched: insightsFetched,
  } = useQuery({
    queryKey: ["home-insights"],
    queryFn: fetchHomeInsights,
    enabled: hasBackendSession && !!currentUserId,
    staleTime: 5 * 60_000,
  });
  /** Home’s first paint: network + day (+ insight) — not only session/teams. */
  const homeContentReady =
    !hasBackendSession ||
    (workspaceMembershipReady &&
      (connectionsFetched || connectionsError) &&
      (!hasTeams || todayFetched || todayError) &&
      (insightsFetched || insightsError));
  const launchPhase: LaunchPhase = useMemo(() => {
    if (!authDecisionReady || sessionLoading) return "session";
    if (!hasBackendSession) return "finish";
    if (!workspaceMembershipReady || bootTeamsPending) return "workspace";
    if (connectionsPending && !connectionsFetched && !connectionsError) {
      return "network";
    }
    if (
      hasTeams &&
      todayPending &&
      !todayFetched &&
      !todayError
    ) {
      return "today";
    }
    if (insightsPending && !insightsFetched && !insightsError) {
      return "today";
    }
    if (!homeContentReady) return "today";
    return "finish";
  }, [
    authDecisionReady,
    sessionLoading,
    hasBackendSession,
    workspaceMembershipReady,
    bootTeamsPending,
    connectionsPending,
    connectionsFetched,
    connectionsError,
    hasTeams,
    todayPending,
    todayFetched,
    todayError,
    insightsPending,
    insightsFetched,
    insightsError,
    homeContentReady,
  ]);

  // Cold start: populate auth-ready once (sign-in/logout write directly via setQueryData).
  useEffect(() => {
    if (coldAuthBootstrapped) return;
    if (queryClient.getQueryState(AUTH_READY_QUERY_KEY)?.dataUpdatedAt) {
      coldAuthBootstrapped = true;
      return;
    }
    let active = true;
    void bootstrapMobileAuth()
      .then((data) => {
        if (!active) return;
        coldAuthBootstrapped = true;
        queryClient.setQueryData(AUTH_READY_QUERY_KEY, data, {
          updatedAt: Date.now(),
        });
        agentDebugLog("cold start bootstrap", {
          runId: "auth-simplify-v4",
          hypothesisId: "H15",
          hasUser: !!data?.me?.id,
        });
      })
      .catch(() => {
        if (!active) return;
        coldAuthBootstrapped = true;
        queryClient.setQueryData(AUTH_READY_QUERY_KEY, null, {
          updatedAt: Date.now(),
        });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    SplashScreen.hideAsync();
    // Mark display time done after logo has faded in + shown (500ms + 1800ms)
    const timer = setTimeout(() => setAnimDone(true), 2300);
    return () => clearTimeout(timer);
  }, []);

  // Wait for session to load, then give the navigation stack a moment to render
  // before allowing the splash to fade. This prevents a white screen on Android
  // where the Stack.Protected redirect hasn't rendered yet.
  useEffect(() => {
    if (!sessionLoading && !sessionSettled) {
      const t = setTimeout(() => setSessionSettled(true), 300);
      return () => clearTimeout(t);
    }
  }, [sessionLoading, sessionSettled]);

  // Rotate JWT when returning from background if expiry is soon (consumer-app style persistence).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void ensureSessionFreshOnForeground();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!authReady?.me?.id) return;

    const heartbeat = createForegroundIntervalController({
      intervalMs: 60_000,
      task: () =>
        api.post<{ ok: true }>(
          "/api/presence/heartbeat",
          {},
          { skipSignOut: true },
        ),
    });
    heartbeat.setEnabled(AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", (state) => {
      heartbeat.setEnabled(state === "active");
    });

    return () => {
      subscription.remove();
      heartbeat.stop();
    };
  }, [authReady?.me?.id]);

  // Enter the app once from bootstrap routes (cold start / sign-in). Do not hijack other screens.
  useEffect(() => {
    const userId = authReady?.me?.id ?? null;
    if (!hasBackendSession || !userId) {
      didHomeNavRef.current = false;
      return;
    }
    if (didHomeNavRef.current) return;
    if (!isAuthEntryPath(pathname)) return;

    didHomeNavRef.current = true;
    agentDebugLog("layout navigating on session ready", {
      runId: "auth-simplify-v4",
      hypothesisId: "H4",
      isAdmin,
      userIdPrefix: userId.slice(0, 8),
      pathname,
    });
    return navigateToMobileHomeWithRetry(isAdmin, queryClient);
  }, [hasBackendSession, isAdmin, authReady?.me?.id, pathname]);

  // Server-backed call invites: realtime ring + clear, with resume fetch.
  useEffect(() => {
    if (!hasBackendSession || !currentUserId) return;
    const channel = userRealtimeChannel(currentUserId);
    realtimeClient.subscribe([channel]);

    const applyIncoming = (invite: {
      id?: string;
      roomId: string;
      roomName: string;
      callerName: string;
      conversationId?: string | null;
      status?: "ringing" | "active";
      createdAt?: number;
      expiresAt?: number;
    }) => {
      useIncomingVideoCallStore.getState().showInvite({
        inviteId: invite.id,
        sessionId: invite.id,
        roomId: invite.roomId,
        roomName: invite.roomName,
        callerName: invite.callerName,
        conversationId: invite.conversationId ?? undefined,
        status: invite.status,
        receivedAt: invite.createdAt,
        expiresAt: invite.expiresAt,
      });
    };

    const offCall = realtimeClient.onCallEvent((event) => {
      if (event.type === "call.invite") {
        applyIncoming(event.invite);
        return;
      }
      if (event.type === "call.updated") {
        if (event.status === "ended" || event.status === "pending_end") {
          useIncomingVideoCallStore.getState().clearInvite(event.roomId);
          queryClient.invalidateQueries({ queryKey: ["dms"] });
          if (event.conversationId) {
            queryClient.invalidateQueries({
              queryKey: ["dm-messages", event.conversationId],
            });
            queryClient.invalidateQueries({
              queryKey: ["chat-call-active", event.conversationId],
            });
          }
          return;
        }
        if (event.participantCount <= 0) {
          useIncomingVideoCallStore.getState().clearInvite(event.roomId);
          if (event.conversationId) {
            queryClient.invalidateQueries({
              queryKey: ["chat-call-active", event.conversationId],
            });
          }
          return;
        }
        // Keep a nav Join chip for live calls (even if the ring invite was missed).
        useIncomingVideoCallStore.getState().trackActiveCall({
          inviteId: event.sessionId,
          sessionId: event.sessionId,
          roomId: event.roomId,
          roomName: event.roomName || "Video call",
          callerName: event.callerName || "Someone",
          conversationId: event.conversationId,
          participantCount: event.participantCount,
          startedAt: event.startedAt,
          status: "active",
        });
        if (event.conversationId) {
          queryClient.invalidateQueries({
            queryKey: ["chat-call-active", event.conversationId],
          });
        }
        return;
      }
      // Someone answered — keep a join chip, drop the banner. True hang-up clears.
      if (event.reason === "joined") {
        useIncomingVideoCallStore.getState().markActive(event.roomId);
        return;
      }
      // left / cancelled / ended / expired — drop ringing UI (no second invite).
      useIncomingVideoCallStore.getState().clearInvite(event.roomId);
    });

    void api
      .get<{
        id: string;
        roomId: string;
        roomName: string;
        callerName: string;
        conversationId: string | null;
        status: "ringing" | "active";
        createdAt: number;
        expiresAt: number;
      } | null>("/api/video/calls/incoming")
      .then((invite) => {
        if (!invite?.roomId) return;
        // Active resume → nav chip. Ringing resume → full banner.
        if (invite.status === "active") {
          useIncomingVideoCallStore.getState().trackActiveCall({
            inviteId: invite.id,
            sessionId: invite.id,
            roomId: invite.roomId,
            roomName: invite.roomName,
            callerName: invite.callerName,
            conversationId: invite.conversationId ?? undefined,
            status: "active",
            receivedAt: invite.createdAt,
            expiresAt: invite.expiresAt,
          });
          return;
        }
        applyIncoming(invite);
      })
      .catch(() => {});

    return () => {
      offCall();
      realtimeClient.unsubscribe([channel]);
    };
  }, [hasBackendSession, currentUserId, queryClient]);

  const openCheckInNotification = useCallback((response: Notifications.NotificationResponse) => {
    const { request } = response.notification;
    const data = request.content.data;
    if (!isCheckInCallPush(data)) return false;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return true;
    if (openedCheckInNotification.current === request.identifier) return true;
    openedCheckInNotification.current = request.identifier;
    if (Notifications.getLastNotificationResponse()?.notification.request.identifier === request.identifier) {
      Notifications.clearLastNotificationResponse();
    }
    useIncomingVideoCallStore.getState().clearInvite(data.roomId);
    router.push({
      pathname: "/video-call",
      params: {
        roomId: data.roomId,
        roomName: typeof data.roomName === "string" ? data.roomName : "Check-in",
      },
    });
    return true;
  }, []);

  useEffect(() => {
    // Let the auth entry route finish before opening a room from a cold start.
    if (!hasBackendSession || isAuthEntryPath(pathname)) return;
    const response = Notifications.getLastNotificationResponse();
    if (response) openCheckInNotification(response);
  }, [hasBackendSession, openCheckInNotification, pathname]);

  useEffect(() => {
    if (!hasBackendSession) return;
    // Delay push registration so auth cookies are fully set before the API call
    const pushTimer = setTimeout(() => {
      if (pushRegistrationStarted) return;
      pushRegistrationStarted = true;
      void registerForPushNotificationsAsync();
    }, 1500);
    const appStateSubscription = AppState.addEventListener(
      "change",
      (nextState) => {
        if (nextState === "active") {
          if (!pushRegistrationStarted) {
            pushRegistrationStarted = true;
            void registerForPushNotificationsAsync();
          }
          invalidateTaskCaches(queryClient);
        }
      },
    );
    notificationListener.current =
      Notifications.addNotificationReceivedListener((notification) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const data = notification.request.content.data as Record<
          string,
          string
        >;
        if (data?.type === "video_call" && data?.roomId) {
          const checkIn = isCheckInCallPush(data);
          const title =
            notification.request.content.title?.trim() ||
            data.roomName ||
            "Someone";
          useIncomingVideoCallStore.getState().showInvite({
            inviteId: data.inviteId || data.sessionId,
            sessionId: data.sessionId || data.inviteId,
            roomId: data.roomId,
            roomName: data.roomName || title,
            callerName: title,
            conversationId: data.conversationId,
            callKind: checkIn ? "check_in" : undefined,
          });
        }
        // Refresh the relevant data so the app updates automatically in the foreground
        if (data?.conversationId) {
          queryClient.invalidateQueries({ queryKey: ["dms"] });
          queryClient.invalidateQueries({ queryKey: ["dm-unread-counts"] });
          queryClient.invalidateQueries({
            queryKey: ["dm-messages", data.conversationId],
          });
        } else if (data?.taskId) {
          invalidateTaskCaches(queryClient, data.teamId);
        } else if (
          data?.type === "video_call" ||
          data?.type === "meeting_reminder"
        ) {
          queryClient.invalidateQueries({ queryKey: ["video"] });
          queryClient.invalidateQueries({ queryKey: ["calendar"] });
        } else if (
          data?.type === "calendar_event_pending" ||
          data?.type === "calendar_event_approved" ||
          data?.type === "calendar_event_rejected"
        ) {
          queryClient.invalidateQueries({ queryKey: ["calendar-events"] });
          queryClient.invalidateQueries({
            queryKey: ["calendar-events-pending"],
          });
          queryClient.invalidateQueries({ queryKey: ["activity"] });
        } else if (
          data?.type === "join_request" ||
          data?.type === "join_approved" ||
          data?.type === "join_rejected"
        ) {
          queryClient.invalidateQueries({ queryKey: ["teams"] });
          queryClient.invalidateQueries({ queryKey: ["join-requests-mine"] });
          queryClient.invalidateQueries({ queryKey: ["join-requests"] });
          queryClient.invalidateQueries({ queryKey: ["team-join-requests"] });
        } else if (data?.type === "admin_alert") {
          queryClient.invalidateQueries({ queryKey: ["admin"] });
        } else if (data?.type === "go_login_request") {
          queryClient.invalidateQueries({
            queryKey: ["team-go-login-requests"],
          });
          queryClient.invalidateQueries({ queryKey: ["team-join-requests"] });
        } else if (data?.teamId) {
          // team message, poll, etc.
          queryClient.invalidateQueries({ queryKey: ["messages"] });
          queryClient.invalidateQueries({ queryKey: ["team-unread-counts"] });
          queryClient.invalidateQueries({ queryKey: ["dm-unread-counts"] });
          queryClient.invalidateQueries({ queryKey: ["unread-counts"] });
        }
      });

    const responseListener =
      Notifications.addNotificationResponseReceivedListener((response) => {
        if (openCheckInNotification(response)) return;
        const data = response.notification.request.content.data as Record<
          string,
          string
        >;
        if (data?.type === "campaign") {
          if (data.campaignId) {
            api
              .post(`/api/push-campaigns/${encodeURIComponent(data.campaignId)}/open`, {})
              .catch(() => {});
          }
          if (data.linkKind === "discover" && data.linkValue) {
            router.push({ pathname: "/discover/[slug]", params: { slug: data.linkValue } });
          } else {
            router.push("/(app)/home");
            if (data.linkKind === "seneca") useSenecaSheetStore.getState().openSheet();
          }
        } else if (data?.type === "admin_alert") {
          router.push("/(app)/home");
        } else if (data?.taskId && data?.teamId) {
          router.push({
            pathname: "/task-detail",
            params: { taskId: data.taskId, teamId: data.teamId },
          });
        } else if (data?.type === "video_call" && data?.roomId) {
          const sessionId = data.sessionId || data.inviteId;
          void (async () => {
            try {
              if (sessionId) {
                const session = await api.get<{
                  live?: boolean;
                  status?: string;
                  roomId?: string;
                  roomName?: string;
                } | null>(`/api/video/calls/${encodeURIComponent(sessionId)}`);
                if (!session || session.live === false || session.status === "ended") {
                  toast({
                    title: "Call ended",
                    preset: "error",
                    duration: 2,
                  });
                  useIncomingVideoCallStore.getState().clearInvite(data.roomId);
                  return;
                }
              } else {
                const active = data.conversationId
                  ? await api.get<{ roomId?: string; status?: string } | null>(
                      `/api/video/calls/active?conversationId=${encodeURIComponent(data.conversationId)}`,
                    )
                  : null;
                if (!active?.roomId) {
                  toast({
                    title: "Call ended",
                    preset: "error",
                    duration: 2,
                  });
                  useIncomingVideoCallStore.getState().clearInvite(data.roomId);
                  return;
                }
              }
            } catch {
              // Fall through and try to join — room create will fail closed if gone.
            }
            useIncomingVideoCallStore.getState().clearInvite(data.roomId);
            router.push({
              pathname: "/video-call",
              params: {
                roomId: data.roomId,
                roomName: data.roomName || "Video Call",
              },
            });
          })();
        } else if (data?.conversationId) {
          // DM notification — drop stale thread cache, then open.
          void queryClient.invalidateQueries({ queryKey: ["dms"] });
          void queryClient.invalidateQueries({
            queryKey: ["dm-unread-counts"],
          });
          void queryClient.invalidateQueries({
            queryKey: ["dm-messages", data.conversationId],
          });
          router.push({
            pathname: "/dm-chat",
            params: { conversationId: data.conversationId },
          });
        } else if (data?.teamId && data?.teamName !== undefined) {
          // Legacy team/space message — soft-redirect to Chat inbox (Main Chat / Spaces hidden in V1)
          router.push("/(app)/chat");
        } else if (data?.teamId) {
          // Join request or team update — go to team tab
          router.push("/(app)/team");
        }
      });

    return () => {
      clearTimeout(pushTimer);
      appStateSubscription.remove();
      notificationListener.current?.remove();
      responseListener.remove();
    };
  }, [hasBackendSession, openCheckInNotification]);

  useEffect(
    () =>
      subscribeToWorkspaceReadOnly((_teamId) => {
        // Toast only — don't yank the user into Plan & billing. Identity
        // edits (name/photo) stay available on locked plans; other writes
        // surface this message so they can open Plan & billing themselves.
        toast({
          title: "Workspace is read-only",
          message: "Open Plan & billing to upgrade and make changes.",
          preset: "error",
        });
      }),
    [],
  );

  /**
   * A task opens over the screen it came from. On a phone that is a bottom
   * sheet; on a tablet it is a centred dialog. Either way Home stays put.
   */
  const taskDetailAsSheet = fitsFormSheet(windowWidth, windowHeight);

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <AppPageBackground />
      <Stack
        /**
         * Keep Home mounted under an article so closing it does not flash a
         * blank frame before Seneca opens.
         */
        detachInactiveScreens={false}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: "transparent" },
          orientation: screenOrientation,
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Protected guard={hasBackendSession}>
          <Stack.Screen name="(app)" />
          <Stack.Screen name="(admin)" />
          <Stack.Screen
            name="no-workspace-welcome"
            options={{
              headerShown: false,
              animation: "fade",
            }}
          />
          <Stack.Screen
            name="onboarding"
            options={{
              presentation: "transparentModal",
              animation: "slide_from_bottom",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="create-task"
            options={{
              presentation: "transparentModal",
              /** A centred dialog has no edge to slide up from. */
              animation: taskDetailAsSheet ? "fade" : "slide_from_bottom",
              headerShown: false,
            }}
          />
          <Stack.Screen name="create-event" />
          <Stack.Screen
            name="plan-one-on-one"
            options={{
              presentation: "transparentModal",
              animation: taskDetailAsSheet ? "fade" : "slide_from_bottom",
              headerShown: false,
              contentStyle: { backgroundColor: "transparent" },
            }}
          />
          <Stack.Screen
            name="manage-tools"
            options={{
              presentation: "transparentModal",
              animation: taskDetailAsSheet ? "fade" : "slide_from_bottom",
              headerShown: false,
              contentStyle: { backgroundColor: "transparent" },
            }}
          />
          <Stack.Screen
            name="workspace-forms"
            options={{
              presentation: "card",
              headerShown: false,
              // Parent stack defaults to transparent; Forms must fully cover the
              // previous screen or library chrome (search/filter) bleeds through.
              contentStyle: { backgroundColor: "#FFFFFF" },
            }}
          />
          <Stack.Screen
            name="task-detail"
            options={{
              presentation: "card",
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen name="member-profile" />
          <Stack.Screen
            name="team-momentum"
            options={{
              // Full-bleed Alenio sheet (not iOS formSheet — that floats with side/bottom gaps).
              presentation: "transparentModal",
              animation: "slide_from_bottom",
              headerShown: false,
              contentStyle: { backgroundColor: "transparent" },
            }}
          />
          <Stack.Screen
            name="guided-walks"
            options={{
              presentation: "card",
              animation: "slide_from_right",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="guided-walk-run"
            options={{
              presentation: "card",
              animation: "slide_from_right",
              headerShown: false,
            }}
          />
          <Stack.Screen name="workspace" />
          <Stack.Screen
            name="workspace-settings"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="workspace-advanced"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="workspace-permissions"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="workspace-standards"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="workspace-timezone"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="workspace-week-start"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="check-in-templates"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="check-in-template-editor"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="team-priority"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="team-focus"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen name="team-chat" />
          <Stack.Screen name="dm-chat" />
          <Stack.Screen
            name="update-detail"
            options={{ animation: "slide_from_right" }}
          />
          <Stack.Screen
            name="discover/index"
            options={{ headerShown: false, animation: "slide_from_right" }}
          />
          <Stack.Screen
            name="discover/[slug]"
            options={{ headerShown: false, animation: "slide_from_right" }}
          />
          <Stack.Screen
            name="network-update-detail"
            options={{ animation: "slide_from_right" }}
          />
          <Stack.Screen
            name="alenio-post-detail"
            options={{ headerShown: false, animation: "slide_from_right" }}
          />
          <Stack.Screen
            name="create-post"
            options={{ animation: "slide_from_bottom" }}
          />
          <Stack.Screen
            name="video-call"
            options={{
              headerShown: false,
              presentation: "fullScreenModal",
            }}
          />
          <Stack.Screen
            name="create-group"
            options={{
              presentation: "fullScreenModal",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="new-dm"
            options={{
              presentation: "formSheet",
              sheetAllowedDetents: [0.9],
              sheetGrabberVisible: true,
              headerShown: false,
            }}
          />
          <Stack.Screen name="account-hub" />
          <Stack.Screen
            name="choose-plan"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen name="workspace-welcome" />
          <Stack.Screen name="billing" />
          <Stack.Screen name="subscription" />
          <Stack.Screen
            name="switch-workspace"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
              contentStyle: { backgroundColor: "transparent" },
            }}
          />
          <Stack.Screen
            name="feedback"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="notifications"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="timezone"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="message-privacy"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="blocked-people"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="security"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen name="get-started" />
          <Stack.Screen
            name="username"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="edit-profile"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="change-email"
            options={{
              presentation: "transparentModal",
              animation: "fade",
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="person"
            // Reuse the same stack entry for repeated taps on one person's profile.
            dangerouslySingular={(_, params) =>
              typeof params.userId === "string" ? params.userId : undefined
            }
          />
          <Stack.Screen name="workspace-activity" />
          <Stack.Screen
            name="recognition-hub"
            options={{
              headerShown: false,
              animation: "slide_from_right",
            }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!hasBackendSession}>
          {/** Welcome, sign-in, and sign-up share the (auth) stack. */}
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Screen name="invite/[token]" />
        <Stack.Screen name="join/[code]" />
        <Stack.Screen
          name="ownership-transfer"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="privacy-policy" />
        <Stack.Screen name="terms-of-service" />
      </Stack>
      {showSplash ? (
        <LaunchScreen
          phase={launchPhase}
          isReady={
            animDone &&
            sessionSettled &&
            authDecisionReady &&
            // Don't block the mountain on Home prefetch (connections / today /
            // insights) — those can hang and left "Opening Home…" forever.
            (!hasBackendSession || workspaceMembershipReady)
          }
          onDone={onLaunchDone}
        />
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeKeyboardProvider>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
          <RootLayoutNav />
          <IncomingVideoCallBanner />
          <Toaster />
        </SafeKeyboardProvider>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}
