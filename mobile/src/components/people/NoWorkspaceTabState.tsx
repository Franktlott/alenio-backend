import React from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { router } from "expo-router";
import {
  ArrowRight,
  Building2,
  LogIn,
} from "lucide-react-native";
import { elevation, palette, premiumType, tints } from "@/theme";

const WORKSPACE_PEOPLE = require("../../assets/alenio-workspace-team-banner.png");

/**
 * Zero-workspace Workspace tab — clear Create / Join onboarding.
 */
export function NoWorkspaceTabState({
  bottomInset = 24,
  testID,
}: {
  bottomInset?: number;
  testID?: string;
}) {
  const { width, height } = useWindowDimensions();
  const compact = height < 780;
  const wide = width >= 600;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        wide ? styles.contentWide : null,
        { paddingBottom: bottomInset },
      ]}
      showsVerticalScrollIndicator={false}
      testID={testID}
    >
      <View
        style={[styles.card, compact ? styles.cardCompact : null]}
        testID="no-workspace-onboarding-card"
      >
        <View
          style={styles.illustrationFrame}
        >
          <Image
            source={WORKSPACE_PEOPLE}
            style={styles.illustration}
            resizeMode="cover"
            accessible
            accessibilityRole="image"
            accessibilityLabel="People connected through a shared workspace"
            testID="no-workspace-phone-hero"
          />
        </View>

        <View style={[styles.intro, compact ? styles.introCompact : null]}>
          <Text style={[styles.headline, compact ? styles.headlineCompact : null]}>
            Bring your team together
          </Text>
          <Text style={styles.subcopy}>
            Create a workspace for your team, or join one you’ve already been
            invited to.
          </Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/onboarding",
                params: { mode: "create" },
              })
            }
            accessibilityRole="button"
            accessibilityLabel="Create workspace"
            style={[styles.primaryChoice, compact ? styles.choiceCompact : null]}
            testID="no-workspace-create-button"
          >
            <View style={styles.primaryIcon}>
              <Building2 size={21} color="#FFFFFF" strokeWidth={2.2} />
            </View>
            <View style={styles.choiceCopy}>
              <Text style={styles.primaryTitle}>Create a workspace</Text>
              <Text style={styles.primaryDetail}>For owners and team leads</Text>
            </View>
            <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.2} />
          </Pressable>

          <Pressable
            onPress={() =>
              router.push({
                pathname: "/onboarding",
                params: { mode: "join" },
              })
            }
            accessibilityRole="button"
            accessibilityLabel="Join a workspace"
            style={[styles.secondaryChoice, compact ? styles.choiceCompact : null]}
            testID="no-workspace-join-button"
          >
            <View style={styles.secondaryIcon}>
              <LogIn size={21} color={palette.violet} strokeWidth={2.2} />
            </View>
            <View style={styles.choiceCopy}>
              <Text style={styles.secondaryTitle}>Join a workspace</Text>
              <Text style={styles.secondaryDetail}>
                Use an invite code or scan a QR code
              </Text>
            </View>
            <ArrowRight size={18} color={palette.inkMuted} strokeWidth={2.2} />
          </Pressable>
        </View>

      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingTop: 4,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    justifyContent: "center",
  },
  contentWide: {
    maxWidth: 680,
    paddingHorizontal: 18,
  },
  card: {
    ...elevation.card,
    borderRadius: 24,
    padding: 16,
  },
  cardCompact: {
    padding: 14,
  },
  illustrationFrame: {
    width: "100%",
    aspectRatio: 2.5,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#F1ECFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E7DDF8",
  },
  illustration: {
    width: "100%",
    height: "100%",
  },
  intro: {
    paddingHorizontal: 4,
    marginTop: 20,
    alignItems: "center",
  },
  introCompact: {
    marginTop: 15,
  },
  headline: {
    ...premiumType.pageTitle,
    fontSize: 26,
    lineHeight: 32,
    textAlign: "center",
  },
  headlineCompact: {
    fontSize: 23,
    lineHeight: 28,
  },
  subcopy: {
    ...premiumType.body,
    marginTop: 7,
    color: palette.inkSecondary,
    textAlign: "center",
  },
  actions: {
    marginTop: 20,
    gap: 10,
  },
  primaryChoice: {
    minHeight: 78,
    borderRadius: 16,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: palette.violet,
  },
  secondaryChoice: {
    minHeight: 78,
    borderRadius: 16,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DDD5E9",
  },
  choiceCompact: {
    minHeight: 64,
  },
  primaryIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  secondaryIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tints.lavender.bg,
  },
  choiceCopy: {
    flex: 1,
    minWidth: 0,
  },
  primaryTitle: {
    ...premiumType.sectionTitle,
    color: "#FFFFFF",
  },
  primaryDetail: {
    ...premiumType.supporting,
    marginTop: 2,
    color: "#ECE5F8",
  },
  secondaryTitle: {
    ...premiumType.sectionTitle,
  },
  secondaryDetail: {
    ...premiumType.supporting,
    marginTop: 2,
  },
});
