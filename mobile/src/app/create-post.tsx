import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Images, Users, X } from "lucide-react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/api";
import { pickMedia, type PickedFile } from "@/lib/file-picker";
import { uploadFile } from "@/lib/upload";
import { SafeKeyboardAvoidingView } from "@/lib/safe-keyboard-controller";
import { useMobileAuthReady, useSession } from "@/lib/auth/use-session";
import { UserAvatar } from "@/components/UserAvatar";
import { PostMediaAttachment } from "@/components/PostMediaAttachment";
import {
  AlenioBottomSheet,
  alenioSheetStyles,
} from "@/components/AlenioBottomSheet";
import { useStatusClusterInset } from "@/lib/adaptive-layout";
import {
  postDestinationConfirmCopy,
  postDestinationSummary,
} from "@/lib/post-audience";
import type { ConnectionsResponse } from "@/lib/types";
import { colors } from "@/theme";

const BODY_MAX = 2000;

/** Compose a post for My Network only (workspace audience removed). */
export default function CreatePostScreen() {
  const { attach, draft } = useLocalSearchParams<{
    attach?: string;
    draft?: string;
    /** Ignored — posts always go to My Network. */
    teamId?: string;
    scope?: string;
  }>();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const { data: authReady } = useMobileAuthReady();
  const me = authReady?.me ?? session?.user;

  const connectionsQuery = useQuery({
    queryKey: ["connections"],
    queryFn: () => api.get<ConnectionsResponse>("/api/connections"),
    staleTime: 60_000,
  });
  const networkCount = connectionsQuery.data?.accepted.length ?? null;

  const [body, setBody] = useState(draft ?? "");
  const [media, setMedia] = useState<PickedFile | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);

  const destination = postDestinationSummary({ kind: "network" }, networkCount);
  const confirmCopy = postDestinationConfirmCopy(
    { kind: "network" },
    networkCount,
  );

  const postMutation = useMutation({
    mutationFn: async () => {
      let imageUrl: string | undefined;
      let imageWidth: number | undefined;
      let imageHeight: number | undefined;

      const mediaType = media?.mimeType.startsWith("video/")
        ? ("video" as const)
        : ("image" as const);

      if (media) {
        const uploaded = await uploadFile(
          media.uri,
          media.filename,
          media.mimeType,
          { purpose: "user_post" },
        );
        imageUrl = uploaded.url;
        if (mediaType === "image" && size) {
          imageWidth = Math.round(size.width);
          imageHeight = Math.round(size.height);
        }
      }

      return api.post("/api/network-updates", {
        body: body.trim() || undefined,
        imageUrl,
        imageWidth,
        imageHeight,
        mediaType: imageUrl ? mediaType : undefined,
      });
    },
    onSuccess: async () => {
      setConfirmOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["personal-feed"] }),
        queryClient.invalidateQueries({ queryKey: ["network-updates"] }),
      ]);
      router.back();
    },
    onError: (error) => {
      Alert.alert(
        "Post not shared",
        error instanceof Error ? error.message : "Try again in a moment.",
      );
    },
  });

  const onAttach = async () => {
    try {
      const picked = await pickMedia();
      if (!picked) return;
      setMedia(picked);
      const measured = picked.mimeType.startsWith("image/")
        ? await Image.getSize(picked.uri).catch(() => null)
        : null;
      setSize(
        measured?.width && measured?.height
          ? { width: measured.width, height: measured.height }
          : null,
      );
    } catch (error) {
      Alert.alert(
        "Couldn't add that media",
        error instanceof Error ? error.message : "Try another photo or video.",
      );
    }
  };

  const mediaRequested = useRef(false);
  useEffect(() => {
    if (attach !== "1" || mediaRequested.current) return;
    mediaRequested.current = true;
    void onAttach();
  }, [attach]);

  const canPost =
    (!!body.trim() || !!media) && !postMutation.isPending;
  const cluster = useStatusClusterInset({ fullScreen: true });

  return (
    <SafeAreaView
      style={[
        styles.page,
        { paddingLeft: cluster.left, paddingRight: cluster.right },
      ]}
      edges={["top"]}
    >
      <View style={styles.navBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          testID="create-post-cancel"
        >
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
        <Text style={styles.navTitle}>New post</Text>
        <Pressable
          onPress={() => {
            if (!canPost) return;
            setConfirmOpen(true);
          }}
          disabled={!canPost}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Review post destination"
          testID="create-post-submit"
          style={[styles.postBtn, canPost ? null : styles.postBtnDisabled]}
        >
          <Text style={styles.postBtnText}>Post</Text>
        </Pressable>
      </View>

      <SafeKeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.authorRow}>
            <UserAvatar
              user={{ name: me?.name ?? "You", image: me?.image ?? null }}
              size={38}
              radius={19}
              backgroundColor="#EEF2FF"
              textColor="#4361EE"
              fontSize={15}
              workplaceConnected={false}
            />
            <View style={styles.authorMeta}>
              <Text style={styles.authorName} numberOfLines={1}>
                {me?.name ?? "You"}
              </Text>
              <View
                style={styles.destinationChip}
                testID="create-post-audience-chip"
                accessibilityLabel={`Posting to ${destination.title}`}
              >
                <Users size={13} color="#0F172A" strokeWidth={2.2} />
                <Text style={styles.destinationChipText} numberOfLines={1}>
                  {destination.title}
                </Text>
              </View>
            </View>
          </View>

          <Text style={styles.destinationHint} testID="create-post-audience-hint">
            Posting to {destination.title}
            {destination.detail ? ` · ${destination.detail}` : ""}
          </Text>

          <TextInput
            placeholder="Share an update with your network"
            placeholderTextColor="#94A3B8"
            value={body}
            onChangeText={setBody}
            multiline
            autoFocus
            maxLength={BODY_MAX}
            style={styles.input}
            testID="create-post-input"
          />

          {media ? (
            <View style={styles.photoWrap}>
              <PostMediaAttachment
                url={media.uri}
                mediaType={
                  media.mimeType.startsWith("video/") ? "video" : "image"
                }
                width={size?.width}
                height={size?.height}
                testID={
                  media.mimeType.startsWith("video/")
                    ? "create-post-video"
                    : "create-post-photo"
                }
              />
              <Pressable
                onPress={() => {
                  setMedia(null);
                  setSize(null);
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Remove media"
                testID="create-post-remove-photo"
                style={styles.removePhoto}
              >
                <X size={16} color="#FFFFFF" strokeWidth={2.4} />
              </Pressable>
            </View>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.toolbar,
            { paddingBottom: Math.max(insets.bottom, 10) + 6 },
          ]}
        >
          <Pressable
            onPress={() => {
              void onAttach();
            }}
            accessibilityRole="button"
            accessibilityLabel="Add a photo or video"
            testID="create-post-attach"
            style={styles.attach}
          >
            <Images size={21} color="#4361EE" strokeWidth={2.1} />
          </Pressable>
        </View>
      </SafeKeyboardAvoidingView>

      <AlenioBottomSheet
        visible={confirmOpen}
        title={confirmCopy.title}
        subtitle={confirmCopy.body}
        onClose={
          postMutation.isPending ? () => undefined : () => setConfirmOpen(false)
        }
        compact
        scrollEnabled={false}
        testID="create-post-confirm-sheet"
        footer={
          <>
            <Pressable
              onPress={() => postMutation.mutate()}
              disabled={postMutation.isPending}
              style={[
                alenioSheetStyles.primaryButton,
                postMutation.isPending
                  ? alenioSheetStyles.primaryButtonDisabled
                  : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Confirm and post"
              testID="create-post-confirm"
            >
              {postMutation.isPending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={alenioSheetStyles.primaryButtonText}>
                  Post to {destination.title}
                </Text>
              )}
            </Pressable>
            <Pressable
              onPress={() => setConfirmOpen(false)}
              disabled={postMutation.isPending}
              style={alenioSheetStyles.cancelButton}
              accessibilityRole="button"
              testID="create-post-confirm-cancel"
            >
              <Text style={alenioSheetStyles.cancelButtonText}>Cancel</Text>
            </Pressable>
          </>
        }
      >
        <View style={styles.confirmCard}>
          <Text style={styles.confirmLabel}>Destination</Text>
          <Text style={styles.confirmTitle}>{destination.title}</Text>
          <Text style={styles.confirmDetail}>{destination.detail}</Text>
        </View>
      </AlenioBottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  flex: {
    flex: 1,
    minHeight: 0,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F6",
  },
  cancel: {
    fontSize: 16,
    fontWeight: "600",
    color: "#64748B",
    minWidth: 64,
  },
  navTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 17,
    fontWeight: "700",
    color: "#0F172A",
    letterSpacing: -0.2,
  },
  postBtn: {
    minWidth: 64,
    alignItems: "flex-end",
  },
  postBtnDisabled: {
    opacity: 0.4,
  },
  postBtnText: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.brand,
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 10,
  },
  authorMeta: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  authorName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0F172A",
  },
  destinationChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#F1F5F9",
  },
  destinationChipText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0F172A",
  },
  destinationHint: {
    marginBottom: 12,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    color: "#64748B",
  },
  input: {
    minHeight: 140,
    fontSize: 17,
    lineHeight: 24,
    color: "#0F172A",
    textAlignVertical: "top",
  },
  photoWrap: {
    marginTop: 16,
    borderRadius: 16,
    overflow: "hidden",
  },
  removePhoto: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15, 23, 42, 0.55)",
  },
  toolbar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
    paddingHorizontal: 14,
    paddingTop: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  attach: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF2FF",
  },
  confirmCard: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    gap: 4,
  },
  confirmLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: "#94A3B8",
  },
  confirmTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0F172A",
  },
  confirmDetail: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    color: "#64748B",
  },
});
