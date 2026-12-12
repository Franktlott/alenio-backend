import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  Clock3,
  CreditCard,
  ExternalLink,
  ImagePlus,
  Layers,
  Lock,
  Pencil,
  ShieldCheck,
  Target,
  Users,
  X,
} from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import { toast } from "burnt";
import { api, ApiError } from "@/lib/api/api";
import { uploadFile } from "@/lib/upload";
import { pickWorkspaceCoverPhoto } from "@/lib/workspace-cover";
import type { PickedFile } from "@/lib/file-picker";
import { useSession } from "@/lib/auth/use-session";
import { useTeamStore } from "@/lib/state/team-store";
import type { Team } from "@/lib/types";
import {
  WorkspaceTeamAvatar,
  formatTeamRole,
} from "@/components/WorkspaceTeamUI";
import { UserAvatar } from "@/components/UserAvatar";
import { palette, tints } from "@/theme";
import {
  refreshTeamSubscription,
  useWorkspaceAccess,
} from "@/lib/workspace-access";
import { workspaceManagementCapabilities } from "@/lib/workspace-management";
import {
  AlenioBottomSheet,
  alenioSheetStyles,
} from "@/components/AlenioBottomSheet";
import { WorkspacePhotoDialog } from "@/components/workspace/WorkspacePhotoDialog";
import { BillingPortalWebViewModal } from "@/components/BillingPortalWebViewModal";
import {
  AlenioList,
  AlenioListRow,
  AppText,
  Button,
  Card,
  IconTile,
  SectionHeader,
  tintInk,
} from "@/components/ui";
import { postBillingPortal } from "@/lib/account-hub-api";
import { isPlayCheckoutCanceled } from "@/lib/play-external-links";
import { formatTimeZoneLabel, resolveTimeZone } from "@/lib/timezone";
import { formatWorkspaceWeekStartsOnLabel } from "@/lib/workspace-week-start";

type JoinRequestItem = {
  id: string;
  status: string;
  user: { id: string; name: string; email: string; image: string | null };
};

function workspacePlanLabel(plan: string) {
  const normalized = plan.trim().toLowerCase();
  if (normalized === "operations") return "Operations";
  if (normalized === "pro" || normalized === "team") return "Pro";
  return "Free";
}

function shortDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function WorkspaceSettingsScreen() {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const params = useLocalSearchParams<{ teamId?: string }>();
  const activeTeamId = useTeamStore((state) => state.activeTeamId);

  const teamId =
    (typeof params.teamId === "string" && params.teamId) || activeTeamId || "";
  const { access, data: subscription } = useWorkspaceAccess(teamId);
  const hasBillingProfile = subscription?.hasStripeCustomer === true;

  useFocusEffect(
    useCallback(() => {
      if (!teamId) return;
      void refreshTeamSubscription(queryClient, teamId);
    }, [queryClient, teamId]),
  );

  const [name, setName] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [billingUrl, setBillingUrl] = useState<string | null>(null);
  const [nameEditorOpen, setNameEditorOpen] = useState(false);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const [paidFeatureCallout, setPaidFeatureCallout] = useState<
    "standards" | null
  >(null);

  const { data: teams = [] } = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<Team[]>("/api/teams"),
    enabled: Boolean(session?.user),
  });

  const { data: team, isLoading } = useQuery({
    queryKey: ["team", teamId],
    queryFn: () => api.get<Team>(`/api/teams/${teamId}`),
    enabled: Boolean(teamId),
  });

  const role = (
    team?.role ??
    teams.find((candidate) => candidate.id === teamId)?.role ??
    ""
  ).toLowerCase();
  const capabilities = workspaceManagementCapabilities(role);
  const isOwner = capabilities.canDelete;
  const isLeader = capabilities.canManageMembers;
  /** Roster / invites / write-gated tools — locked when the plan is read-only. */
  const canManage = isLeader && access.canWrite;
  /** Name + photo stay editable for owners/leaders even on a locked plan. */
  const canEditIdentity = isLeader;
  const hasPaidWorkspaceFeatures = access.features.team && access.canWrite;
  const memberCount = team?._count?.members ?? team?.members?.length;
  const planLabel = workspacePlanLabel(access.plan);
  const planPeriodDate = shortDate(access.currentPeriodEnd);
  const trialDaysLeft =
    access.status === "trialing" && access.remainingDays != null
      ? access.remainingDays
      : null;
  const isCanceling = access.cancelAtPeriodEnd === true;
  const planInfo =
    access.status === "trialing"
      ? trialDaysLeft == null
        ? "Trial active"
        : `${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} left in trial`
      : !access.canWrite
        ? "Read-only workspace access"
        : isCanceling && planPeriodDate
          ? `Cancels ${planPeriodDate}`
          : isCanceling
            ? "Canceling at period end"
            : planPeriodDate
              ? `Renews ${planPeriodDate}`
              : "Active workspace access";
  const billingSubtitle = `${planLabel} · ${planInfo}`;

  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace("/(app)/execute");

  const { data: joinRequests = [] } = useQuery({
    queryKey: ["join-requests", teamId],
    queryFn: () =>
      api.get<JoinRequestItem[]>(`/api/teams/${teamId}/join-requests`),
    enabled: Boolean(teamId && canManage),
  });

  useEffect(() => {
    if (!team) return;
    setName(team.name);
    setImage(team.image ?? null);
    setNameEditorOpen(false);
  }, [team]);

  const openChoosePlan = useCallback(() => {
    if (!teamId) return;
    router.push({
      pathname: "/choose-plan",
      params: { teamId },
    });
  }, [teamId]);

  const billingMutation = useMutation({
    mutationFn: async () => {
      if (!teamId) throw new Error("Missing workspace");
      return postBillingPortal(teamId);
    },
    onSuccess: (result) => {
      if (!result.url) {
        toast({
          title: "Billing portal unavailable",
          message: "Try again in a moment.",
          preset: "error",
        });
        return;
      }
      setBillingUrl(result.url);
    },
    onError: (error) => {
      if (isPlayCheckoutCanceled(error)) return;
      const code =
        error instanceof ApiError ? error.body?.error?.code : undefined;
      const message = error instanceof Error ? error.message : "";
      if (
        code === "NO_CUSTOMER" ||
        message.toLowerCase().includes("billing profile")
      ) {
        toast({
          title: "Set up billing first",
          message: "Choose a plan to add a payment method.",
          preset: "none",
        });
        openChoosePlan();
        return;
      }
      toast({
        title: "Couldn’t open billing",
        message: message || "Try again.",
        preset: "error",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: {
      name?: string;
      image?: string | null;
    }) =>
      api.patch<Team>(`/api/teams/${teamId}`, data),
    onSuccess: (updated, changes) => {
      if (changes.image !== undefined) setImage(updated.image ?? null);
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      void queryClient.invalidateQueries({ queryKey: ["team", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["dms"] });
      setNameEditorOpen(false);
      toast({ title: "Workspace updated", preset: "done" });
    },
    onError: () => {
      setImage(team?.image ?? null);
      toast({ title: "Failed to update workspace", preset: "error" });
    },
  });
  const photoBusy = uploadingImage || (updateMutation.isPending && updateMutation.variables?.image !== undefined);

  const coverMutation = useMutation({
    mutationFn: async ({ workspaceId, photo }: { workspaceId: string; photo: PickedFile | null }) => {
      // Cover photos use their own upload, separate from workspace avatars.
      const coverImage = photo ? (await uploadFile(photo.uri, photo.filename, photo.mimeType)).url : null;
      return api.patch<Team>(`/api/teams/${workspaceId}`, { coverImage });
    },
    onSuccess: async (updated) => {
      const teamKey = ["team", updated.id];
      await Promise.all([
        queryClient.cancelQueries({ queryKey: teamKey, exact: true }),
        queryClient.cancelQueries({ queryKey: ["teams"], exact: true }),
      ]);
      queryClient.setQueryData<Team>(teamKey, (previous) =>
        previous ? { ...previous, coverImage: updated.coverImage } : previous,
      );
      queryClient.setQueryData<Team[]>(["teams"], (previous) =>
        previous?.map((row) => row.id === updated.id ? { ...row, coverImage: updated.coverImage } : row),
      );
      void queryClient.invalidateQueries({ queryKey: teamKey });
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      toast({ title: updated.coverImage ? "Workspace cover updated" : "Alenio Signature Cover restored", preset: "done" });
    },
    onError: (error) => {
      toast({ title: "Couldn’t save the workspace cover", message: error instanceof Error ? error.message : undefined, preset: "error" });
    },
  });

  const chooseCover = async () => {
    if (!canManage || !teamId || coverMutation.isPending) return;
    try {
      const photo = await pickWorkspaceCoverPhoto();
      if (photo) coverMutation.mutate({ workspaceId: teamId, photo });
    } catch (error) {
      toast({ title: "Couldn’t open that cover photo", message: error instanceof Error ? error.message : undefined, preset: "error" });
    }
  };

  const approveMutation = useMutation({
    mutationFn: (requestId: string) =>
      api.post(`/api/teams/${teamId}/join-requests/${requestId}/approve`, {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["join-requests", teamId],
      });
      void queryClient.invalidateQueries({ queryKey: ["team", teamId] });
      toast({ title: "Request approved", preset: "done" });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (requestId: string) =>
      api.post(`/api/teams/${teamId}/join-requests/${requestId}/reject`, {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["join-requests", teamId],
      });
      toast({ title: "Request declined", preset: "done" });
    },
  });

  const choosePhotoFromLibrary = async () => {
    if (!canEditIdentity || !teamId) return;
    setUploadingImage(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled || !result.assets[0]) return;
      const uploaded = await uploadFile(
        result.assets[0].uri,
        "team-photo.jpg",
        "image/jpeg",
        { purpose: "team", teamId },
      );
      updateMutation.mutate({ image: uploaded.url });
    } catch (error) {
      toast({
        title: "Failed to upload photo",
        message: error instanceof Error ? error.message : "Upload failed",
        preset: "error",
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const removePhoto = () => {
    if (!canEditIdentity || !teamId) return;
    updateMutation.mutate({ image: null });
  };

  const pickPhoto = () => {
    if (!canEditIdentity || !teamId || photoBusy) return;
    setPhotoPickerOpen(true);
  };

  const closePhotoPicker = () => setPhotoPickerOpen(false);

  const saveName = () => {
    if (!canEditIdentity || !name.trim() || name.trim() === team?.name) return;
    updateMutation.mutate({ name: name.trim() });
  };

  if (!teamId) {
    return (
      <AlenioBottomSheet
        asScreen
        title="Workspace Settings"
        subtitle="Manage people, tools, and billing"
        onClose={goBack}
        showCloseButton
        scrollEnabled={false}
        testID="workspace-settings-screen"
        footer={
          <TouchableOpacity
            onPress={goBack}
            style={alenioSheetStyles.cancelButton}
            testID="workspace-settings-back"
          >
            <Text style={alenioSheetStyles.cancelButtonText}>Go back</Text>
          </TouchableOpacity>
        }
      >
        <View style={styles.centered}>
          <AppText variant="body" color={palette.inkMuted}>
            No workspace selected
          </AppText>
        </View>
      </AlenioBottomSheet>
    );
  }

  const closeNameEditor = () => {
    setName(team?.name ?? "");
    setNameEditorOpen(false);
  };

  const hasWorkspacePhoto = Boolean(image?.trim());

  const nestedOverlay = nameEditorOpen ? (
    <Pressable style={StyleSheet.absoluteFill} onPress={closeNameEditor}>
      <View style={styles.overlayBackdrop}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={styles.overlayCard}
          testID="workspace-name-editor"
        >
          <Text style={styles.overlayTitle}>Edit workspace name</Text>
          <Text style={styles.overlaySubtitle}>
            Choose the name members will see across Alenio.
          </Text>
          <AppText variant="sectionLabel" style={{ marginBottom: 6, marginTop: 14 }}>
            Workspace name
          </AppText>
          <TextInput
            style={styles.nameEditorInput}
            value={name}
            onChangeText={setName}
            placeholder="Workspace name"
            placeholderTextColor={palette.inkMuted}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={saveName}
            maxLength={80}
            testID="workspace-settings-name-input"
          />
          <View style={styles.nameEditorActions}>
            <Button
              variant="secondary"
              size="md"
              label="Cancel"
              onPress={closeNameEditor}
            />
            <Button
              variant="primary"
              size="md"
              label="Save name"
              loading={updateMutation.isPending}
              disabled={
                updateMutation.isPending ||
                !name.trim() ||
                name.trim() === team?.name
              }
              onPress={saveName}
              testID="save-workspace-name-button"
            />
          </View>
        </Pressable>
      </View>
    </Pressable>
  ) : photoPickerOpen ? (
    <WorkspacePhotoDialog
      hasPhoto={hasWorkspacePhoto}
      onClose={closePhotoPicker}
      onChoose={() => {
        closePhotoPicker();
        void choosePhotoFromLibrary();
      }}
      onRemove={() => {
        closePhotoPicker();
        removePhoto();
      }}
    />
  ) : paidFeatureCallout !== null ? (
    <Pressable
      style={StyleSheet.absoluteFill}
      onPress={() => setPaidFeatureCallout(null)}
    >
      <View style={styles.overlayBackdrop}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={styles.overlayCard}
          testID="workspace-paid-feature-callout"
        >
          <View style={styles.paidFeatureCallout}>
            <IconTile
              tint="lavender"
              size={52}
              style={{ borderRadius: 18, marginBottom: 12 }}
            >
              <Lock size={24} color={tintInk("lavender")} strokeWidth={2.2} />
            </IconTile>
            <AppText variant="sectionTitle" style={{ textAlign: "center" }}>
              Unlock Development Standards
            </AppText>
            <AppText
              variant="supporting"
              style={{ marginTop: 7, textAlign: "center", maxWidth: 310 }}
            >
              Set shared development expectations and track progress across your workspace.
            </AppText>
          </View>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            label="Got it"
            onPress={() => setPaidFeatureCallout(null)}
            style={{ marginTop: 16 }}
            testID="workspace-paid-feature-dismiss"
          />
        </Pressable>
      </View>
    </Pressable>
  ) : null;

  return (
    <>
      <AlenioBottomSheet
        asScreen
        title="Workspace Settings"
        subtitle="Manage people, tools, and billing"
        onClose={goBack}
        showCloseButton
        showScrollIndicator
        bodyHeightRatio={0.78}
        testID="workspace-settings-screen"
        overlay={nestedOverlay}
        footer={
          <TouchableOpacity
            onPress={goBack}
            style={alenioSheetStyles.cancelButton}
            testID="workspace-settings-done"
          >
            <Text style={alenioSheetStyles.cancelButtonText}>Done</Text>
          </TouchableOpacity>
        }
      >
        {isLoading || !team ? (
          <View style={styles.centered}>
            <ActivityIndicator color={palette.violet} />
          </View>
        ) : (
          <View style={styles.content}>
            <Card>
              <View style={styles.heroRow}>
                <Pressable
                  onPress={pickPhoto}
                  disabled={!canEditIdentity || photoBusy}
                  style={styles.heroPhoto}
                  accessibilityRole={canEditIdentity ? "button" : undefined}
                  accessibilityLabel={
                    canEditIdentity ? "Change workspace photo" : undefined
                  }
                  testID="workspace-settings-hero-photo"
                >
                  {photoBusy ? (
                    <View style={styles.heroPhotoLoading}>
                      <ActivityIndicator size="small" color={palette.violet} />
                    </View>
                  ) : (
                    <WorkspaceTeamAvatar
                      team={{ name: name || team.name, image }}
                      size={56}
                      radius={14}
                    />
                  )}
                  {canEditIdentity && !photoBusy ? (
                    <View
                      style={styles.heroPhotoBadge}
                      pointerEvents="none"
                      testID="workspace-settings-photo-badge"
                    >
                      <Camera size={12} color="#FFFFFF" strokeWidth={2.4} />
                    </View>
                  ) : null}
                </Pressable>
                <View style={styles.heroCopy}>
                  <AppText
                    variant="sectionTitle"
                    numberOfLines={2}
                    style={styles.heroName}
                  >
                    {team.name}
                  </AppText>
                  {team.location ? (
                    <AppText variant="supporting" numberOfLines={1}>
                      {team.location}
                    </AppText>
                  ) : null}
                  <View style={styles.heroMeta}>
                    <View style={styles.heroMetaItem}>
                      <Users
                        size={12}
                        color={palette.inkMuted}
                        strokeWidth={2.2}
                      />
                      <AppText variant="meta">
                        {memberCount ?? 0} member
                        {memberCount === 1 ? "" : "s"}
                      </AppText>
                    </View>
                    <View style={styles.heroMetaDivider} />
                    <View style={styles.heroMetaItem}>
                      <ShieldCheck
                        size={12}
                        color={palette.inkMuted}
                        strokeWidth={2.2}
                      />
                      <AppText variant="meta">
                        {formatTeamRole(team.role)}
                      </AppText>
                    </View>
                  </View>
                </View>
                {canEditIdentity ? (
                  <Pressable
                    onPress={() => {
                      setName(team.name);
                      setNameEditorOpen(true);
                    }}
                    hitSlop={8}
                    style={styles.heroEdit}
                    accessibilityRole="button"
                    accessibilityLabel="Edit workspace name"
                    testID="workspace-settings-edit-name"
                  >
                    <Pencil size={14} color={palette.violet} strokeWidth={2.3} />
                  </Pressable>
                ) : null}
              </View>
            </Card>

            {isLeader ? (
              <View style={styles.sectionBlock}>
                <SectionHeader label="Workspace cover" />
                <AlenioList>
                  <AlenioListRow
                    leading={<IconTile tint="lavender"><ImagePlus size={16} color={tintInk("lavender")} /></IconTile>}
                    title={team.coverImage?.trim() ? "Change cover" : "Upload custom cover"}
                    subtitle={team.coverImage?.trim() ? "Custom cover" : "Alenio Signature Cover"}
                    onPress={canManage && !coverMutation.isPending ? () => void chooseCover() : undefined}
                    chevron={canManage && !coverMutation.isPending}
                    trailing={coverMutation.isPending ? <ActivityIndicator size="small" color={palette.violet} /> : undefined}
                    testID="workspace-settings-upload-cover"
                  />
                  {canManage && team.coverImage?.trim() ? (
                    <AlenioListRow
                      title="Reset to Alenio Signature Cover"
                      onPress={!coverMutation.isPending ? () => coverMutation.mutate({ workspaceId: teamId, photo: null }) : undefined}
                      testID="workspace-settings-reset-cover"
                    />
                  ) : null}
                </AlenioList>
              </View>
            ) : null}

            {canManage && joinRequests.length > 0 ? (
              <View style={styles.sectionBlock}>
                <SectionHeader
                  label={`Pending requests · ${joinRequests.length}`}
                />
                <Card padded={false} style={styles.requestsCard}>
                  {joinRequests.map((request, index) => (
                    <View key={request.id}>
                      {index > 0 ? <View style={styles.rowDivider} /> : null}
                      <View style={styles.requestRow}>
                        <UserAvatar
                          user={request.user}
                          size={36}
                          radius={18}
                          backgroundColor={tints.lavender.bg}
                          textColor={tints.lavender.fg}
                          fontSize={14}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <AppText variant="rowTitle" numberOfLines={1}>
                            {request.user.name}
                          </AppText>
                          <AppText variant="supporting" numberOfLines={1}>
                            {request.user.email}
                          </AppText>
                        </View>
                        <Pressable
                          onPress={() => rejectMutation.mutate(request.id)}
                          style={styles.rejectButton}
                          accessibilityLabel="Decline request"
                        >
                          <X size={14} color="#EF4444" />
                        </Pressable>
                        <Pressable
                          onPress={() => approveMutation.mutate(request.id)}
                          style={styles.approveButton}
                          accessibilityLabel="Approve request"
                        >
                          <Check size={14} color="#16A34A" />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </Card>
              </View>
            ) : null}

            <View style={styles.sectionBlock}>
              <SectionHeader label="People & access" />
              <AlenioList>
                <AlenioListRow
                  leading={
                    <IconTile tint="lavender">
                      <ShieldCheck
                        size={16}
                        color={tintInk("lavender")}
                        strokeWidth={2.1}
                      />
                    </IconTile>
                  }
                  title="Roles & permissions"
                  subtitle="Control access and member roles"
                  onPress={
                    isLeader
                      ? () =>
                          router.push({
                            pathname: "/workspace-permissions",
                            params: { teamId },
                          })
                      : undefined
                  }
                  chevron={isLeader}
                  style={isLeader ? undefined : styles.rowDisabled}
                  testID="workspace-settings-permissions"
                />
              </AlenioList>
            </View>

            <View style={styles.sectionBlock}>
              <SectionHeader label="Workspace tools" />
              <AlenioList>
                <AlenioListRow
                  leading={
                    <IconTile tint="lavender">
                      <Target
                        size={16}
                        color={
                          hasPaidWorkspaceFeatures
                            ? tintInk("lavender")
                            : palette.inkMuted
                        }
                        strokeWidth={2.1}
                      />
                    </IconTile>
                  }
                  title="Development standards"
                  subtitle="Set expectations and track progress"
                  onPress={
                    !isOwner
                      ? undefined
                      : () => {
                          if (!hasPaidWorkspaceFeatures) {
                            setPaidFeatureCallout("standards");
                            return;
                          }
                          router.push({
                            pathname: "/workspace-standards",
                            params: { teamId },
                          });
                        }
                  }
                  chevron={isOwner && hasPaidWorkspaceFeatures}
                  trailing={
                    !hasPaidWorkspaceFeatures ? (
                      <Lock
                        size={15}
                        color={palette.inkMuted}
                        strokeWidth={2.2}
                      />
                    ) : undefined
                  }
                  style={isOwner ? undefined : styles.rowDisabled}
                  testID="workspace-settings-standards"
                />
              </AlenioList>
            </View>

            <View style={styles.sectionBlock}>
              <SectionHeader label="Workspace & billing" />
              <AlenioList>
                <AlenioListRow
                  leading={
                    <IconTile tint="lavender">
                      <CreditCard
                        size={16}
                        color={tintInk("lavender")}
                        strokeWidth={2}
                      />
                    </IconTile>
                  }
                  title="Plan & billing"
                  subtitle={billingSubtitle}
                  trailing={
                    <View style={styles.billingTrailing}>
                      {trialDaysLeft != null ? (
                        <View style={styles.trialChip}>
                          <Text style={styles.trialChipText}>
                            {trialDaysLeft} day
                            {trialDaysLeft === 1 ? "" : "s"} left
                          </Text>
                        </View>
                      ) : isCanceling ? (
                        <View style={styles.cancelingChip}>
                          <Text style={styles.cancelingChipText}>Canceling</Text>
                        </View>
                      ) : null}
                      <ChevronRight
                        size={16}
                        color={palette.inkMuted}
                        strokeWidth={2.2}
                      />
                    </View>
                  }
                  onPress={() =>
                    router.push({
                      pathname: "/choose-plan",
                      params: { teamId },
                    })
                  }
                  testID="workspace-settings-plan"
                />
                {isOwner ? (
                  <AlenioListRow
                    leading={
                      <IconTile tint="lavender">
                        <ExternalLink
                          size={16}
                          color={tintInk("lavender")}
                          strokeWidth={2.1}
                        />
                      </IconTile>
                    }
                    title="Manage billing"
                    subtitle={
                      billingMutation.isPending
                        ? "Opening billing portal…"
                        : hasBillingProfile
                          ? "Update payment method, invoices, and cancellation"
                          : "Available after you choose a plan and add payment"
                    }
                    trailing={
                      <ChevronRight
                        size={16}
                        color={palette.inkMuted}
                        strokeWidth={2.2}
                      />
                    }
                    onPress={() => {
                      if (billingMutation.isPending) return;
                      if (!hasBillingProfile) {
                        openChoosePlan();
                        return;
                      }
                      billingMutation.mutate();
                    }}
                    testID="workspace-settings-manage-billing"
                  />
                ) : null}
                <AlenioListRow
                  leading={
                    <IconTile tint="lavender">
                      <Clock3
                        size={16}
                        color={tintInk("lavender")}
                        strokeWidth={2.1}
                      />
                    </IconTile>
                  }
                  title="Workspace timezone"
                  subtitle={formatTimeZoneLabel(
                    resolveTimeZone(team.timezone),
                  )}
                  onPress={
                    isOwner && access.canWrite
                      ? () =>
                          router.push({
                            pathname: "/workspace-timezone",
                            params: { teamId },
                          })
                      : undefined
                  }
                  chevron={isOwner && access.canWrite}
                  style={
                    isOwner && access.canWrite
                      ? undefined
                      : styles.rowDisabled
                  }
                  testID="workspace-timezone-setting"
                />
                <AlenioListRow
                  leading={
                    <IconTile tint="lavender">
                      <CalendarDays
                        size={16}
                        color={tintInk("lavender")}
                        strokeWidth={2.1}
                      />
                    </IconTile>
                  }
                  title="First day of the week"
                  subtitle={formatWorkspaceWeekStartsOnLabel(team.weekStartsOn)}
                  onPress={
                    isOwner && access.canWrite
                      ? () =>
                          router.push({
                            pathname: "/workspace-week-start",
                            params: { teamId },
                          })
                      : undefined
                  }
                  chevron={isOwner && access.canWrite}
                  style={
                    isOwner && access.canWrite
                      ? undefined
                      : styles.rowDisabled
                  }
                  testID="workspace-week-start-setting"
                />
                <AlenioListRow
                  leading={
                    <IconTile tint="lavender">
                      <Layers
                        size={16}
                        color={tintInk("lavender")}
                        strokeWidth={2}
                      />
                    </IconTile>
                  }
                  title={
                    isOwner ? "Ownership & deletion" : "Leave workspace"
                  }
                  subtitle={
                    isOwner
                      ? "Transfer ownership or delete this workspace"
                      : "Remove your account from this workspace"
                  }
                  onPress={() =>
                    router.push({
                      pathname: "/workspace-advanced",
                      params: { teamId },
                    })
                  }
                  chevron
                  testID="workspace-settings-advanced"
                />
              </AlenioList>
            </View>
          </View>
        )}
      </AlenioBottomSheet>

      <BillingPortalWebViewModal
        visible={!!billingUrl}
        url={billingUrl}
        workspaceName={team?.name}
        onClose={() => {
          setBillingUrl(null);
          void refreshTeamSubscription(queryClient, teamId, {
            poll: true,
            previous: subscription ?? null,
          });
        }}
        onFlowComplete={(result) => {
          if (result === "success") {
            toast({ title: "Billing updated", preset: "done" });
          }
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  centered: {
    paddingVertical: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    gap: 12,
    paddingBottom: 4,
  },
  overlayBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  overlayCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 16,
  },
  overlayTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "700",
    color: "#0F172A",
    letterSpacing: -0.2,
  },
  overlaySubtitle: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  heroPhoto: {
    position: "relative",
  },
  heroPhotoBadge: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: palette.violet,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  heroPhotoLoading: {
    width: 56,
    height: 56,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tints.lavender.bg,
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroName: {
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  heroMeta: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  heroMetaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  heroMetaDivider: {
    width: 1,
    height: 12,
    backgroundColor: palette.rowDivider,
  },
  heroEdit: {
    width: 34,
    height: 34,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "rgba(109, 40, 217, 0.16)",
    backgroundColor: "#FFFFFF",
  },
  sectionBlock: {
    gap: 0,
  },
  requestsCard: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  requestRow: {
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 46,
    backgroundColor: palette.rowDivider,
  },
  rejectButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FEE2E2",
  },
  approveButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#DCFCE7",
  },
  rowDisabled: {
    opacity: 0.45,
  },
  billingTrailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  trialChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: tints.lavender.bg,
  },
  trialChipText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
    color: palette.violet,
  },
  cancelingChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#FEF3C7",
  },
  cancelingChipText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
    color: "#B45309",
  },
  nameEditorInput: {
    height: 46,
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E4E0EF",
    backgroundColor: "#FFFFFF",
    fontSize: 15,
    color: palette.ink,
  },
  nameEditorActions: {
    width: "100%",
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
  },
  paidFeatureCallout: {
    alignItems: "center",
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 2,
  },
});
