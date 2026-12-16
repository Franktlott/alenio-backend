import { Tabs } from "expo-router";
import {
  CheckSquare,
  House,
  MessageCircle,
  Users,
} from "lucide-react-native";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import {
  TAB_BAR_ACTIVE_COLOR,
  TAB_BAR_HEIGHT,
  TAB_BAR_HORIZONTAL_INSET,
  TAB_BAR_ICON_SIZE,
  TAB_BAR_INACTIVE_COLOR,
  TAB_BAR_LABEL_SIZE,
  TAB_BAR_DIVIDER_COLOR,
  TAB_BAR_ACTIVE_HIGHLIGHT,
} from "@/lib/tab-bar";
import { useAdaptiveLayout } from "@/lib/adaptive-layout";
import { COMPACT_DOCK_WIDTH } from "@/lib/adaptive-navigation";
import {
  useChromeHeaderBleedHeight,
  useDuoHeaderBleedHeight,
} from "@/lib/duo-header-bleed";
import { CURVED_HEADER_OVERLAP } from "@/components/CurvedTabLayout";
import { colors, palette, radii } from "@/theme";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/api";
import { useMobileAuthReady, useSession } from "@/lib/auth/use-session";
import { useTeamStore } from "@/lib/state/team-store";
import { useUnreadStore, buildDmLastReadMap } from "@/lib/state/unread-store";
import { useTaskStore } from "@/lib/state/task-store";
import { useCallback, useContext, useEffect, useMemo } from "react";
import { BottomTabBarHeightCallbackContext } from "expo-router/js-tabs";
import type { CalendarEvent, ConnectionsResponse, Conversation, Team, Task } from "@/lib/types";
import MeetingBanner from "@/components/MeetingBanner";
import { CheckInRecordingHost } from "@/components/development/CheckInRecordingHost";
import { ProfileSheet } from "@/components/profile/ProfileSheet";
import { SenecaAssistantSheet } from "@/components/seneca/SenecaAssistantSheet";
import { GradientTabIcon } from "@/components/GradientTabIcon";
import { AppReleaseGate } from "@/components/AppReleaseGate";
import { resolveActiveTeamId } from "@/lib/no-workspace-routing";
import { realtimeClient, userRealtimeChannel } from "@/lib/realtime-client";
import { useTeamTaskRealtime } from "@/lib/use-team-task-realtime";
import { useWorkspaceAccess } from "@/lib/workspace-access";
import { useSenecaSheetStore } from "@/lib/state/seneca-sheet-store";

export const unstable_settings = {
  initialRouteName: "home",
};

const ALL_TABS = [
  { name: "home", label: "Home", Icon: House },
  { name: "chat", label: "Chat", Icon: MessageCircle },
  { name: "execute", label: "Workspace", Icon: CheckSquare },
  { name: "team", label: "My Network", Icon: Users },
] as const;

/**
 * Wide screens swap the bottom bar for a side rail. On iPhone Duo the system
 * already owns one vertical edge, so `railEdge` puts ours on the other one.
 * On iPad the labeled rail sits on the right and hosts Seneca at the bottom.
 */
function NavigationRail({
  descriptors,
  onTabPress,
  edge,
  width,
  insets,
  senecaOpen,
  onSenecaPress,
  chromeBleedHeight,
}: {
  descriptors: any[];
  onTabPress: (route: any, isFocused: boolean) => void;
  edge: "left" | "right";
  width: number;
  insets: { top: number; bottom: number; left: number; right: number };
  senecaOpen: boolean;
  onSenecaPress: () => void;
  /**
   * Chrome header height only (not Home’s tall hero). White rail starts
   * under the logo/bell row so purple runs into the nav across the top.
   */
  chromeBleedHeight: number;
}) {
  const edgeInset = edge === "left" ? insets.left : insets.right;
  const measured =
    Number.isFinite(chromeBleedHeight) && chromeBleedHeight > 0
      ? chromeBleedHeight
      : 0;
  const bandClear =
    measured > 0
      ? Math.max(1, measured - CURVED_HEADER_OVERLAP)
      : (Number.isFinite(insets.top) ? insets.top : 0) + 56;
  const items = descriptors.map((descriptor) => {
    const { route, tab, isFocused, badge } = descriptor;
    const { Icon, label, name } = tab;
    return (
      <Pressable
        key={route.key}
        onPress={() => onTabPress(route, isFocused)}
        style={railStyles.item}
        testID={`tab-${name}`}
        accessibilityRole="button"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={label}
      >
        <View
          style={[
            railStyles.itemInner,
            isFocused ? railStyles.itemInnerActive : null,
          ]}
        >
          <View style={tabBarStyles.iconWrap}>
            <GradientTabIcon
              Icon={Icon}
              size={TAB_BAR_ICON_SIZE}
              active={isFocused}
              inactiveColor={TAB_BAR_INACTIVE_COLOR}
            />
            {badge ? (
              <View style={tabBarStyles.badge}>
                <Text style={tabBarStyles.badgeText}>
                  {badge > 99 ? "99+" : badge}
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            style={[
              tabBarStyles.label,
              {
                color: isFocused
                  ? TAB_BAR_ACTIVE_COLOR
                  : TAB_BAR_INACTIVE_COLOR,
                fontWeight: isFocused ? "700" : "500",
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {label}
          </Text>
        </View>
      </Pressable>
    );
  });

  return (
    <View
      pointerEvents="box-none"
      style={[
        railStyles.rail,
        edge === "left" ? { left: 0 } : { right: 0 },
        {
          width: width + edgeInset,
          paddingLeft: edge === "left" ? insets.left : 0,
          paddingRight: edge === "right" ? insets.right : 0,
        },
      ]}
      testID="navigation-rail"
    >
      {/**
       * Paint the chrome height in plum (band’s right-edge color). Relying on
       * AppHeaderBand “showing through” left a white cutout beside Chat/Home.
       */}
      <View
        pointerEvents="none"
        collapsable={false}
        style={[railStyles.bandCap, { height: bandClear }]}
      />
      <View
        style={[
          railStyles.surface,
          edge === "left"
            ? { borderRightWidth: StyleSheet.hairlineWidth }
            : { borderLeftWidth: StyleSheet.hairlineWidth },
          {
            top: bandClear,
            paddingBottom: insets.bottom + 12,
          },
        ]}
      >
        <View style={railStyles.destinations}>{items}</View>
        <Pressable
          onPress={onSenecaPress}
          style={railStyles.item}
          testID="tab-seneca"
          accessibilityRole="button"
          accessibilityLabel="Open Seneca leadership assistant"
          accessibilityState={{ selected: senecaOpen }}
        >
          <View
            style={[
              railStyles.itemInner,
              senecaOpen ? railStyles.itemInnerActive : null,
            ]}
          >
            <View
              style={[
                railStyles.senecaDisc,
                senecaOpen ? railStyles.senecaDiscOpen : null,
              ]}
            >
              <Image
                source={require("@/assets/seneca-button-icon.png")}
                style={railStyles.senecaIcon}
                resizeMode="cover"
              />
            </View>
            <Text
              style={[
                tabBarStyles.label,
                {
                  color: senecaOpen
                    ? TAB_BAR_ACTIVE_COLOR
                    : TAB_BAR_INACTIVE_COLOR,
                  fontWeight: senecaOpen ? "700" : "500",
                },
              ]}
              numberOfLines={1}
            >
              Seneca
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Closed Duo: destinations + Seneca sit in one dock under the clock.
 * The workspace switcher stays in the page, so both bars are on screen together.
 */
function DuoIconRail({
  descriptors,
  onTabPress,
  edge,
  width,
  bottomInset,
  senecaOpen,
  onSenecaPress,
}: {
  descriptors: any[];
  onTabPress: (route: any, isFocused: boolean) => void;
  edge: "left" | "right";
  width: number;
  bottomInset: number;
  senecaOpen: boolean;
  onSenecaPress: () => void;
}) {
  const iconFor = (descriptor: any) => {
    const { route, tab, isFocused, badge } = descriptor;
    const { Icon, label, name } = tab;
    return (
      <Pressable
        key={route.key}
        onPress={() => onTabPress(route, isFocused)}
        style={iconRailStyles.item}
        testID={`tab-${name}`}
        accessibilityRole="button"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={label}
      >
        <View style={[iconRailStyles.disc, isFocused ? iconRailStyles.discActive : null]}>
          <GradientTabIcon
            Icon={Icon}
            size={22}
            active={isFocused}
            inactiveColor={TAB_BAR_INACTIVE_COLOR}
          />
          {badge ? (
            <View style={tabBarStyles.badge}>
              <Text style={tabBarStyles.badgeText}>{badge > 99 ? "99+" : badge}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <View
      pointerEvents="box-none"
      style={[
        iconRailStyles.rail,
        edge === "left"
          ? { left: 0, alignItems: "flex-start", paddingLeft: 4 }
          : { right: 0, alignItems: "flex-end", paddingRight: 4 },
        { width, paddingBottom: bottomInset + 16 },
      ]}
      testID="duo-icon-rail"
    >
      <View style={iconRailStyles.dock} testID="duo-icon-dock">
        {descriptors.map(iconFor)}
        <Pressable
          onPress={onSenecaPress}
          style={iconRailStyles.item}
          testID="tab-seneca"
          accessibilityRole="button"
          accessibilityLabel="Open Seneca leadership assistant"
          accessibilityState={{ selected: senecaOpen }}
        >
          <View
            style={[
              iconRailStyles.senecaDisc,
              senecaOpen ? iconRailStyles.senecaDiscOpen : null,
            ]}
          >
            <Image
              source={require("@/assets/seneca-button-icon.png")}
              style={iconRailStyles.senecaIcon}
              resizeMode="cover"
            />
          </View>
        </Pressable>
      </View>
    </View>
  );
}

function FixedTabBar({ state, navigation }: any) {
  const insets = useSafeAreaInsets();
  const {
    showRail,
    railEdge,
    railWidth,
    iconRailEdge,
    iconRailWidth,
  } = useAdaptiveLayout();
  const chromeBleedHeight = useChromeHeaderBleedHeight();
  const onTabBarHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const queryClient = useQueryClient();
  const senecaOpen = useSenecaSheetStore((store) => store.open);
  const openSeneca = useSenecaSheetStore((store) => store.openSheet);
  const closeSeneca = useSenecaSheetStore((store) => store.closeSheet);

  // Fixed bar overlays content — screens pad with tabBarClearance().
  useEffect(() => {
    onTabBarHeightChange?.(0);
  }, [onTabBarHeightChange]);
  const { data: session } = useSession();
  const activeTeamId = useTeamStore((s) => s.activeTeamId);
  const lastReadIds = useUnreadStore((s) => s.lastReadIds);
  const acknowledgedCounts = useTaskStore((s) => s.acknowledgedCounts);
  const acknowledgedEventCounts = useTaskStore((s) => s.acknowledgedEventCounts);
  useTeamTaskRealtime(activeTeamId);

  const { data: conversations = [] } = useQuery({
    queryKey: ["dms"],
    queryFn: () => api.get<Conversation[]>("/api/dms"),
    enabled: !!session?.user,
    refetchInterval: 5000,
  });

  const dmUnreadLastReadIds = useMemo(
    () => buildDmLastReadMap(conversations, lastReadIds),
    [conversations, lastReadIds]
  );
  const { data: dmUnreadCounts = {} } = useQuery({
    queryKey: ["dm-unread-counts", dmUnreadLastReadIds],
    queryFn: () => api.post<Record<string, number>>("/api/dms/unread-counts", { lastReadIds: dmUnreadLastReadIds }),
    enabled: !!session?.user && conversations.length > 0,
    refetchInterval: 5000,
    staleTime: 0,
  });
  const unreadCount = Object.values(dmUnreadCounts).reduce((a, b) => a + b, 0);
  const { data: personalConnections } = useQuery({
    queryKey: ["connections", session?.user?.id ?? "anonymous"],
    queryFn: () => api.get<ConnectionsResponse>("/api/connections"),
    enabled: !!session?.user,
    staleTime: 15_000,
    refetchInterval: 25_000,
  });
  const incomingConnectionRequestCount = personalConnections?.incoming.length ?? 0;

  // Keep unread badges in sync the moment a message arrives (even when not in that chat).
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    const channel = userRealtimeChannel(userId);
    realtimeClient.subscribe([channel]);
    const offInbox = realtimeClient.onInboxUpdated((event) => {
      void queryClient.invalidateQueries({ queryKey: ["dm-unread-counts"] });
      void queryClient.invalidateQueries({ queryKey: ["dms"] });
      if (event.kind === "dm" && event.conversationId) {
        void queryClient.invalidateQueries({
          queryKey: ["dm-messages", event.conversationId],
        });
      }
      if (event.kind === "team") {
        void queryClient.invalidateQueries({ queryKey: ["teams"] });
        void queryClient.invalidateQueries({ queryKey: ["join-requests-mine"] });
        void queryClient.invalidateQueries({
          queryKey: ["upcoming-video-meetings"],
        });
        void queryClient.invalidateQueries({ queryKey: ["calendar-events"] });
        void queryClient.invalidateQueries({
          queryKey: ["planned-one-on-ones"],
        });
      }
    });
    return () => {
      offInbox();
      realtimeClient.unsubscribe([channel]);
    };
  }, [session?.user?.id, activeTeamId, queryClient]);

  const { data: taskCount = 0 } = useQuery({
    queryKey: ["tasks-count", activeTeamId],
    queryFn: () => api.get<number>(`/api/teams/${activeTeamId}/tasks/count`),
    enabled: !!activeTeamId && !!session?.user,
    refetchInterval: 15000,
    staleTime: 0,
  });

  const { data: calendarEvents = [] } = useQuery({
    queryKey: ["calendar-events", activeTeamId],
    queryFn: () => api.get<CalendarEvent[]>(`/api/teams/${activeTeamId}/events`),
    enabled: !!activeTeamId && !!session?.user,
    refetchInterval: 30000,
    staleTime: 15000,
  });
  const eventCount = calendarEvents.length;

  // Account-first navigation: main destinations stay in the tab bar. Profile
  // opens from the header photo. Workspace stays visible with a promo when
  // the account has no teams yet.
  const visibleRoutes = state.routes.filter((r: any) => {
    const tab = ALL_TABS.find((t) => t.name === r.name);
    return Boolean(tab);
  });

  const prefetchRouteData = (routeName: string) => {
    if (!session?.user) return;
    const ignoreCancel = (promise: Promise<unknown>) => {
      void promise.catch(() => {});
    };
    if (routeName === "chat") {
      ignoreCancel(
        queryClient.prefetchQuery({
          queryKey: ["dms"],
          queryFn: () => api.get<Conversation[]>("/api/dms"),
        }),
      );
      return;
    }
    if (!activeTeamId) return;
    if (routeName === "execute") {
      ignoreCancel(
        queryClient.prefetchQuery({
          queryKey: ["tasks", activeTeamId, "mine", "active"],
          queryFn: () =>
            api.get<{ tasks: Task[]; nextCursor: string | null }>(
              `/api/teams/${activeTeamId}/tasks?myTasks=true&activeOnly=true&limit=200`,
            ),
        }),
      );
      ignoreCancel(
        queryClient.prefetchQuery({
          queryKey: ["calendar-events", activeTeamId],
          queryFn: () =>
            api.get<CalendarEvent[]>(`/api/teams/${activeTeamId}/events`),
        }),
      );
      return;
    }
    if (routeName === "team") {
      ignoreCancel(
        queryClient.prefetchQuery({
          queryKey: ["team", activeTeamId],
          queryFn: () => api.get<Team>(`/api/teams/${activeTeamId}`),
        }),
      );
    }
  };

  const activeRouteName = state.routes[state.index]?.name;

  const onTabPress = (route: any, isFocused: boolean) => {
    const event = navigation.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (isFocused || event.defaultPrevented) return;
    prefetchRouteData(route.name);
    navigation.navigate(route.name);
  };

  const tabDescriptors = visibleRoutes
    .map((route: any) => {
      const tab = ALL_TABS.find((t) => t.name === route.name);
      if (!tab) return null;
      const isFocused = activeRouteName === route.name;
      const { name } = tab;
      const isChat = name === "chat";
      const isTasks = name === "execute";
      const isTeamTab = name === "team";
      const acknowledgedCount = acknowledgedCounts[activeTeamId ?? ""] ?? 0;
      const acknowledgedEventCount =
        acknowledgedEventCounts[activeTeamId ?? ""] ?? 0;
      const newTaskCount = Math.max(0, taskCount - acknowledgedCount);
      const newEventCount = Math.max(0, eventCount - acknowledgedEventCount);
      const workspaceBadge = newTaskCount + newEventCount;
      // My Network badge is connection requests only — workspace join / Go
      // login requests stay in Workplace settings, not the tab bar.
      const badge =
        isChat && unreadCount > 0
          ? unreadCount
          : isTasks && workspaceBadge > 0
            ? workspaceBadge
            : isTeamTab && incomingConnectionRequestCount > 0
              ? incomingConnectionRequestCount
              : null;
      return { route, tab, isFocused, isTeamTab, badge };
    })
    .filter(Boolean);

  const toggleSeneca = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (senecaOpen) closeSeneca();
    else openSeneca();
  };
  if (iconRailEdge) {
    return (
      <>
        <DuoIconRail
          descriptors={tabDescriptors}
          onTabPress={onTabPress}
          edge={iconRailEdge}
          width={iconRailWidth}
          bottomInset={insets.bottom}
          senecaOpen={senecaOpen}
          onSenecaPress={toggleSeneca}
        />
        <SenecaAssistantSheet open={senecaOpen} onClose={closeSeneca} />
      </>
    );
  }

  if (showRail) {
    return (
      <>
        <NavigationRail
          descriptors={tabDescriptors}
          onTabPress={onTabPress}
          edge={railEdge}
          width={railWidth}
          insets={insets}
          senecaOpen={senecaOpen}
          onSenecaPress={toggleSeneca}
          chromeBleedHeight={chromeBleedHeight}
        />
        <SenecaAssistantSheet open={senecaOpen} onClose={closeSeneca} />
      </>
    );
  }

  const tabs = tabDescriptors.map((descriptor: any) => {
    const { route, tab, isFocused, badge } = descriptor;
    const { Icon, label, name } = tab;

    return (
      <Pressable
        key={route.key}
        onPress={() => onTabPress(route, isFocused)}
        style={tabBarStyles.tab}
        testID={`tab-${name}`}
        accessibilityRole="button"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={label}
      >
        <View style={tabBarStyles.iconWrap}>
          <GradientTabIcon
            Icon={Icon}
            size={TAB_BAR_ICON_SIZE}
            active={isFocused}
            inactiveColor={TAB_BAR_INACTIVE_COLOR}
          />
          {badge ? (
            <View style={tabBarStyles.badge}>
              <Text style={tabBarStyles.badgeText}>
                {badge > 99 ? "99+" : badge}
              </Text>
            </View>
          ) : null}
        </View>
        <Text
          style={[
            tabBarStyles.label,
            {
              color: isFocused ? TAB_BAR_ACTIVE_COLOR : TAB_BAR_INACTIVE_COLOR,
              fontWeight: isFocused ? "700" : "500",
            },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {label}
        </Text>
      </Pressable>
    );
  });

  return (
    <>
      <View
        style={[
          tabBarStyles.container,
          {
            height: TAB_BAR_HEIGHT + Math.max(insets.bottom, 8),
          },
        ]}
        pointerEvents="box-none"
        testID="fixed-tab-bar"
      >
        <View
          style={[
            tabBarStyles.barSurface,
            { height: TAB_BAR_HEIGHT + Math.max(insets.bottom, 8) },
          ]}
          pointerEvents="none"
        />
        <View
          style={[
            tabBarStyles.row,
            { bottom: Math.max(insets.bottom, 8) },
          ]}
        >
          {tabs}
          <Pressable
            onPress={toggleSeneca}
            style={tabBarStyles.tab}
            testID="tab-seneca"
            accessibilityRole="button"
            accessibilityLabel="Open Seneca leadership assistant"
            accessibilityState={{ selected: senecaOpen }}
          >
            <View
              style={[
                tabBarStyles.senecaTabDisc,
                senecaOpen ? tabBarStyles.senecaTabDiscOpen : null,
              ]}
            >
              <Image
                source={require("@/assets/seneca-button-icon.png")}
                style={tabBarStyles.senecaTabIcon}
                resizeMode="cover"
              />
            </View>
            <Text
              style={[
                tabBarStyles.label,
                {
                  color: senecaOpen
                    ? TAB_BAR_ACTIVE_COLOR
                    : TAB_BAR_INACTIVE_COLOR,
                  fontWeight: senecaOpen ? "700" : "500",
                },
              ]}
              numberOfLines={1}
            >
              Seneca
            </Text>
          </Pressable>
        </View>
      </View>
      <SenecaAssistantSheet open={senecaOpen} onClose={closeSeneca} />
    </>
  );
}

const tabBarStyles = StyleSheet.create({
  container: {
    position: "absolute",
    left: TAB_BAR_HORIZONTAL_INSET,
    right: TAB_BAR_HORIZONTAL_INSET,
    bottom: 0,
    zIndex: 10100,
    elevation: 10100,
    backgroundColor: "transparent",
    overflow: "visible",
  },
  barSurface: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(20, 30, 60, 0.10)",
    backgroundColor: "#FFFFFF",
  },
  row: {
    position: "absolute",
    left: 0,
    right: 0,
    height: TAB_BAR_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "transparent",
  },
  tab: {
    flex: 1,
    minHeight: 44,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingHorizontal: 2,
  },
  iconWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  senecaTabDisc: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  senecaTabDiscOpen: {
    backgroundColor: TAB_BAR_ACTIVE_HIGHLIGHT,
  },
  senecaTabIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  label: {
    fontSize: TAB_BAR_LABEL_SIZE,
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -10,
    backgroundColor: "#EF4444",
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: {
    color: "white",
    fontSize: 9,
    fontWeight: "700",
  },
});

const iconRailStyles = StyleSheet.create({
  rail: {
    position: "absolute",
    top: 0,
    bottom: 0,
    zIndex: 10100,
    elevation: 10100,
    alignItems: "center",
    justifyContent: "flex-end",
    // Clear so the mountain band shows through the status column.
    backgroundColor: "transparent",
  },
  dock: {
    width: COMPACT_DOCK_WIDTH,
    paddingVertical: 8,
    gap: 2,
    borderRadius: 28,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(16, 24, 40, 0.1)",
    shadowColor: "#101828",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 14,
    elevation: 6,
  },
  item: {
    width: 44,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  disc: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  discActive: {
    backgroundColor: TAB_BAR_ACTIVE_HIGHLIGHT,
  },
  senecaDisc: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
  },
  senecaDiscOpen: {
    backgroundColor: TAB_BAR_ACTIVE_HIGHLIGHT,
  },
  senecaIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
});

const railStyles = StyleSheet.create({
  rail: {
    position: "absolute",
    top: 0,
    bottom: 0,
    zIndex: 10100,
    elevation: 10100,
    backgroundColor: "transparent",
    alignItems: "stretch",
  },
  bandCap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    backgroundColor: palette.plum,
  },
  surface: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    backgroundColor: colors.surface,
    borderColor: TAB_BAR_DIVIDER_COLOR,
    alignItems: "stretch",
    justifyContent: "space-between",
    paddingTop: 12,
  },
  destinations: {
    flexGrow: 1,
    justifyContent: "center",
    gap: 6,
  },
  item: {
    minHeight: 48,
    minWidth: 44,
    paddingHorizontal: 4,
  },
  itemInner: {
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 6,
  },
  itemInnerActive: {
    backgroundColor: TAB_BAR_ACTIVE_HIGHLIGHT,
  },
  senecaDisc: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  senecaDiscOpen: {
    shadowColor: "#6d28d9",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  senecaIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
});

export default function AppLayout() {
  const insets = useSafeAreaInsets();
  const { iconRailEdge, showRail, sceneInsetLeft, sceneInsetRight } =
    useAdaptiveLayout();
  const duoHeaderBleedHeight = useDuoHeaderBleedHeight();
  const activeTeamId = useTeamStore((s) => s.activeTeamId);
  /**
   * Visible purple edge only — full band height includes sheet overlap and
   * was hanging a purple “drop” beside the page under the rail.
   */
  const chromeBleedHeight = useChromeHeaderBleedHeight();
  const headerBleedHeight =
    chromeBleedHeight > 0
      ? Math.max(1, chromeBleedHeight - CURVED_HEADER_OVERLAP)
      : duoHeaderBleedHeight > 0
        ? Math.max(1, duoHeaderBleedHeight - CURVED_HEADER_OVERLAP)
        : showRail || iconRailEdge
          ? insets.top + 56
          : 0;
  const duoBleedWidth = Math.max(
    sceneInsetLeft,
    sceneInsetRight,
    iconRailEdge ? 84 : 0,
  );
  const setActiveTeamId = useTeamStore((s) => s.setActiveTeamId);
  const { data: session } = useSession();
  const { data: authReady } = useMobileAuthReady();
  /** Match root Stack.Protected — session refetch can lag auth-ready after sign-in. */
  const signedIn = !!authReady?.me?.id || !!session?.user;

  useWorkspaceAccess(activeTeamId);

  const { data: teams, isFetched: teamsFetched } = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<Team[]>("/api/teams"),
    enabled: signedIn,
    staleTime: 1000 * 60 * 2,
    refetchInterval: (query) => {
      const currentTeams = query.state.data as Team[] | undefined;
      return !currentTeams || currentTeams.length === 0 ? 3000 : false;
    },
    refetchOnWindowFocus: "always",
  });

  // Zero workspaces is a supported state, not an error: the account itself is the
  // home. Only clear a stale active workspace so tabs do not render another team's data.
  useEffect(() => {
    if (!signedIn || !teamsFetched) return;
    if ((!teams || teams.length === 0) && activeTeamId) setActiveTeamId(null);
  }, [activeTeamId, signedIn, setActiveTeamId, teams, teamsFetched]);

  useEffect(() => {
    if (!teams || teams.length === 0) return;
    const nextTeamId = resolveActiveTeamId(teams, activeTeamId);
    if (nextTeamId && nextTeamId !== activeTeamId) {
      setActiveTeamId(nextTeamId);
    }
  }, [teams, activeTeamId, setActiveTeamId]);

  // Do not full-screen-block on teams: root splash already waits, and a hanging
  // /api/teams fetch used to leave a permanent purple spinner after Alenio.
  return (
    <View style={styles.shell}>
      {/**
       * Purple under the status column / labeled rail so the header never
       * leaves a white cutout beside Chat and other band tabs.
       */}
      {(showRail || iconRailEdge) && headerBleedHeight > 0 ? (
        <View
          pointerEvents="none"
          collapsable={false}
          style={[
            styles.headerBleed,
            {
              height: headerBleedHeight,
              ...(showRail && !iconRailEdge
                ? { left: 0, right: 0 }
                : {
                    width: duoBleedWidth,
                    ...(iconRailEdge === "right" ? { right: 0 } : { left: 0 }),
                  }),
            },
          ]}
        />
      ) : null}
      <Tabs
        initialRouteName="home"
        tabBar={(props) => <FixedTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          animation: "none",
          // Full-bleed scenes so the purple header band runs under the rail.
          // Sheet content clears the rail via CurvedTabLayout scene insets.
          sceneStyle: {
            backgroundColor: "transparent",
            flex: 1,
            overflow: "visible",
          },
          // Full-bleed scenes under the fixed overlay tab bar
          tabBarStyle: {
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 0,
            borderTopWidth: 0,
            backgroundColor: "transparent",
            elevation: 0,
          },
        }}
      >
        <Tabs.Screen name="home" options={{ title: "Home" }} />
        <Tabs.Screen name="chat" options={{}} />
        <Tabs.Screen
          name="execute"
          options={{
            title: "Workspace",
            // Always visible — zero-workspace accounts get the Workspace promo.
          }}
        />
        <Tabs.Screen name="team" options={{ title: "Team" }} />
        <Tabs.Screen name="profile" options={{ href: null, title: "Settings" }} />
      </Tabs>
      <MeetingBanner />
      <CheckInRecordingHost />
      <ProfileSheet />
      <AppReleaseGate enabled={signedIn} />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  headerBleed: {
    position: "absolute",
    top: 0,
    backgroundColor: palette.plum,
    zIndex: 0,
  },
});
