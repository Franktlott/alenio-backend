import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquareText, Pencil, Plus, Trash2 } from "lucide-react-native";
import { toast } from "burnt";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
  alenioSheetStyles,
} from "@/components/AlenioBottomSheet";
import {
  createTaskNote,
  deleteTaskNote,
  fetchTaskNotes,
  taskNotesQueryKey,
  updateTaskNote,
} from "@/lib/task-notes-api";
import { invalidateTaskCaches } from "@/lib/invalidate-task-caches";
import { syncTaskNoteCount } from "@/lib/sync-task-note-count";
import type { TaskNote } from "@/lib/types";
import { UserAvatar } from "@/components/UserAvatar";
import { palette } from "@/theme";

type Props = {
  teamId: string;
  taskId: string;
  isJoint: boolean;
  isReminder?: boolean;
  currentUserId: string | null;
  canWrite: boolean;
  canModerate: boolean;
};

function formatNoteTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  if (sameDay) return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function authorName(note: TaskNote): string {
  return note.createdBy.name?.trim() || note.createdBy.email || "Team member";
}

export function TaskNotesSection({
  teamId,
  taskId,
  isJoint,
  isReminder = false,
  currentUserId,
  canWrite,
  canModerate,
}: Props) {
  const queryClient = useQueryClient();
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<TaskNote | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskNote | null>(null);
  const [draft, setDraft] = useState("");

  const notesQuery = useQuery({
    queryKey: taskNotesQueryKey(teamId, taskId),
    queryFn: () => fetchTaskNotes(teamId, taskId),
    enabled: Boolean(teamId && taskId),
    refetchInterval: 4000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!notesQuery.isSuccess || notesQuery.data == null) return;
    syncTaskNoteCount(queryClient, teamId, taskId, notesQuery.data.length);
  }, [
    notesQuery.isSuccess,
    notesQuery.data,
    queryClient,
    teamId,
    taskId,
  ]);

  const refreshNotes = () => {
    void queryClient.invalidateQueries({
      queryKey: taskNotesQueryKey(teamId, taskId),
    });
    invalidateTaskCaches(queryClient, teamId);
    void queryClient.invalidateQueries({
      queryKey: ["task", taskId, teamId],
    });
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = draft.trim();
      return editingNote
        ? updateTaskNote(teamId, taskId, editingNote.id, body)
        : createTaskNote(teamId, taskId, body);
    },
    onSuccess: () => {
      refreshNotes();
      setComposerOpen(false);
      setEditingNote(null);
      setDraft("");
    },
    onError: (error: Error) => toast({ title: error.message, preset: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (noteId: string) => deleteTaskNote(teamId, taskId, noteId),
    onSuccess: () => {
      refreshNotes();
      setDeleteTarget(null);
    },
    onError: (error: Error) => toast({ title: error.message, preset: "error" }),
  });

  const openAdd = () => {
    setEditingNote(null);
    setDraft("");
    setComposerOpen(true);
  };

  const openEdit = (note: TaskNote) => {
    setEditingNote(note);
    setDraft(note.body);
    setComposerOpen(true);
  };

  const closeComposer = () => {
    if (saveMutation.isPending) return;
    setComposerOpen(false);
    setEditingNote(null);
    setDraft("");
  };

  const notes = notesQuery.data ?? [];

  return (
    <View style={{ marginBottom: 14 }} testID="task-notes-section">
      <View
        style={{
          marginBottom: 8,
          paddingHorizontal: 2,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text
            style={{
              fontSize: 11,
              fontWeight: "700",
              color: palette.inkSecondary,
              letterSpacing: 0.5,
              textTransform: "uppercase",
            }}
          >
            {isJoint ? "Team notes" : "Notes"}
            {notes.length > 0 ? ` · ${notes.length}` : ""}
          </Text>
        </View>
        {canWrite ? (
          <Pressable
            onPress={openAdd}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4 }}
            accessibilityRole="button"
            testID="add-task-note-button"
            hitSlop={8}
          >
            <Plus size={13} color="#5C5870" strokeWidth={2.5} />
            <Text style={{ fontSize: 13, fontWeight: "700", color: "#5C5870" }}>
              Add note
            </Text>
          </Pressable>
        ) : null}
      </View>

      {notesQuery.isLoading ? (
        <View testID="task-notes-loading">
          <AlenioSheetCard tint="slate" style={{ paddingVertical: 20, alignItems: "center" }}>
            <ActivityIndicator size="small" color="#5C5870" />
          </AlenioSheetCard>
        </View>
      ) : notesQuery.isError ? (
        <Pressable
          onPress={() => notesQuery.refetch()}
          className="rounded-xl border border-red-100 bg-red-50 px-3 py-3"
          testID="task-notes-error"
        >
          <Text className="text-xs text-red-600">
            Notes could not load
            {notesQuery.error instanceof Error ? `: ${notesQuery.error.message}` : "."} Tap to try again.
          </Text>
        </Pressable>
      ) : notes.length === 0 ? (
        <View testID="task-notes-empty">
          <AlenioSheetCard tint="slate" style={{ alignItems: "center", paddingVertical: 18 }}>
          <View
            style={{
              width: 36,
              height: 36,
              marginBottom: 8,
              borderRadius: 11,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#F0EFF3",
            }}
          >
            <MessageSquareText size={17} color="#5C5870" strokeWidth={2} />
          </View>
            <Text style={{ fontSize: 13, fontWeight: "700", color: palette.ink }}>
              No notes yet
            </Text>
            <Text
              style={{
                marginTop: 4,
                fontSize: 12,
                color: palette.inkMuted,
                textAlign: "center",
                lineHeight: 17,
              }}
            >
              {canWrite
                ? isReminder
                  ? "Add context or anything you want to remember."
                  : isJoint
                    ? "Share an update with everyone assigned to this task."
                    : "Add context, progress, or a handoff note."
                : "No notes have been added."}
            </Text>
          </AlenioSheetCard>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {notes.map((note) => {
            const canManage = canModerate || note.createdById === currentUserId;
            const name = authorName(note);
            return (
              <View key={note.id} testID={`task-note-${note.id}`}>
                <AlenioSheetCard tint="slate" compact>
                  <View className="mb-2 flex-row items-center" style={{ gap: 10 }}>
                    <UserAvatar
                      user={note.createdBy}
                      size={28}
                      radius={14}
                      backgroundColor="#4F46E5"
                      textColor="#FFFFFF"
                      fontSize={11}
                    />
                    <View className="min-w-0 flex-1">
                      <Text className="text-xs font-semibold text-slate-800" numberOfLines={1}>
                        {name}
                        {note.createdById === currentUserId ? " (you)" : ""}
                      </Text>
                      <Text className="text-[10px] text-slate-400">
                        {formatNoteTime(note.createdAt)}
                        {note.updatedAt !== note.createdAt ? " · edited" : ""}
                      </Text>
                    </View>
                    {canManage ? (
                      <View className="flex-row" style={{ gap: 4 }}>
                        <Pressable
                          onPress={() => openEdit(note)}
                          className="h-7 w-7 items-center justify-center rounded-full bg-white"
                          accessibilityRole="button"
                          accessibilityLabel="Edit note"
                          testID={`edit-task-note-${note.id}`}
                        >
                          <Pencil size={13} color="#64748B" />
                        </Pressable>
                        <Pressable
                          onPress={() => setDeleteTarget(note)}
                          className="h-7 w-7 items-center justify-center rounded-full bg-white"
                          accessibilityRole="button"
                          accessibilityLabel="Delete note"
                          testID={`delete-task-note-${note.id}`}
                        >
                          <Trash2 size={13} color="#EF4444" />
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                  <Text className="text-sm leading-5 text-slate-700">{note.body}</Text>
                </AlenioSheetCard>
              </View>
            );
          })}
        </View>
      )}

      <AlenioBottomSheet
        visible={composerOpen}
        title={editingNote ? "Edit task note" : isJoint ? "Add team note" : "Add task note"}
        subtitle={isJoint ? "Everyone assigned to this task can see this note." : "Keep task context and progress in one place."}
        onClose={closeComposer}
        showCloseButton
        testID="task-note-composer"
        footer={
          <View style={{ gap: 6 }}>
            <Pressable
              onPress={() => saveMutation.mutate()}
              disabled={!draft.trim() || saveMutation.isPending}
              style={[
                alenioSheetStyles.primaryButton,
                !draft.trim() || saveMutation.isPending ? alenioSheetStyles.primaryButtonDisabled : null,
              ]}
              testID="save-task-note-button"
            >
              {saveMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={alenioSheetStyles.primaryButtonText}>
                  {editingNote ? "Save changes" : "Add note"}
                </Text>
              )}
            </Pressable>
          </View>
        }
      >
        <Text style={alenioSheetStyles.fieldLabel}>Note</Text>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Share an update, blocker, or handoff..."
          placeholderTextColor="#94A3B8"
          multiline
          maxLength={5000}
          textAlignVertical="top"
          style={[alenioSheetStyles.fieldInput, { minHeight: 110, paddingTop: 10 }]}
          autoFocus
          testID="task-note-input"
        />
        <Text className="text-right text-[10px] text-slate-400">{draft.length}/5000</Text>
      </AlenioBottomSheet>

      <AlenioBottomSheet
        visible={deleteTarget !== null}
        title="Delete task note?"
        subtitle="This cannot be undone."
        onClose={() => {
          if (!deleteMutation.isPending) setDeleteTarget(null);
        }}
        compact
        showCloseButton
        testID="delete-task-note-confirmation"
        footer={
          <View style={{ gap: 6 }}>
            <Pressable
              onPress={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              disabled={deleteMutation.isPending}
              className="min-h-11 items-center justify-center rounded-xl bg-red-500"
              testID="confirm-delete-task-note-button"
            >
              {deleteMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text className="text-sm font-bold text-white">Delete note</Text>
              )}
            </Pressable>
          </View>
        }
      >
        <Text className="text-sm leading-5 text-slate-600" numberOfLines={4}>
          {deleteTarget?.body ?? ""}
        </Text>
      </AlenioBottomSheet>
    </View>
  );
}
