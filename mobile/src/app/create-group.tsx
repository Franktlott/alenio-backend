import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Pressable,
  FlatList,
  ActivityIndicator,
  Image,
  StyleSheet,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Camera,
  Check,
  ChevronDown,
  Search,
  Users,
  X,
} from "lucide-react-native";
import { router, useLocalSearchParams } from "expo-router";
import { toast } from "burnt";
import * as ImagePicker from "expo-image-picker";
import { api } from "@/lib/api/api";
import { uploadFile } from "@/lib/upload";
import { useSession } from "@/lib/auth/use-session";
import { useTeamStore } from "@/lib/state/team-store";
import type { Conversation, GroupMemberCandidate, Team } from "@/lib/types";
import { UserAvatar } from "@/components/UserAvatar";
import {
  AlenioBottomSheet,
  alenioSheetStyles,
} from "@/components/AlenioBottomSheet";
import { AlenioList, AlenioListRow, IconTile, tintInk } from "@/components/ui";
import { palette } from "@/theme";

export default function CreateGroupScreen() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const activeTeamId = useTeamStore((s) => s.activeTeamId);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ teamId?: string }>();
  const paramTeamId = typeof params.teamId === "string" ? params.teamId : null;

  const [groupName, setGroupName] = useState("");
  const [groupPhotoUri, setGroupPhotoUri] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<GroupMemberCandidate[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(paramTeamId ?? activeTeamId ?? null);
  const [scopePickerOpen, setScopePickerOpen] = useState(false);

  useEffect(() => {
    if (paramTeamId) setSelectedTeamId(paramTeamId);
  }, [paramTeamId]);

  const { data: teams = [] } = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<Team[]>("/api/teams"),
    enabled: !!session?.user,
  });

  // `null` means a My Network group, so the default is chosen once rather than
  // continuously re-forced — otherwise picking My network would snap back to a workspace.
  const [scopeInitialized, setScopeInitialized] = useState(!!paramTeamId || !!activeTeamId);
  useEffect(() => {
    if (scopeInitialized) return;
    if (teams.length > 0 && teams[0]?.id) setSelectedTeamId(teams[0].id);
    setScopeInitialized(true);
  }, [scopeInitialized, teams]);

  const isPersonalGroup = selectedTeamId === null;

  const candidatesQuery = selectedTeamId
    ? `/api/dms/group-member-candidates?teamId=${encodeURIComponent(selectedTeamId)}${
        searchQuery.trim().length >= 2 ? `&q=${encodeURIComponent(searchQuery.trim())}` : ""
      }`
    : `/api/dms/group-member-candidates?scope=personal${
        searchQuery.trim().length >= 2 ? `&q=${encodeURIComponent(searchQuery.trim())}` : ""
      }`;

  const { data: candidates = [], isFetching: candidatesLoading } = useQuery({
    queryKey: ["group-member-candidates", selectedTeamId, searchQuery, candidatesQuery],
    queryFn: () => api.get<GroupMemberCandidate[]>(candidatesQuery),
    enabled: !!session?.user,
  });

  const createGroupMutation = useMutation({
    mutationFn: async (payload: {
      name: string;
      participantIds: string[];
      teamId?: string | null;
      imageUri?: string | null;
    }) => {
      let image: string | null = null;
      if (payload.imageUri) {
        const filename = payload.imageUri.split("/").pop() || "group-photo.jpg";
        const uploaded = await uploadFile(
          payload.imageUri,
          filename,
          "image/jpeg",
          { purpose: "group_photo" },
        );
        image = uploaded.url;
      }
      return api.post<Conversation>("/api/dms/create-group", {
        name: payload.name,
        participantIds: payload.participantIds,
        teamId: payload.teamId,
        image,
      });
    },
    onSuccess: (conv) => {
      queryClient.invalidateQueries({ queryKey: ["dms"] });
      router.replace({
        pathname: "/dm-chat",
        params: {
          conversationId: conv.id,
          recipientName: conv.name ?? "Group",
          isGroup: "true",
        },
      });
    },
    onError: (err: Error) => {
      toast({ title: err.message || "Could not create group", preset: "error" });
    },
  });

  const toggleUser = (user: GroupMemberCandidate) => {
    setSelectedUsers((prev) =>
      prev.some((u) => u.id === user.id)
        ? prev.filter((u) => u.id !== user.id)
        : [...prev, user],
    );
  };

  const isSelected = (userId: string) => selectedUsers.some((u) => u.id === userId);

  const displayUsers = useMemo(() => {
    const currentUserId = session?.user?.id ?? "";
    return candidates.filter((user) => user.id !== currentUserId);
  }, [candidates, session?.user?.id]);

  // Drop selections when workspace context changes (eligibility is workspace-scoped)
  useEffect(() => {
    setSelectedUsers([]);
  }, [selectedTeamId]);

  const canCreate = groupName.trim().length > 0 && selectedUsers.length >= 1;

  const pickGroupPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    setGroupPhotoUri(result.assets[0].uri);
  };

  const handleCreate = () => {
    if (!canCreate) return;
    createGroupMutation.mutate({
      name: groupName.trim(),
      participantIds: selectedUsers.map((u) => u.id),
      teamId: selectedTeamId,
      imageUri: groupPhotoUri,
    });
  };

  const selectedTeamName = teams.find((t) => t.id === selectedTeamId)?.name;
  const scopeTitle = isPersonalGroup
    ? "My network"
    : selectedTeamName ?? "Workspace";
  const scopeSubtitle = isPersonalGroup
    ? "Only people in My Network can be added. This group isn’t tied to a workspace."
    : `Only people in ${selectedTeamName ?? "this workspace"} can be added. Members are never auto-added.`;

  const selectScope = (teamId: string | null) => {
    setSelectedTeamId(teamId);
    setScopePickerOpen(false);
  };

  return (
    <View testID="create-group-screen" className="flex-1 bg-white dark:bg-slate-900">
      <View
        className="flex-row items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800"
        style={{ paddingTop: insets.top + 12 }}
      >
        <TouchableOpacity onPress={() => router.back()}>
          <X size={22} color="#64748B" />
        </TouchableOpacity>
        <Text className="text-base font-bold text-slate-900 dark:text-white">New Group</Text>
        <TouchableOpacity
          testID="create-group-submit"
          onPress={handleCreate}
          disabled={!canCreate || createGroupMutation.isPending}
        >
          {createGroupMutation.isPending ? (
            <ActivityIndicator size="small" color="#4361EE" />
          ) : (
            <Text
              className="text-base font-semibold"
              style={{ color: canCreate ? "#4361EE" : "#94A3B8" }}
            >
              {selectedUsers.length > 0 ? `Create (${selectedUsers.length})` : "Create"}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      <View className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <Pressable
          onPress={() => void pickGroupPhoto()}
          style={{ alignSelf: "center", alignItems: "center", marginBottom: 14 }}
          accessibilityRole="button"
          accessibilityLabel={groupPhotoUri ? "Change group photo" : "Add group photo"}
          testID="group-photo-picker"
        >
          <View
            style={{
              width: 84,
              height: 84,
              borderRadius: 42,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#EEF2FF",
              borderWidth: 1,
              borderColor: "#DDE4FF",
              overflow: "visible",
            }}
          >
            {groupPhotoUri ? (
              <Image
                source={{ uri: groupPhotoUri }}
                style={{ width: 84, height: 84, borderRadius: 42 }}
                resizeMode="cover"
              />
            ) : (
              <Users size={30} color="#4361EE" strokeWidth={2} />
            )}
            <View
              style={{
                position: "absolute",
                right: -2,
                bottom: -2,
                width: 28,
                height: 28,
                borderRadius: 14,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#4361EE",
                borderWidth: 3,
                borderColor: "#FFFFFF",
              }}
            >
              <Camera size={13} color="#FFFFFF" strokeWidth={2.4} />
            </View>
          </View>
          <Text style={{ marginTop: 7, fontSize: 12, fontWeight: "600", color: "#4361EE" }}>
            {groupPhotoUri ? "Change group photo" : "Add group photo"}
          </Text>
        </Pressable>

        <View
          className="flex-row items-center bg-slate-100 dark:bg-slate-800 rounded-2xl px-4 py-3"
          style={{ gap: 10 }}
        >
          <Users size={18} color="#94A3B8" />
          <TextInput
            testID="group-name-input"
            placeholder="Group name..."
            placeholderTextColor="#94A3B8"
            value={groupName}
            onChangeText={setGroupName}
            className="flex-1 text-base text-slate-900 dark:text-white"
            autoFocus
          />
        </View>

        {teams.length > 0 ? (
          <View style={styles.scopeBlock}>
            <Text style={styles.scopeLabel}>Audience</Text>
            <Pressable
              testID="create-group-scope-picker"
              onPress={() => setScopePickerOpen(true)}
              style={styles.scopeField}
              accessibilityRole="button"
              accessibilityLabel={`Audience ${scopeTitle}. Change audience`}
            >
              <View
                style={[
                  styles.scopeIcon,
                  {
                    backgroundColor: isPersonalGroup ? "#EEF2FF" : "#F5F3FF",
                  },
                ]}
              >
                {isPersonalGroup ? (
                  <Users size={16} color="#4361EE" strokeWidth={2.2} />
                ) : (
                  <Building2 size={16} color="#7C3AED" strokeWidth={2.2} />
                )}
              </View>
              <View style={styles.scopeCopy}>
                <Text style={styles.scopeTitle} numberOfLines={1}>
                  {scopeTitle}
                </Text>
                <Text style={styles.scopeHint} numberOfLines={2}>
                  {isPersonalGroup
                    ? "Connections in My Network"
                    : "Workspace members only"}
                </Text>
              </View>
              <ChevronDown size={18} color="#64748B" strokeWidth={2.2} />
            </Pressable>
            <Text style={styles.scopeDetail}>{scopeSubtitle}</Text>
          </View>
        ) : null}

        {selectedUsers.length > 0 ? (
          <Text
            testID="selected-people-summary"
            className="mt-2 text-sm text-slate-600 dark:text-slate-300"
            numberOfLines={2}
          >
            {selectedUsers.length} {selectedUsers.length === 1 ? "person" : "people"}:{" "}
            {selectedUsers.map((u) => u.name ?? (u.username ? `@${u.username}` : "Member")).join(", ")}
          </Text>
        ) : (
          <Text className="mt-2 text-sm text-slate-400">Select people from the list below</Text>
        )}
      </View>

      <View className="px-4 py-3">
        <View
          className="flex-row items-center bg-slate-100 dark:bg-slate-800 rounded-2xl px-4 py-2.5"
          style={{ gap: 8 }}
        >
          <Search size={16} color="#94A3B8" />
          <TextInput
            testID="user-search-input"
            placeholder={
              selectedTeamName
                ? `Search people in ${selectedTeamName}...`
                : "Search connections..."
            }
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            className="flex-1 text-sm text-slate-900 dark:text-white"
          />
          {candidatesLoading ? <ActivityIndicator size="small" color="#94A3B8" /> : null}
        </View>
      </View>

      {searchQuery.trim().length > 0 && searchQuery.trim().length < 2 ? (
        <Text className="text-center text-slate-400 text-sm py-2">
          Type at least 2 characters to search
        </Text>
      ) : null}

      <FlatList
        testID="user-list"
        data={displayUsers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          !searchQuery.trim() ? (
            <Text className="px-4 pb-2 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
              {selectedTeamName ? `People in ${selectedTeamName}` : "People in My Network"}
            </Text>
          ) : null
        }
        ListEmptyComponent={
          !candidatesLoading ? (
            <Text className="text-center text-slate-400 text-sm py-8">
              {searchQuery.trim().length >= 2
                ? "No people found"
                : isPersonalGroup
                  ? "People you’re connected with will appear here."
                  : "No teammates available yet"}
            </Text>
          ) : null
        }
        renderItem={({ item }) => {
          const selected = isSelected(item.id);
          return (
            <Pressable
              testID={`user-item-${item.id}`}
              onPress={() => toggleUser(item)}
              className="flex-row items-center px-4 py-3"
            >
              <View style={{ marginRight: 16 }}>
                <UserAvatar
                  user={item}
                  size={40}
                  radius={20}
                  backgroundColor="#6366F1"
                  textColor="#FFFFFF"
                  fontSize={14}
                />
              </View>
              <View className="flex-1">
                <Text className="font-semibold text-slate-900 dark:text-white">
                  {item.name ?? (item.username ? `@${item.username}` : "Member")}
                </Text>
                {!isPersonalGroup && item.workspaceLabel ? (
                  <Text className="text-xs text-indigo-600 dark:text-indigo-300" numberOfLines={1}>
                    {item.workspaceLabel}
                  </Text>
                ) : null}
                {item.username ? (
                  <Text className="text-xs text-slate-500" numberOfLines={1}>
                    @{item.username}
                  </Text>
                ) : null}
              </View>
              <View
                className="w-6 h-6 rounded-full border-2 items-center justify-center"
                style={{
                  backgroundColor: selected ? "#4361EE" : "transparent",
                  borderColor: selected ? "#4361EE" : "#CBD5E1",
                }}
              >
                {selected ? <Check size={14} color="white" /> : null}
              </View>
            </Pressable>
          );
        }}
      />

      <AlenioBottomSheet
        visible={scopePickerOpen}
        title="Choose audience"
        subtitle="Who this group belongs to determines who can be added."
        onClose={() => setScopePickerOpen(false)}
        compact
        scrollEnabled={teams.length > 5}
        bodyMaxHeight={teams.length > 5 ? 360 : 300}
        testID="create-group-scope-sheet"
        footer={
          <Pressable
            onPress={() => setScopePickerOpen(false)}
            style={alenioSheetStyles.cancelButton}
          >
            <Text style={alenioSheetStyles.cancelButtonText}>Cancel</Text>
          </Pressable>
        }
      >
        <View style={{ gap: 14 }}>
          <View style={{ gap: 8 }}>
            <Text style={styles.sheetSection}>My network</Text>
            <AlenioList>
              <AlenioListRow
                leading={
                  <IconTile tint="sky">
                    <Users size={15} color={tintInk("sky")} strokeWidth={2.2} />
                  </IconTile>
                }
                title="My network"
                subtitle="Only your connections"
                trailing={
                  isPersonalGroup ? (
                    <Check size={16} color="#4361EE" strokeWidth={2.6} />
                  ) : null
                }
                onPress={() => selectScope(null)}
                accessibilityLabel="My network"
                testID="create-group-workspace-personal"
              />
            </AlenioList>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.sheetSection}>Workspaces</Text>
            <AlenioList>
              {teams.map((team) => {
                const active = selectedTeamId === team.id;
                return (
                  <AlenioListRow
                    key={team.id}
                    leading={
                      <IconTile tint="lavender">
                        <Building2
                          size={15}
                          color={tintInk("lavender")}
                          strokeWidth={2.2}
                        />
                      </IconTile>
                    }
                    title={team.name}
                    subtitle="Workspace members only"
                    trailing={
                      active ? (
                        <Check size={16} color="#4361EE" strokeWidth={2.6} />
                      ) : null
                    }
                    onPress={() => selectScope(team.id)}
                    accessibilityLabel={team.name}
                    testID={`create-group-workspace-${team.id}`}
                  />
                );
              })}
            </AlenioList>
          </View>
        </View>
      </AlenioBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  scopeBlock: {
    marginTop: 14,
    gap: 8,
  },
  scopeLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: palette.inkMuted,
  },
  scopeField: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  scopeIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  scopeCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  scopeTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0F172A",
    letterSpacing: -0.2,
  },
  scopeHint: {
    fontSize: 12,
    fontWeight: "500",
    color: "#64748B",
  },
  scopeDetail: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
    color: "#94A3B8",
  },
  sheetSection: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: palette.inkMuted,
    paddingHorizontal: 2,
  },
});
