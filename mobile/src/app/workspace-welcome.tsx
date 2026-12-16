import React, { useCallback } from "react";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import {
  Building2,
  Check,
  ChevronRight,
  Layers,
  Rocket,
  Users,
} from "lucide-react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTeamStore } from "@/lib/state/team-store";
import { api } from "@/lib/api/api";
import type { Team } from "@/lib/types";
import { gradients } from "@/theme";

const ALENIO_ICON = require("@/assets/alenio-icon.png");

type SetupRow = {
  key: string;
  title: string;
  detail: string;
  Icon: typeof Building2;
  destination: "settings" | "invite" | "tools";
};

const SETUP_ROWS: SetupRow[] = [
  {
    key: "details",
    title: "Workspace Details",
    detail: "Name, location, and team info",
    Icon: Building2,
    destination: "settings",
  },
  {
    key: "team",
    title: "Team & Access",
    detail: "Add your team and set roles",
    Icon: Users,
    destination: "invite",
  },
  {
    key: "tools",
    title: "Tools & Features",
    detail: "Confirm the tools your team will use",
    Icon: Layers,
    destination: "tools",
  },
];

export default function WorkspaceWelcomeScreen() {
  const { teamId, teamName, access } = useLocalSearchParams<{
    teamId?: string;
    teamName?: string;
    access?: string;
  }>();
  const { height } = useWindowDimensions();
  const compact = height < 760;
  const queryClient = useQueryClient();
  const setActiveTeamId = useTeamStore((state) => state.setActiveTeamId);
  const name =
    typeof teamName === "string" && teamName.trim()
      ? teamName.trim()
      : "Your workspace";
  const isPaid = access === "paid";
  const resolvedTeamId =
    typeof teamId === "string" && teamId.trim() ? teamId.trim() : null;

  const activateWorkspace = useCallback(async () => {
    if (resolvedTeamId) setActiveTeamId(resolvedTeamId);
    await queryClient.fetchQuery({
      queryKey: ["teams"],
      queryFn: () => api.get<Team[]>("/api/teams"),
      staleTime: 0,
    });
  }, [queryClient, resolvedTeamId, setActiveTeamId]);

  const enterWorkspace = async () => {
    try {
      await activateWorkspace();
    } finally {
      router.replace("/(app)/home");
    }
  };

  const openDestination = async (destination: SetupRow["destination"]) => {
    try {
      await activateWorkspace();
    } catch {
      // Still navigate — activation is best-effort before leave.
    }
    if (destination === "invite") {
      router.replace({
        pathname: "/(app)/team",
        params: { openInvite: "1" },
      });
      return;
    }
    if (destination === "tools") {
      router.replace({
        pathname: "/workspace-standards",
        params: resolvedTeamId ? { teamId: resolvedTeamId } : undefined,
      });
      return;
    }
    router.replace({
      pathname: "/workspace-settings",
      params: resolvedTeamId ? { teamId: resolvedTeamId } : undefined,
    });
  };

  return (
    <View style={styles.root} testID="workspace-welcome-screen">
      <LinearGradient
        colors={["#4C1D95", "#2E1065", "#0F0524"]}
        locations={[0, 0.48, 1]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.glowLayer}>
        <View style={styles.glowTrail} />
        <View style={styles.glowOrb} />
        <View style={styles.glowOrbSoft} />
      </View>

      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.topBar}>
          <View style={styles.setupPill}>
            <Building2 size={13} color="#E9DDFF" strokeWidth={2.3} />
            <Text style={styles.setupPillText}>Workspace Setup</Text>
          </View>
          <Image
            source={ALENIO_ICON}
            style={styles.topMark}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            compact ? styles.contentCompact : null,
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View testID="workspace-welcome-hero">
            <Text style={styles.eyebrow}>WORKSPACE READY</Text>
            <Text style={[styles.title, compact ? styles.titleCompact : null]}>
              {name} is ready to go!
            </Text>
            <Text style={styles.body}>
              Your workspace is set up and ready. Take a moment to confirm a few
              quick items to get your team up and running.
            </Text>
            {isPaid ? (
              <Text style={styles.accessNote}>Paid access is active.</Text>
            ) : (
              <Text style={styles.accessNote}>
                14-day Operations trial — no card required.
              </Text>
            )}
          </View>

          <View style={styles.card}>
            {SETUP_ROWS.map((row, index) => (
              <React.Fragment key={row.key}>
                {index > 0 ? <View style={styles.divider} /> : null}
                <TouchableOpacity
                  onPress={() => void openDestination(row.destination)}
                  activeOpacity={0.82}
                  style={styles.row}
                  accessibilityRole="button"
                  accessibilityLabel={row.title}
                  testID={`workspace-welcome-${row.key}`}
                >
                  <View style={styles.check}>
                    <Check size={14} color="#FFFFFF" strokeWidth={2.8} />
                  </View>
                  <View style={styles.rowCopy}>
                    <View style={styles.rowTitleLine}>
                      <row.Icon size={14} color="#C4B5FD" strokeWidth={2.2} />
                      <Text style={styles.rowTitle}>{row.title}</Text>
                    </View>
                    <Text style={styles.rowDetail}>{row.detail}</Text>
                  </View>
                  <ChevronRight size={16} color="rgba(255,255,255,0.45)" strokeWidth={2.3} />
                </TouchableOpacity>
              </React.Fragment>
            ))}
          </View>

          <View style={[styles.launchBlock, compact ? styles.launchBlockCompact : null]}>
            <View style={styles.launchGlow}>
              <Rocket size={22} color="#FFFFFF" strokeWidth={2.2} />
            </View>
            <Text style={styles.launchTitle}>You’re ready!</Text>
            <Text style={styles.launchBody}>
              Launch your workspace and start leading your team with Alenio.
            </Text>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            onPress={() => void enterWorkspace()}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel="Enter Workspace"
            testID="enter-workspace-button"
          >
            <LinearGradient
              colors={[...gradients.cta]}
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0.3 }}
              style={styles.button}
            >
              <Rocket size={17} color="#FFFFFF" strokeWidth={2.3} />
              <Text style={styles.buttonText}>Enter Workspace</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => void openDestination("settings")}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Review Settings"
            testID="workspace-welcome-review-settings"
            style={styles.secondaryLink}
          >
            <Text style={styles.secondaryLinkText}>Review Settings</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0F0524",
  },
  glowLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  glowTrail: {
    position: "absolute",
    top: "18%",
    left: -40,
    width: "140%",
    height: 120,
    borderRadius: 80,
    backgroundColor: "rgba(168,85,247,0.18)",
    transform: [{ rotate: "-8deg" }],
  },
  glowOrb: {
    position: "absolute",
    top: -70,
    right: -40,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "rgba(192,132,252,0.38)",
  },
  glowOrbSoft: {
    position: "absolute",
    bottom: 90,
    left: -60,
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: "rgba(34,211,238,0.1)",
  },
  safe: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  setupPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  setupPillText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "700",
    color: "#F5F3FF",
  },
  topMark: {
    width: 36,
    height: 36,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
  },
  contentCompact: {
    paddingTop: 10,
  },
  eyebrow: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "800",
    letterSpacing: 1.4,
    color: "#C4B5FD",
  },
  title: {
    marginTop: 8,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -0.7,
    color: "#FFFFFF",
  },
  titleCompact: {
    fontSize: 26,
    lineHeight: 32,
  },
  body: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    color: "rgba(255,255,255,0.76)",
    maxWidth: 360,
  },
  accessNote: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    color: "#C4B5FD",
  },
  card: {
    marginTop: 20,
    borderRadius: 20,
    backgroundColor: "rgba(15,8,40,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 58,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  row: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  check: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(139,92,246,0.7)",
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
  },
  rowTitleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  rowTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  rowDetail: {
    marginTop: 2,
    marginLeft: 20,
    fontSize: 12,
    lineHeight: 16,
    color: "rgba(255,255,255,0.58)",
  },
  launchBlock: {
    marginTop: 28,
    alignItems: "center",
    paddingHorizontal: 12,
  },
  launchBlockCompact: {
    marginTop: 18,
  },
  launchGlow: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(168,85,247,0.35)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    shadowColor: "#A855F7",
    shadowOpacity: 0.55,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  launchTitle: {
    marginTop: 14,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
    letterSpacing: -0.4,
    color: "#FFFFFF",
  },
  launchBody: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
    color: "rgba(255,255,255,0.68)",
    maxWidth: 300,
  },
  footer: {
    paddingHorizontal: 20,
    paddingBottom: 10,
    paddingTop: 8,
  },
  button: {
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  secondaryLink: {
    marginTop: 14,
    alignItems: "center",
    paddingVertical: 4,
  },
  secondaryLinkText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
    color: "rgba(255,255,255,0.55)",
  },
});
