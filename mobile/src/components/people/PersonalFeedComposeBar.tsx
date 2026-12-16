import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  BarChart3,
  Image as ImageIcon,
  Video,
} from "lucide-react-native";
import { UserAvatar } from "@/components/UserAvatar";

type Props = {
  currentUserName?: string;
  currentUserImage?: string | null;
  /** Longer placeholder on the Network tab. */
  embedded?: boolean;
  testID?: string;
};

function openCreatePost(attach?: boolean) {
  router.push({
    pathname: "/create-post",
    params: {
      scope: "network",
      ...(attach ? { attach: "1" } : {}),
    },
  });
}

/**
 * Network composer — matches Connections search chrome: white field, light border.
 */
export function PersonalFeedComposeBar({
  currentUserName = "You",
  currentUserImage = null,
  embedded = false,
  testID = "personal-feed-compose",
}: Props) {
  return (
    <View style={styles.row} testID={testID}>
      <UserAvatar
        user={{
          name: currentUserName,
          image: currentUserImage,
        }}
        size={36}
        radius={18}
        backgroundColor="#F1F5F9"
        textColor="#334155"
        fontSize={13}
        workplaceConnected={false}
      />

      <View style={styles.field}>
        <Pressable
          onPress={() => openCreatePost()}
          style={styles.prompt}
          accessibilityRole="button"
          accessibilityLabel="Share an update"
        >
          <Text style={styles.placeholder} numberOfLines={1}>
            {embedded
              ? "Share an update, recognition, or idea..."
              : "Share an update, recognition, or idea…"}
          </Text>
        </Pressable>
        <View style={styles.tools}>
          <Pressable
            onPress={() => openCreatePost(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Add a photo"
            testID="personal-feed-compose-photo"
            style={({ pressed }) => [
              styles.tool,
              pressed ? styles.toolPressed : null,
            ]}
          >
            <ImageIcon size={16} color="#8A96A8" strokeWidth={2.1} />
          </Pressable>
          <Pressable
            onPress={() => openCreatePost(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Add a video"
            testID="personal-feed-compose-video"
            style={({ pressed }) => [
              styles.tool,
              pressed ? styles.toolPressed : null,
            ]}
          >
            <Video size={16} color="#8A96A8" strokeWidth={2.1} />
          </Pressable>
          <Pressable
            onPress={() => openCreatePost()}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Start a structured update"
            testID="personal-feed-compose-insight"
            style={({ pressed }) => [
              styles.tool,
              pressed ? styles.toolPressed : null,
            ]}
          >
            <BarChart3 size={16} color="#8A96A8" strokeWidth={2.1} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    width: "100%",
  },
  field: {
    flex: 1,
    minWidth: 0,
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 11,
    paddingRight: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#EEF2F6",
    backgroundColor: "#FFFFFF",
  },
  prompt: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    paddingRight: 8,
  },
  placeholder: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "400",
    color: "#8A96A8",
  },
  tools: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  tool: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  toolPressed: {
    opacity: 0.45,
  },
});
