import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { ArrowRight, Heart, MessageCircle, Star, Users } from "lucide-react-native";
import { FrontlineNetworkArt } from "@/components/people/FrontlineNetworkArt";
import { PersonalFeedComposeBar } from "@/components/people/PersonalFeedComposeBar";
import { UserAvatar } from "@/components/UserAvatar";
import { Button, IconTile, tintInk } from "@/components/ui";
import { colors } from "@/theme";

type Props = {
  onFindPeople?: () => void;
  onReviewRequests?: () => void;
  hasConnections?: boolean;
  currentUserName?: string;
  currentUserImage?: string | null;
};

const BENEFITS = [
  { label: "Share updates", Icon: MessageCircle },
  { label: "Give recognition", Icon: Star },
  { label: "Build connections", Icon: Users },
];

function createPost() {
  router.push({ pathname: "/create-post", params: { scope: "network" } });
}

export function PersonalFeedShell({
  onFindPeople,
  onReviewRequests,
  hasConnections,
  currentUserName = "You",
  currentUserImage = null,
}: Props) {
  const welcome = onReviewRequests
    ? {
        title: "Your network is growing.",
        body: "See who wants to connect, or check the requests you’ve sent.",
        action: "Review requests",
        onPress: onReviewRequests,
        testID: "personal-feed-review-requests",
      }
    : hasConnections || !onFindPeople
      ? {
          title: "Start the conversation.",
          body: "Share a shift win, give a shout-out, or pass along a tip to your coworkers.",
          action: "Create a post",
          onPress: createPost,
          testID: "personal-feed-empty-compose",
        }
      : {
          title: hasConnections === false ? "Your network starts here." : "Build your feed.",
          body: "Find coworkers, share what works, and celebrate a great shift.",
          action: "Explore your network",
          onPress: onFindPeople,
          testID: "personal-feed-find-people",
        };

  return (
    <View style={styles.wrap} testID="personal-feed-shell">
      <PersonalFeedComposeBar
        currentUserName={currentUserName}
        currentUserImage={currentUserImage}
        embedded
        testID="personal-feed-compose-empty"
      />
      <View
        testID="personal-feed-create-post"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.hiddenHook}
      />

      <View style={styles.empty} testID="personal-feed-empty">
        <LinearGradient
          pointerEvents="none"
          colors={["#F9F7FE", "#F0E8FF", "#FAF8FD"]}
          locations={[0, 0.38, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.intro}>
          <IconTile tint="lavender" size={40} style={styles.introIcon}>
            <Users size={19} color={tintInk("lavender")} strokeWidth={2.1} />
          </IconTile>
          <View style={styles.introCopy}>
            <Text accessibilityRole="header" style={styles.title}>
              {welcome.title}
            </Text>
            <Text style={styles.body}>{welcome.body}</Text>
          </View>
        </View>

        <FrontlineNetworkArt />
        <Button
          variant="primary"
          size="md"
          fullWidth
          label={welcome.action}
          iconRight={<ArrowRight size={16} color="#FFFFFF" strokeWidth={2.3} />}
          onPress={welcome.onPress}
          testID={welcome.testID}
          style={styles.action}
        />
        <View style={styles.benefits}>
          {BENEFITS.map(({ label, Icon }) => (
            <View key={label} style={styles.benefit}>
              <Icon size={17} color={tintInk("lavender")} strokeWidth={2.1} />
              <Text style={styles.benefitLabel}>{label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.preview} testID="personal-feed-preview">
        <Text style={styles.previewLabel}>Example post</Text>
        <View style={styles.postHeader}>
          <UserAvatar
            user={{ name: "Jordan Lee" }}
            size={36}
            radius={18}
            fontSize={13}
          />
          <View style={styles.postIdentity}>
            <Text style={styles.author}>Jordan Lee</Text>
            <Text style={styles.postMeta}>Recognition</Text>
          </View>
        </View>
        <Text style={styles.postBody}>
          Shout-out to Maya for helping the new crew through their first close.
          You made the handoff feel easy.
        </Text>
        <View style={styles.engagement}>
          <View style={styles.engagementItem}>
            <Heart size={14} color={colors.textSecondary} />
            <Text style={styles.postMeta}>4 reactions</Text>
          </View>
          <View style={styles.engagementItem}>
            <MessageCircle size={14} color={colors.textSecondary} />
            <Text style={styles.postMeta}>2 comments</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingTop: 8,
    paddingHorizontal: 4,
    paddingBottom: 24,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  hiddenHook: {
    width: 0,
    height: 0,
    overflow: "hidden",
  },
  empty: {
    marginTop: 14,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#E8DFF5",
    borderRadius: 16,
    backgroundColor: "#FAF7FF",
    overflow: "hidden",
  },
  intro: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  introIcon: { borderRadius: 12 },
  introCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  title: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: "800",
    letterSpacing: -0.3,
    color: colors.textPrimary,
  },
  body: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  preview: {
    marginTop: 12,
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  previewLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textSecondary,
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  postIdentity: { flex: 1, minWidth: 0, gap: 2 },
  author: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  postMeta: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  postBody: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  engagement: {
    borderTopColor: colors.borderStrong,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  engagementItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  action: {
    backgroundColor: "#542297",
    elevation: 0,
    shadowOpacity: 0,
  },
  benefits: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E8DFF5",
    paddingTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 6,
  },
  benefit: {
    flexGrow: 1,
    flexBasis: 72,
    alignItems: "center",
    gap: 4,
  },
  benefitLabel: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    color: colors.textPrimary,
    textAlign: "center",
  },
});
