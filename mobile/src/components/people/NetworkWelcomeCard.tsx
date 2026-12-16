import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { MoreHorizontal } from "lucide-react-native";
import { toast } from "burnt";
import { api } from "@/lib/api/api";
import type { PersonalFeedItem } from "@/lib/types";
import {
  applyReactionToggle,
  formatFeedTimestamp,
} from "@/lib/workspace-updates";
import { PostMediaAttachment } from "@/components/PostMediaAttachment";
import { FeedEngagementRow } from "@/components/workspace/FeedEngagementRow";
import { ActivityReactionRow } from "@/components/activity/ActivityReactionRow";
import { colors } from "@/theme";

type WelcomeAction = {
  id: string;
  label: string;
  destinationType: string;
  destinationValue?: string | null;
  position: "above" | "below";
  linkMedia: boolean;
};

type ReactionMap = PersonalFeedItem["reactions"];

function readActions(metadata: Record<string, unknown> | null): WelcomeAction[] {
  const raw = metadata?.actions;
  if (!Array.isArray(raw)) return [];
  const out: WelcomeAction[] = [];
  for (const row of raw.slice(0, 3)) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id : "";
    const label = typeof item.label === "string" ? item.label.trim() : "";
    const destinationType =
      typeof item.destinationType === "string" ? item.destinationType : "";
    if (!id || !label || !destinationType) continue;
    out.push({
      id,
      label,
      destinationType,
      destinationValue:
        typeof item.destinationValue === "string"
          ? item.destinationValue
          : null,
      position: item.position === "above" ? "above" : "below",
      linkMedia: item.linkMedia === true,
    });
  }
  return out;
}

function openDestination(action: WelcomeAction) {
  switch (action.destinationType) {
    case "find_people":
      // Opens the "Find people" search sheet on the Network screen.
      router.navigate({
        pathname: "/(app)/team",
        params: { findPeople: "1", t: String(Date.now()) },
      });
      break;
    case "connections":
      router.navigate({
        pathname: "/(app)/team",
        params: { tab: "connections", t: String(Date.now()) },
      });
      break;
    case "create_post":
      router.push({ pathname: "/create-post", params: { scope: "network" } });
      break;
    case "explore_feed":
      router.navigate({
        pathname: "/(app)/team",
        params: { tab: "feed", t: String(Date.now()) },
      });
      break;
    case "discover":
      router.push("/discover");
      break;
    case "home":
      router.push("/(app)/home");
      break;
    case "external_url": {
      const url = action.destinationValue?.trim();
      if (url && /^https:\/\//i.test(url)) {
        void Linking.openURL(url).catch(() => undefined);
      }
      break;
    }
    default:
      break;
  }
}

export function NetworkWelcomeCard({
  item,
  currentUserId,
  currentUserName,
  contentInsetLeft,
  contentInsetRight,
  onDismissed,
}: {
  item: PersonalFeedItem;
  currentUserId: string;
  currentUserName: string;
  contentInsetLeft: number;
  contentInsetRight: number;
  onDismissed: () => void;
}) {
  const impressed = useRef(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reactions, setReactions] = useState<ReactionMap>(item.reactions ?? {});
  const metadata = item.metadata;
  const headline =
    typeof metadata?.headline === "string" ? metadata.headline.trim() : "";
  const body =
    typeof metadata?.body === "string" ? metadata.body.trim() : "";
  const mediaUrl =
    typeof metadata?.mediaUrl === "string" ? metadata.mediaUrl : null;
  const mediaKind =
    metadata?.mediaKind === "video" ? ("video" as const) : ("image" as const);
  const dismissible = metadata?.dismissible !== false;
  const actions = readActions(metadata);
  const mediaAction = actions.find((a) => a.linkMedia) ?? actions[0] ?? null;
  const pad = {
    paddingLeft: contentInsetLeft,
    paddingRight: contentInsetRight,
  };

  useEffect(() => {
    if (impressed.current) return;
    impressed.current = true;
    void api
      .post("/api/feed/featured/network-welcome/impression", {})
      .catch(() => undefined);
  }, []);

  const dismiss = async () => {
    try {
      await api.post("/api/feed/featured/network-welcome/dismiss", {});
      onDismissed();
    } catch (error) {
      toast({
        title:
          error instanceof Error ? error.message : "Couldn’t dismiss welcome",
        preset: "error",
      });
    }
  };

  const runAction = (action: WelcomeAction) => {
    void api
      .post("/api/feed/featured/network-welcome/action", {
        actionId: action.id,
      })
      .catch(() => undefined);
    openDestination(action);
  };

  const openMore = () => {
    const buttons: {
      text: string;
      style?: "cancel" | "destructive" | "default";
      onPress?: () => void;
    }[] = [];
    if (dismissible) {
      buttons.push({
        text: "Dismiss",
        style: "destructive",
        onPress: () => void dismiss(),
      });
    }
    buttons.push({ text: "Cancel", style: "cancel" });
    Alert.alert("Post options", undefined, buttons);
  };

  const onReact = (emoji: string) => {
    if (!currentUserId) return;
    setReactions((current) =>
      applyReactionToggle(current, emoji, {
        id: currentUserId,
        name: currentUserName || "You",
      }),
    );
    setPickerOpen(false);
  };

  return (
    <View style={styles.item} testID="network-welcome-card">
      <View style={styles.itemBody}>
        <View style={[styles.itemPad, pad]}>
          <View style={styles.cardTop}>
            <Image
              source={require("@/assets/alenio-icon.png")}
              style={styles.alenioMark}
              resizeMode="contain"
              accessibilityLabel="Alenio Network"
            />
            <View style={styles.cardMeta}>
              <View style={styles.authorRow}>
                <Text style={styles.author} numberOfLines={1}>
                  Alenio Network
                </Text>
                <View
                  style={styles.verified}
                  accessibilityLabel="Verified"
                  accessibilityRole="image"
                >
                  <View style={styles.verifiedCheck} />
                </View>
              </View>
              <Text style={styles.time}>
                {formatFeedTimestamp(item.createdAt)}
              </Text>
            </View>
            {dismissible ? (
              <Pressable
                onPress={openMore}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Post options"
                style={styles.moreBtn}
                testID="network-welcome-more"
              >
                <MoreHorizontal size={18} color="#64748B" strokeWidth={2.2} />
              </Pressable>
            ) : null}
          </View>

          {headline ? (
            <Text style={styles.headline} numberOfLines={3}>
              {headline}
            </Text>
          ) : null}
          {body ? (
            <Text style={styles.body} numberOfLines={10}>
              {body}
            </Text>
          ) : null}
        </View>

        {mediaUrl ? (
          <Pressable
            style={[styles.mediaWrap, pad]}
            disabled={!mediaAction}
            onPress={() => mediaAction && runAction(mediaAction)}
            accessibilityRole={mediaAction ? "link" : undefined}
            accessibilityLabel={mediaAction?.label}
            testID="network-welcome-media"
          >
            <View pointerEvents={mediaAction ? "none" : "auto"}>
              <PostMediaAttachment
                url={mediaUrl}
                mediaType={mediaKind}
                fit="contain"
                aspectRatioOverride={16 / 9}
              />
            </View>
          </Pressable>
        ) : null}

        <View style={[styles.engagePad, pad]}>
          {pickerOpen ? (
            <View style={styles.reactionPicker}>
              <ActivityReactionRow
                activityId={item.id}
                reactions={reactions}
                currentUserId={currentUserId}
                onToggleReaction={onReact}
                showPicker={pickerOpen}
                onClosePicker={() => setPickerOpen(false)}
                floatPicker
                showPills={false}
              />
            </View>
          ) : null}
          <FeedEngagementRow
            reactions={reactions}
            currentUserId={currentUserId}
            onToggleReaction={onReact}
            onOpenPicker={() => setPickerOpen(true)}
            onPressReactions={() => undefined}
            onPressComment={() => undefined}
            commentCount={0}
            flat
            testID="network-welcome-engage"
          />
        </View>
      </View>
      <View style={styles.itemRule} />
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    backgroundColor: "#FFFFFF",
  },
  itemBody: {
    paddingTop: 14,
    gap: 0,
  },
  itemPad: {
    gap: 6,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 4,
  },
  alenioMark: {
    width: 36,
    height: 36,
    borderRadius: 9,
  },
  cardMeta: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minWidth: 0,
  },
  author: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: "700",
    color: colors.textPrimary,
    letterSpacing: -0.1,
  },
  verified: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#2563EB",
    alignItems: "center",
    justifyContent: "center",
  },
  verifiedCheck: {
    width: 4,
    height: 7,
    marginTop: -1,
    borderColor: "#FFFFFF",
    borderRightWidth: 1.5,
    borderBottomWidth: 1.5,
    transform: [{ rotate: "45deg" }],
  },
  time: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.textMuted,
  },
  moreBtn: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  headline: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "400",
    color: colors.textPrimary,
  },
  mediaWrap: {
    marginTop: 10,
  },
  actionsAbove: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  actions: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  actionBtn: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#D5DBE6",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  actionLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  engagePad: {
    marginTop: 8,
    paddingBottom: 8,
  },
  reactionPicker: {
    minHeight: 0,
  },
  itemRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E8ECF2",
  },
});
