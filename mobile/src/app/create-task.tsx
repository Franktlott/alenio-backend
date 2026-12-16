import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Switch,
  Modal,
  Image,
  Alert,
  Dimensions,
  Pressable,
  ScrollView,
  Keyboard,
  Linking,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { X, Bookmark, Plus, Square, Camera, ImageIcon, Check, ChevronRight, Lock, Search, Calendar, Clock, Users, Building2, Bell, FileText, ListChecks, ClipboardList, ArrowLeft, ArrowRight, Pencil, Trash2 } from "lucide-react-native";
import { AssignedTaskKindIcon } from "@/components/schedule/ScheduleKindIcon";
import {
  pickAttachmentImage,
  pickPdf,
  takeAttachmentPhoto,
} from "@/lib/file-picker";
import { MAX_TASK_IMAGES } from "@/lib/task-attachments";
import { AttachmentFileCard } from "@/components/AttachmentFileCard";
import { MediaViewer } from "@/components/MediaViewer";
import { colors } from "@/theme";
import { api } from "@/lib/api/api";
import { uploadFile } from "@/lib/upload";
import { useSession } from "@/lib/auth/use-session";
import type { Task, TaskKind, TaskPriority, RecurrenceType, Team, TeamMember, TaskTemplate } from "@/lib/types";
import { clampRecurrenceCount, maxRecurrenceCount, recurrenceCountHint, recurrenceDurationUnit } from "@/lib/recurring-task";
import { ME_QUERY_KEY } from "@/lib/auth/me-query";
import { resolveMyTeamRole } from "@/lib/member-identity";
import { resolveTimeZone, suggestedDueClock, taskDuePayload, withDueClock } from "@/lib/timezone";
import { invalidateTaskCaches } from "@/lib/invalidate-task-caches";
import { UserAvatar } from "@/components/UserAvatar";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
  AlenioSheetOption,
} from "@/components/AlenioBottomSheet";
import { AlenioList, AlenioListRow, Button } from "@/components/ui";
import { workspaceColors } from "@/components/workspace/workspace-colors";
import { toast } from "burnt";
import { parseTaskKind, resolveTaskCreationPresentation } from "@/lib/task-kind";
import { formsApi, formsKey, type FormPublished } from "@/lib/forms";

const PRIORITIES: { label: string; value: TaskPriority; color: string }[] = [
  { label: "Low", value: "low", color: "#94A3B8" },
  { label: "Medium", value: "medium", color: "#3B82F6" },
  { label: "High", value: "high", color: "#F97316" },
  { label: "Urgent", value: "urgent", color: "#EF4444" },
];

const RECURRENCE_TYPES: { label: string; value: RecurrenceType }[] = [
  { label: "Daily", value: "daily" },
  { label: "Weekly", value: "weekly" },
  { label: "Monthly", value: "monthly" },
];

const ACCENT = workspaceColors.light.accent;
const ACCENT_SOFT = workspaceColors.light.soft;
const ACCENT_INK = workspaceColors.light.plum;
/** Shared primary-button look (matches Mark complete). */
const PRIMARY_BUTTON_STYLE = {
  backgroundColor: workspaceColors.light.accent,
  shadowOpacity: 0,
  elevation: 0,
} as const;

const formStyles = StyleSheet.create({
  section: {
    marginTop: 18,
    marginBottom: 10,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: "#94A3B8",
  },
  label: {
    marginBottom: 6,
    fontSize: 13,
    fontWeight: "600",
    color: "#1E293B",
  },
  required: {
    color: "#EF4444",
  },
  field: {
    borderWidth: 1,
    borderColor: workspaceColors.light.border,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  fieldInput: {
    fontSize: 14,
    lineHeight: 20,
    color: "#0F172A",
    minHeight: 44,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 4,
  },
  counter: {
    alignSelf: "flex-end",
    marginTop: 2,
    marginRight: 12,
    marginBottom: 8,
    fontSize: 11,
    color: "#94A3B8",
  },
  choice: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: workspaceColors.light.border,
    backgroundColor: ACCENT_SOFT,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  choiceText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: ACCENT_INK,
  },
});


type BuilderStep = "details" | "who" | "when" | "review";
const STEP_LABEL: Record<BuilderStep, string> = {
  details: "Details",
  who: "Who",
  when: "When",
  review: "Review",
};
const STEP_ICON: Record<BuilderStep, typeof FileText> = {
  details: FileText,
  who: Users,
  when: Calendar,
  review: ListChecks,
};

const builderStyles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1,
    color: ACCENT,
  },
  title: {
    marginTop: 1,
    fontSize: 21,
    fontWeight: "800",
    color: "#0F172A",
  },
  stepPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#F1F5F9",
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
  },
  stepper: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingBottom: 12,
    marginBottom: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: workspaceColors.light.border,
  },
  stepNode: {
    flex: 1,
    maxWidth: 72,
    alignItems: "center",
    gap: 5,
  },
  stepDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#94A3B8",
  },
  stepLine: {
    flex: 1,
    height: 2,
    marginTop: 17,
    marginHorizontal: -12,
    borderRadius: 1,
    backgroundColor: workspaceColors.light.border,
  },
  kindCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 84,
    paddingHorizontal: 8,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: workspaceColors.light.border,
    backgroundColor: "#FFFFFF",
  },
  kindCardSelected: {
    borderColor: ACCENT,
    backgroundColor: ACCENT_SOFT,
  },
  kindTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#1E293B",
    textAlign: "center",
  },
  kindSub: {
    marginTop: 1,
    fontSize: 10,
    lineHeight: 13,
    color: "#64748B",
    textAlign: "center",
  },
  priority: {
    flex: 1,
    height: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: workspaceColors.light.border,
    backgroundColor: "#FFFFFF",
  },
  prioritySelected: {
    borderColor: ACCENT,
    backgroundColor: ACCENT_SOFT,
  },
  rowButton: {
    minHeight: 46,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: workspaceColors.light.border,
    backgroundColor: "#FFFFFF",
  },
  rowButtonText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: "#1E293B",
  },
  card: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: workspaceColors.light.border,
    backgroundColor: "#FFFFFF",
  },
  templateCard: {
    minHeight: 52,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: workspaceColors.light.neutral,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: workspaceColors.light.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  templateCardSelected: {
    backgroundColor: ACCENT_SOFT,
    borderColor: ACCENT,
  },
  templateIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  templateTitle: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "700",
    letterSpacing: -0.1,
    color: "#0F172A",
  },
  templateMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "nowrap",
    gap: 5,
  },
  templateChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  templateChipText: {
    fontSize: 10,
    fontWeight: "700",
  },
  templateMeta: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "500",
    color: "#64748B",
  },
  templateSelectedMark: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ACCENT,
  },
  templateActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  templateActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  templatePriorityChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  templateEmpty: {
    alignItems: "center",
    paddingVertical: 4,
    gap: 4,
  },
  templateEmptyIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  templateEmptyTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0F172A",
  },
  templateEmptyBody: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "500",
    color: "#64748B",
    textAlign: "center",
  },
  avatarRemove: {
    position: "absolute",
    top: -2,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#64748B",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  avatarName: {
    marginTop: 5,
    maxWidth: 56,
    fontSize: 11.5,
    fontWeight: "600",
    color: "#334155",
  },
  summary: {
    marginTop: 4,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#F8F7FF",
    borderWidth: 1,
    borderColor: "#E4E1FD",
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: workspaceColors.light.border,
    backgroundColor: "#FFFFFF",
  },
  error: {
    marginBottom: 10,
    fontSize: 13,
    fontWeight: "600",
    color: "#DC2626",
  },
  backButton: {
    height: 52,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  primary: {
    height: 52,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
    backgroundColor: ACCENT,
  },
});

const SCREEN_HEIGHT = Dimensions.get("window").height;
const ASSIGNEE_SHEET_MAX_HEIGHT = Math.round(SCREEN_HEIGHT * 0.72);

export default function CreateTaskScreen() {
  const {
    teamId,
    prefillTitle,
    initialDueDate,
    initialAssigneeId,
    kind: routeKind,
    templateId,
    openTemplates,
  } = useLocalSearchParams<{
      teamId: string;
      prefillTitle?: string;
      initialDueDate?: string;
      initialAssigneeId?: string;
      kind?: string;
      /** Prefill from a saved task template. */
      templateId?: string;
      /** Open the saved-tasks picker on mount. */
      openTemplates?: string;
    }>();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const { height: windowHeight } = useWindowDimensions();
  const [selectedKind, setSelectedKind] = useState<TaskKind>(
    parseTaskKind(routeKind) ?? "workspace_task",
  );

  const { data: meProfile } = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: () =>
      api.get<{ id: string; email: string; timezone?: string | null }>("/api/me"),
    enabled: !!session?.user || !!teamId,
  });

  const [title, setTitle] = useState(typeof prefillTitle === "string" ? prefillTitle : "");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [completionMethod, setCompletionMethod] = useState<"standard" | "form">("standard");
  const [requiredFormId, setRequiredFormId] = useState<string | null>(null);
  const [requiredFormTitle, setRequiredFormTitle] = useState<string | null>(null);
  const [showFormPicker, setShowFormPicker] = useState(false);
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>(
    typeof initialAssigneeId === "string" && initialAssigneeId
      ? [initialAssigneeId]
      : [],
  );
  const [isRecurring, setIsRecurring] = useState(false);
  const [isJoint, setIsJoint] = useState(false);
  /** Persist this task’s fields as a reusable template on create. */
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [showSplitConfirm, setShowSplitConfirm] = useState(false);
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>("weekly");
  const [recurrenceCount, setRecurrenceCount] = useState("3");
  const [selectedDayOfWeek, setSelectedDayOfWeek] = useState<number | null>(null);
  const [selectedDayOfMonth, setSelectedDayOfMonth] = useState<number | null>(null);
  const [dueDate, setDueDate] = useState<Date | null>(() => {
    if (typeof initialDueDate === "string" && initialDueDate) {
      const [y, m, d] = initialDueDate.split("-").map(Number);
      const date = new Date(y, m - 1, d, 23, 59, 59, 0);
      return date;
    }
    const d = new Date();
    d.setHours(23, 59, 59, 0);
    return d;
  });
  const [dueHasTime, setDueHasTime] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [managingTemplate, setManagingTemplate] = useState<TaskTemplate | null>(
    null,
  );
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState(false);
  const [appliedTemplateId, setAppliedTemplateId] = useState<string | null>(
    typeof templateId === "string" && templateId.trim() ? templateId.trim() : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [subtaskTitles, setSubtaskTitles] = useState<string[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  type DraftAttachment = {
    id: string;
    uri: string;
    type: "image" | "pdf";
    filename: string;
    mimeType: string;
  };
  const [draftAttachments, setDraftAttachments] = useState<DraftAttachment[]>(
    [],
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [showPhotoOptions, setShowPhotoOptions] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const attachmentPickLockRef = useRef(false);
  const attachmentPickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const draftHasPdf = draftAttachments.some((item) => item.type === "pdf");
  const draftImageCount = draftAttachments.filter(
    (item) => item.type === "image",
  ).length;
  const canAddMorePhotos = !draftHasPdf && draftImageCount < MAX_TASK_IMAGES;
  const canAddPdf = draftAttachments.length === 0;
  const [showAssigneePicker, setShowAssigneePicker] = useState(false);
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [step, setStep] = useState(0);

  const [editingTemplate, setEditingTemplate] = useState<TaskTemplate | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPriority, setEditPriority] = useState<TaskPriority>("medium");

  const { data: team } = useQuery({
    queryKey: ["team", teamId],
    queryFn: () => api.get<Team>(`/api/teams/${teamId}`),
    enabled: !!teamId,
  });

  const members = team?.members ?? [];
  const sessionUserId = typeof session?.user?.id === "string" ? session.user.id : "";
  const { myId, myRole } = resolveMyTeamRole({
    teamRole: team?.role,
    members,
    meId: meProfile?.id,
    meEmail: meProfile?.email || (typeof session?.user?.email === "string" ? session.user.email : undefined),
    sessionUserId,
  });
  const presentation = resolveTaskCreationPresentation(myRole, selectedKind);
  const isReminder = presentation.kind === "reminder";
  const isLocation = presentation.kind === "location_task";
  const steps: BuilderStep[] = isReminder
    ? ["details", "when", "review"]
    : ["details", "who", "when", "review"];
  const stepIndex = Math.min(step, steps.length - 1);
  const currentStep = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;
  const whoStepIndex = steps.indexOf("who");
  // Member-only due-date limit only when role is explicitly member (never on a failed roster match).
  const memberDueDateLimit = myRole === "member";

  useEffect(() => {
    if (myRole && !presentation.canChooseKind && selectedKind !== "reminder") {
      setSelectedKind("reminder");
    }
  }, [myRole, presentation.canChooseKind, selectedKind]);

  const assigneeOptions = useMemo(
    () =>
      [...members].sort((a, b) =>
        (a.user.name?.trim() || a.user.email || "").localeCompare(
          b.user.name?.trim() || b.user.email || "",
          undefined,
          { sensitivity: "base" },
        ),
      ),
    [members],
  );
  const filteredAssigneeOptions = useMemo(() => {
    const query = assigneeSearch.trim().toLowerCase();
    if (!query) return assigneeOptions;
    return assigneeOptions.filter((member) =>
      [member.user.name, member.user.email]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query)),
    );
  }, [assigneeOptions, assigneeSearch]);
  const allAssigneeIds = useMemo(() => assigneeOptions.map((m) => m.userId), [assigneeOptions]);
  const selectedMembers = useMemo(
    () =>
      selectedAssignees
        .map((id) => members.find((m) => m.userId === id))
        .filter((m): m is TeamMember => Boolean(m)),
    [selectedAssignees, members],
  );
  const allAssigneesSelected =
    allAssigneeIds.length > 0 && allAssigneeIds.every((id) => selectedAssignees.includes(id));

  const { data: templates = [] } = useQuery({
    queryKey: ["templates", teamId],
    queryFn: () => api.get<TaskTemplate[]>(`/api/teams/${teamId}/templates`),
    enabled: !!teamId && !isReminder,
  });

  const formsLibrary = useQuery({
    queryKey: [...formsKey(session?.user?.id, teamId), "picker"],
    queryFn: () => formsApi.library(teamId!),
    enabled: !!teamId && !isReminder && completionMethod === "form",
  });
  const publishedForms = formsLibrary.data?.published ?? [];

  const { mutate: deleteTemplate } = useMutation({
    mutationFn: (id: string) => api.delete(`/api/teams/${teamId}/templates/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["templates", teamId] }),
  });

  const { mutate: updateTemplate, isPending: updatingTemplate } = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<TaskTemplate> }) =>
      api.patch(`/api/teams/${teamId}/templates/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["templates", teamId] });
      setEditingTemplate(null);
    },
  });

  const applyTemplate = (t: TaskTemplate) => {
    setAppliedTemplateId(t.id);
    setTitle(t.title);
    setDescription(t.description ?? "");
    setPriority(t.priority);
    if (t.attachmentUrl) {
      setDraftAttachments([
        {
          id: `template-${t.id}`,
          uri: t.attachmentUrl,
          type: "image",
          filename: "photo.jpg",
          mimeType: "image/jpeg",
        },
      ]);
    } else {
      setDraftAttachments([]);
    }
    if (t.subtasks && t.subtasks.length > 0) {
      setSubtaskTitles(t.subtasks.map((s) => s.title));
    } else {
      setSubtaskTitles([]);
    }
    if (t.isRecurring) {
      setIsRecurring(true);
      if (t.recurrenceType) setRecurrenceType(t.recurrenceType);
      if (t.recurrenceInterval) setRecurrenceCount(String(t.recurrenceInterval));
      if (t.recurrenceDaysOfWeek != null) setSelectedDayOfWeek(parseInt(t.recurrenceDaysOfWeek));
      if (t.recurrenceDayOfMonth != null) setSelectedDayOfMonth(t.recurrenceDayOfMonth);
    } else {
      setIsRecurring(false);
    }
    setIsJoint(t.isJoint ?? false);
    setError(null);
    setShowTemplatePicker(false);
  };

  const clearAppliedTemplate = () => {
    setAppliedTemplateId(null);
  };

  const appliedTemplate =
    appliedTemplateId != null
      ? (templates.find((template) => template.id === appliedTemplateId) ?? null)
      : null;

  const appliedRouteTemplateRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (isReminder) return;
    const id = typeof templateId === "string" ? templateId.trim() : "";
    if (!id || templates.length === 0) return;
    if (appliedRouteTemplateRef.current === id) return;
    const match = templates.find((template) => template.id === id);
    if (!match) return;
    appliedRouteTemplateRef.current = id;
    applyTemplate(match);
  }, [templateId, templates, isReminder]);

  useEffect(() => {
    if (isReminder) return;
    if (openTemplates !== "1") return;
    if (templates.length === 0) return;
    setShowTemplatePicker(true);
  }, [openTemplates, templates.length, isReminder]);

  const createMutation = useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      let attachmentUrl: string | undefined;
      let attachments:
        | {
            url: string;
            type: "image" | "pdf";
            name?: string;
            mimeType?: string;
          }[]
        | undefined;
      if (!isReminder && draftAttachments.length > 0) {
        setUploadingPhoto(true);
        try {
          const uploaded = [];
          for (const draft of draftAttachments) {
            const alreadyRemote =
              draft.uri.startsWith("http://") || draft.uri.startsWith("https://");
            if (alreadyRemote) {
              uploaded.push({
                url: draft.uri,
                type: draft.type,
                name: draft.filename,
                mimeType: draft.mimeType,
              });
              continue;
            }
            const file = await uploadFile(
              draft.uri,
              draft.filename,
              draft.mimeType,
              { purpose: "task_attachment" },
            );
            uploaded.push({
              url: file.url,
              type: draft.type,
              name: draft.filename,
              mimeType: draft.mimeType,
            });
          }
          attachments = uploaded;
          attachmentUrl = uploaded[0]?.url;
        } finally {
          setUploadingPhoto(false);
        }
      }
      const tasks = await api.post<Task[]>(`/api/teams/${teamId}/tasks`, {
        ...input,
        attachmentUrl,
        attachments,
      });
      // Attach subtasks to each created task
      if (!isReminder) {
        for (const task of tasks) {
          for (const subtaskTitle of subtaskTitles) {
            await api.post(`/api/teams/${teamId}/tasks/${task.id}/subtasks`, { title: subtaskTitle });
          }
        }
      }

      let templateSaved = false;
      if (!isReminder && saveAsTemplate && title.trim()) {
        const templatePriority =
          priority === "urgent" || priority === "high"
            ? "high"
            : priority === "low"
              ? "low"
              : "medium";
        await api.post(`/api/teams/${teamId}/templates`, {
          title: title.trim(),
          description: description.trim() || undefined,
          priority: templatePriority,
          attachmentUrl: attachmentUrl ?? undefined,
          subtasks:
            subtaskTitles.length > 0
              ? subtaskTitles.map((subtaskTitle, order) => ({
                  title: subtaskTitle,
                  order,
                }))
              : undefined,
          isRecurring,
          recurrenceType: isRecurring ? recurrenceType : null,
          recurrenceInterval: isRecurring
            ? clampRecurrenceCount(recurrenceCount, recurrenceType)
            : null,
          recurrenceDaysOfWeek:
            isRecurring &&
            recurrenceType === "weekly" &&
            selectedDayOfWeek !== null
              ? String(selectedDayOfWeek)
              : null,
          recurrenceDayOfMonth:
            isRecurring &&
            recurrenceType === "monthly" &&
            selectedDayOfMonth !== null
              ? selectedDayOfMonth
              : null,
          isJoint: isJoint || undefined,
        });
        templateSaved = true;
      }

      return { tasks, templateSaved };
    },
    onSuccess: (result) => {
      invalidateTaskCaches(queryClient, teamId);
      if (result.templateSaved) {
        queryClient.invalidateQueries({ queryKey: ["templates", teamId] });
      }
      toast({
        title: result.templateSaved ? "Task created & saved" : "Task created",
        message: isReminder
          ? "Only you can see it. It won’t fill Stars."
          : isLocation
            ? "Anyone in the workspace can complete it. It won’t fill Stars."
            : result.templateSaved
              ? "Added to Saved templates for next time."
              : "Your workspace task is ready.",
        preset: "done",
      });
      router.back();
    },
    onError: () =>
      setError("Failed to create task. Please try again."),
  });

  const confirmCreate = (assigneeIds: string[] = selectedAssignees) => {
    setShowSplitConfirm(false);
    createMutation.mutate({
      kind: presentation.kind,
      title: title.trim(),
      description: description.trim() || undefined,
      status: "todo",
      priority,
      dueDate: dueDate
        ? taskDuePayload(dueDate, dueHasTime, resolveTimeZone(meProfile?.timezone))
        : undefined,
      timeZone: resolveTimeZone(meProfile?.timezone),
      assigneeIds: isReminder
        ? myId
          ? [myId]
          : undefined
        : isLocation
          ? []
          : assigneeIds,
      isJoint: isReminder || isLocation ? undefined : isJoint || undefined,
      ...(completionMethod === "form" && requiredFormId
        ? { requiredFormId }
        : {}),
      recurrence: isRecurring
        ? {
            type: recurrenceType,
            occurrenceCount: clampRecurrenceCount(recurrenceCount, recurrenceType),
            daysOfWeek: recurrenceType === "weekly" && selectedDayOfWeek !== null
              ? String(selectedDayOfWeek)
              : undefined,
            dayOfMonth: recurrenceType === "monthly" && selectedDayOfMonth !== null
              ? selectedDayOfMonth
              : undefined,
          }
        : undefined,
    });
  };

  const handleCreate = () => {
    if (!title.trim()) {
      setError("Please enter a task title");
      setStep(0);
      return;
    }
    if (!myRole) {
      setError("Please wait while your workspace access loads.");
      return;
    }
    const assigneeIds = selectedAssignees;
    if (!isReminder && !isLocation && assigneeIds.length === 0) {
      setError("Please assign this task to at least one person");
      setStep(whoStepIndex >= 0 ? whoStepIndex : 0);
      return;
    }
    if (!isReminder && completionMethod === "form" && !requiredFormId) {
      setError("Select a published form for Form submission");
      setStep(0);
      return;
    }
    setError(null);
    if (!isReminder && !isLocation && assigneeIds.length >= 2 && !isJoint) {
      setShowSplitConfirm(true);
      return;
    }
    confirmCreate(assigneeIds);
  };

  const goToStep = (index: number) => {
    if (index > stepIndex && !title.trim()) {
      setError("Please enter a task title");
      return;
    }
    if (
      !isReminder &&
      !isLocation &&
      whoStepIndex >= 0 &&
      index > whoStepIndex &&
      selectedAssignees.length === 0
    ) {
      setError("Please assign this task to at least one person");
      setStep(whoStepIndex);
      return;
    }
    const whenStepIndex = steps.indexOf("when");
    if (whenStepIndex >= 0 && index > whenStepIndex && !dueDate) {
      setError("Please choose a due date");
      setStep(whenStepIndex);
      return;
    }
    // Leave any open keyboard so the footer Next control stays tappable.
    Keyboard.dismiss();
    setError(null);
    setStep(Math.max(0, Math.min(index, steps.length - 1)));
  };

  const toggleAssignee = (userId: string) => {
    setSelectedAssignees((prev) => {
      const next = prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId];
      if (next.length < 2) setIsJoint(false);
      return next;
    });
  };

  const toggleAllAssignees = () => {
    if (allAssigneesSelected) {
      setSelectedAssignees([]);
      setIsJoint(false);
      return;
    }
    setSelectedAssignees(allAssigneeIds);
  };

  const memberDisplayName = (member: TeamMember) => {
    const base = member.user.name || member.user.email || "Unknown";
    return myId && member.userId === myId ? `${base} (You)` : base;
  };

  const addSubtask = () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    setSubtaskTitles((prev) => [...prev, trimmed]);
    setNewSubtaskTitle("");
  };

  const removeSubtask = (index: number) => {
    setSubtaskTitles((prev) => prev.filter((_, i) => i !== index));
  };

  const promptOpenSettings = (kind: "photos" | "camera") => {
    Alert.alert(
      kind === "photos" ? "Photos access needed" : "Camera access needed",
      kind === "photos"
        ? "Allow Alenio to access Photos in Settings so you can attach an image to this task."
        : "Allow Alenio to use the Camera in Settings so you can take a photo for this task.",
      [
        { text: "Not now", style: "cancel" },
        {
          text: "Open Settings",
          onPress: () => {
            void Linking.openSettings();
          },
        },
      ],
    );
  };

  const addDraftImage = (file: {
    uri: string;
    filename: string;
    mimeType: string;
  }) => {
    setDraftAttachments((current) => {
      const images = current.filter((item) => item.type === "image");
      if (images.length >= MAX_TASK_IMAGES) return current;
      return [
        ...images,
        {
          id: `img-${Date.now()}-${images.length}`,
          uri: file.uri,
          type: "image" as const,
          filename: file.filename,
          mimeType: file.mimeType,
        },
      ];
    });
  };

  /** Let the options sheet finish closing before opening a system picker. */
  const afterAttachmentSheetCloses = (run: () => Promise<void>) => {
    if (attachmentPickLockRef.current) return;
    attachmentPickLockRef.current = true;
    setShowPhotoOptions(false);
    if (attachmentPickTimerRef.current) {
      clearTimeout(attachmentPickTimerRef.current);
    }
    attachmentPickTimerRef.current = setTimeout(() => {
      void (async () => {
        try {
          await run();
        } finally {
          attachmentPickLockRef.current = false;
          attachmentPickTimerRef.current = null;
        }
      })();
    }, 450);
  };

  const pickPhotoFromLibrary = () => {
    setError(null);
    if (!canAddMorePhotos) {
      setError(
        draftHasPdf
          ? "Remove the PDF before adding photos"
          : `You can attach up to ${MAX_TASK_IMAGES} photos`,
      );
      return;
    }
    afterAttachmentSheetCloses(async () => {
      try {
        const file = await pickAttachmentImage();
        if (!file) return;
        addDraftImage(file);
      } catch {
        promptOpenSettings("photos");
      }
    });
  };

  const takePhotoWithCamera = () => {
    setError(null);
    if (!canAddMorePhotos) {
      setError(
        draftHasPdf
          ? "Remove the PDF before adding photos"
          : `You can attach up to ${MAX_TASK_IMAGES} photos`,
      );
      return;
    }
    afterAttachmentSheetCloses(async () => {
      try {
        const file = await takeAttachmentPhoto();
        if (!file) return;
        addDraftImage(file);
      } catch {
        promptOpenSettings("camera");
      }
    });
  };

  const pickPdfAttachment = () => {
    setError(null);
    if (!canAddPdf) {
      setError("Remove photos before attaching a PDF");
      return;
    }
    afterAttachmentSheetCloses(async () => {
      try {
        const file = await pickPdf();
        if (!file) return;
        setDraftAttachments([
          {
            id: `pdf-${Date.now()}`,
            uri: file.uri,
            type: "pdf",
            filename: file.filename,
            mimeType: file.mimeType,
          },
        ]);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error ?? "");
        if (/PickingInProgress|document picking in progress/i.test(message)) {
          setError("File picker is still open. Close it, then try again.");
          return;
        }
        setError("Could not attach that PDF. Try again.");
      }
    });
  };

  const removeDraftAttachment = (id: string) => {
    setDraftAttachments((current) => current.filter((item) => item.id !== id));
  };

  const primaryLabel = isLastStep
    ? presentation.createLabel
    : `Next: ${STEP_LABEL[steps[stepIndex + 1]]}`;

  return (
    <>
      <AlenioBottomSheet
        asScreen
        title={presentation.newTitle}
        subtitle={
          presentation.privacyHint
            ? presentation.privacyHint
            : "Task builder"
        }
        onClose={() => router.back()}
        showCloseButton
        showScrollIndicator
        testID="create-task-screen"
        headerRight={
          <View style={builderStyles.stepPill} testID="task-builder-step-count">
            <Text style={builderStyles.stepPillText}>
              Step {stepIndex + 1} of {steps.length}
            </Text>
          </View>
        }
        footer={
          <View style={{ width: "100%" }}>
            {error ? (
              <Text style={[builderStyles.error, { marginBottom: 10 }]} testID="task-builder-error">
                {error}
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", width: "100%" }}>
              {stepIndex === 0 ? null : (
                <TouchableOpacity
                  onPress={() => setStep(stepIndex - 1)}
                  style={[builderStyles.backButton, { marginRight: 12 }]}
                  accessibilityRole="button"
                  testID="back-step-button"
                >
                  <ArrowLeft size={17} color="#334155" strokeWidth={2.2} />
                  <Text style={{ fontSize: 15, fontWeight: "700", color: "#334155" }}>Back</Text>
                </TouchableOpacity>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Button
                  variant="primary"
                  style={PRIMARY_BUTTON_STYLE}
                  size="lg"
                  fullWidth
                  label={primaryLabel}
                  iconRight={
                    isLastStep ? undefined : <ArrowRight size={17} color="#FFFFFF" strokeWidth={2.4} />
                  }
                  loading={isLastStep && createMutation.isPending}
                  disabled={isLastStep && createMutation.isPending}
                  onPress={() => {
                    Keyboard.dismiss();
                    if (isLastStep) handleCreate();
                    else goToStep(stepIndex + 1);
                  }}
                  testID={isLastStep ? "create-button" : "next-step-button"}
                />
              </View>
            </View>
          </View>
        }
      >
          <View style={builderStyles.stepper} testID="task-builder-stepper">
              {steps.map((id, i) => {
                const Icon = STEP_ICON[id];
                const active = i === stepIndex;
                const done = i < stepIndex;
                return (
                  <React.Fragment key={id}>
                    {i > 0 ? (
                      <View style={[builderStyles.stepLine, i <= stepIndex ? { backgroundColor: ACCENT } : null]} />
                    ) : null}
                    <Pressable
                      onPress={() => goToStep(i)}
                      style={builderStyles.stepNode}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={STEP_LABEL[id]}
                      testID={`task-builder-step-${id}`}
                    >
                      <View
                        style={[
                          builderStyles.stepDot,
                          active ? { backgroundColor: ACCENT } : done ? { backgroundColor: ACCENT_SOFT } : null,
                        ]}
                      >
                        {done ? (
                          <Check size={16} color={ACCENT} strokeWidth={2.6} />
                        ) : (
                          <Icon size={16} color={active ? "#FFFFFF" : "#94A3B8"} strokeWidth={2.2} />
                        )}
                      </View>
                      <Text style={[builderStyles.stepLabel, active || done ? { color: ACCENT_INK } : null]}>
                        {STEP_LABEL[id]}
                      </Text>
                    </Pressable>
                  </React.Fragment>
                );
              })}
            </View>

          {currentStep === "details" ? (
          <>
          {presentation.canChooseKind ? (
            <>
              <Text style={[formStyles.label, { marginTop: 4 }]}>Who is this for?</Text>
              <View
                style={{ flexDirection: "row", gap: 8 }}
                testID="task-kind-selector"
              >
                {(
                  [
                    {
                      option: "workspace_task" as TaskKind,
                      label: "Assigned task",
                      hint: "Assign one or more",
                    },
                    {
                      option: "location_task" as TaskKind,
                      label: "Workspace task",
                      hint: "Anyone in the workspace",
                    },
                    {
                      option: "reminder" as TaskKind,
                      label: "Reminder",
                      hint: "Only you",
                    },
                  ] as const
                ).map(({ option, label, hint }) => {
                  const selected = presentation.kind === option;
                  const iconColor = selected ? ACCENT : "#64748B";
                  return (
                    <Pressable
                      key={option}
                      onPress={() => {
                        setSelectedKind(option);
                        if (option === "location_task") {
                          setSelectedAssignees([]);
                          setIsJoint(false);
                        }
                      }}
                      style={[builderStyles.kindCard, selected ? builderStyles.kindCardSelected : null]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${label}: ${hint}`}
                      testID={`task-kind-${option}`}
                    >
                      {option === "workspace_task" ? (
                        <AssignedTaskKindIcon size={18} color={iconColor} />
                      ) : option === "location_task" ? (
                        <Building2 size={18} color={iconColor} strokeWidth={2.2} />
                      ) : (
                        <Bell size={18} color={iconColor} strokeWidth={2.2} />
                      )}
                      <Text
                        style={[
                          builderStyles.kindTitle,
                          selected ? { color: ACCENT_INK } : null,
                        ]}
                        numberOfLines={2}
                      >
                        {label}
                      </Text>
                      <Text style={builderStyles.kindSub} numberOfLines={2}>
                        {hint}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {isReminder ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 11,
                marginTop: 6,
                paddingHorizontal: 4,
                paddingVertical: 10,
              }}
              testID="reminder-private-note"
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#F0EFFF",
                }}
              >
                <Lock size={15} color="#635BDB" strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#1E293B" }}>
                  Private to you
                </Text>
                <Text style={{ marginTop: 2, fontSize: 12, lineHeight: 17, color: "#64748B" }}>
                  Hidden from your team · Excluded from Stars
                </Text>
              </View>
            </View>
          ) : null}

          {isLocation ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 11,
                marginTop: 6,
                paddingHorizontal: 4,
                paddingVertical: 10,
              }}
              testID="location-task-note"
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#F0EFFF",
                }}
              >
                <Users size={15} color="#635BDB" strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#1E293B" }}>
                  Open to the workspace
                </Text>
                <Text style={{ marginTop: 2, fontSize: 12, lineHeight: 17, color: "#64748B" }}>
                  Anyone on the team can complete it · Won’t fill Stars
                </Text>
              </View>
            </View>
          ) : null}

          {!isReminder ? (
            <Pressable
              onPress={() => setShowTemplatePicker(true)}
              style={[builderStyles.rowButton, { marginTop: 14 }]}
              testID="start-from-template-button"
              accessibilityRole="button"
              accessibilityLabel={
                appliedTemplate
                  ? `Template ${appliedTemplate.title}. Tap to change.`
                  : "Start from a saved template"
              }
            >
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: ACCENT_SOFT,
                }}
              >
                <Bookmark size={14} color={ACCENT} strokeWidth={2.3} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{ fontSize: 14, fontWeight: "600", color: "#1E293B" }}
                  numberOfLines={1}
                >
                  {appliedTemplate
                    ? appliedTemplate.title
                    : templates.length > 0
                      ? "Start from a template"
                      : "Saved templates"}
                </Text>
                <Text
                  style={{
                    marginTop: 1,
                    fontSize: 11,
                    lineHeight: 14,
                    fontWeight: "500",
                    color: "#94A3B8",
                  }}
                  numberOfLines={1}
                >
                  {appliedTemplate
                    ? "Prefills this task · tap to change"
                    : templates.length > 0
                      ? `${templates.length} saved · optional`
                      : "Save one when you create a task"}
                </Text>
              </View>
              {appliedTemplate ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    clearAppliedTemplate();
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Clear selected template"
                  testID="clear-template-button"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "#F1F5F9",
                  }}
                >
                  <X size={14} color="#64748B" strokeWidth={2.3} />
                </Pressable>
              ) : (
                <ChevronRight size={16} color="#C4C9D4" strokeWidth={2.2} />
              )}
            </Pressable>
          ) : null}

          <View style={{ marginTop: 16 }}>
          <Text style={formStyles.label}>
            Task title{" "}
            <Text style={formStyles.required}>*</Text>
          </Text>
          <View style={formStyles.field}>
            <TextInput
              style={formStyles.fieldInput}
              placeholder="What needs to get done?"
              placeholderTextColor="#94A3B8"
              value={title}
              onChangeText={(t) => {
                setTitle(t.slice(0, 120));
                setError(null);
              }}
              maxLength={120}
              returnKeyType="next"
              showSoftInputOnFocus
              testID="title-input"
            />
            <Text style={formStyles.counter}>{title.length}/120</Text>
          </View>

          <Text style={[formStyles.label, { marginTop: 14 }]}>
            Notes (optional)
          </Text>
          <View style={[formStyles.field, { minHeight: 88 }]}>
            <TextInput
              style={[formStyles.fieldInput, { minHeight: 88, textAlignVertical: "top" }]}
              placeholder="Add context, instructions, or resources..."
              placeholderTextColor="#94A3B8"
              value={description}
              onChangeText={(t) => setDescription(t.slice(0, 500))}
              maxLength={500}
              multiline
              scrollEnabled={false}
              showSoftInputOnFocus
              testID="description-input"
            />
            <Text style={formStyles.counter}>{description.length}/500</Text>
          </View>

          </View>

          {!isReminder ? (
            <View style={{ marginTop: 16 }}>
              <Text style={formStyles.label}>Priority</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {PRIORITIES.map((p) => {
                  const selected = priority === p.value;
                  return (
                    <TouchableOpacity
                      key={p.value}
                      onPress={() => setPriority(p.value)}
                      style={[builderStyles.priority, selected ? builderStyles.prioritySelected : null]}
                      testID={`priority-${p.value}`}
                    >
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.color }} />
                      <Text style={{ fontSize: 13, fontWeight: selected ? "700" : "600", color: selected ? ACCENT_INK : "#334155" }}>
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}

          {!isReminder ? (
            <View style={{ marginTop: 16 }} testID="task-completion-method">
              <Text style={formStyles.label}>Completion method</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {([
                  { value: "standard" as const, label: "Standard" },
                  { value: "form" as const, label: "Form submission" },
                ]).map((option) => {
                  const selected = completionMethod === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      onPress={() => {
                        setCompletionMethod(option.value);
                        if (option.value === "standard") {
                          setRequiredFormId(null);
                          setRequiredFormTitle(null);
                        }
                      }}
                      style={[builderStyles.priority, selected ? builderStyles.prioritySelected : null, { flex: 1 }]}
                      testID={`completion-method-${option.value}`}
                    >
                      <Text style={{ fontSize: 13, fontWeight: selected ? "700" : "600", color: selected ? ACCENT_INK : "#334155" }}>
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {completionMethod === "form" ? (
                <View style={{ marginTop: 12, gap: 8 }}>
                  <Text style={{ fontSize: 12, lineHeight: 16, color: "#94A3B8" }}>
                    Assignees complete this task by submitting the selected published form.
                  </Text>
                  <TouchableOpacity
                    onPress={() => setShowFormPicker(true)}
                    style={formStyles.choice}
                    testID="select-required-form"
                  >
                    <ClipboardList size={16} color={ACCENT_INK} />
                    <Text
                      style={[formStyles.choiceText, !requiredFormTitle ? { color: "#64748B", fontWeight: "500" } : null]}
                      numberOfLines={1}
                    >
                      {requiredFormTitle ?? "Select a published form"}
                    </Text>
                    <ChevronRight size={16} color="#94A3B8" />
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}

          {!isReminder ? (
            <View
              className="py-4 border-b border-slate-100 dark:border-slate-800"
              style={{ marginTop: 8 }}
              testID="task-attachments-section"
            >
              <Text className="text-sm font-semibold text-slate-500 mb-3">
                Attachments
              </Text>
              <Text
                style={{
                  marginTop: -6,
                  marginBottom: 10,
                  fontSize: 12,
                  lineHeight: 16,
                  color: "#94A3B8",
                }}
              >
                Up to {MAX_TASK_IMAGES} photos, or one PDF
              </Text>

              {draftAttachments.length > 0 ? (
                <View style={{ gap: 10, marginBottom: 10 }}>
                  {draftHasPdf
                    ? draftAttachments.map((item) => (
                        <AttachmentFileCard
                          key={item.id}
                          name={item.filename}
                          type={item.type}
                          mimeType={item.mimeType}
                          testID="draft-pdf-attachment"
                          trailing={
                            <TouchableOpacity
                              onPress={() => removeDraftAttachment(item.id)}
                              testID="remove-pdf-button"
                              hitSlop={8}
                            >
                              <X size={16} color="#94A3B8" />
                            </TouchableOpacity>
                          }
                        />
                      ))
                    : (
                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            gap: 8,
                          }}
                        >
                          {draftAttachments.map((item) => (
                            <Pressable
                              key={item.id}
                              onPress={() => setPreviewImageUrl(item.uri)}
                              style={{
                                width:
                                  draftImageCount === 1 ? "100%" : "31.5%",
                                maxWidth:
                                  draftImageCount === 1 ? "100%" : undefined,
                                aspectRatio: draftImageCount === 1 ? 4 / 3 : 1,
                                borderRadius: 12,
                                overflow: "hidden",
                                backgroundColor: "#F1F5F9",
                                position: "relative",
                              }}
                              accessibilityRole="imagebutton"
                              accessibilityLabel="View photo larger"
                            >
                              <Image
                                source={{ uri: item.uri }}
                                style={{ width: "100%", height: "100%" }}
                                resizeMode="cover"
                              />
                              <TouchableOpacity
                                onPress={() => removeDraftAttachment(item.id)}
                                style={{
                                  position: "absolute",
                                  top: 6,
                                  right: 6,
                                  width: 26,
                                  height: 26,
                                  borderRadius: 13,
                                  backgroundColor: "rgba(0,0,0,0.5)",
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                                testID={`remove-photo-button-${item.id}`}
                              >
                                <X size={13} color="white" />
                              </TouchableOpacity>
                            </Pressable>
                          ))}
                        </View>
                      )}
                </View>
              ) : null}

              {canAddMorePhotos || canAddPdf ? (
                <TouchableOpacity
                  onPress={() => setShowPhotoOptions(true)}
                  disabled={uploadingPhoto}
                  className="flex-row items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl py-6"
                  style={{ gap: 8 }}
                  testID="pick-photo-button"
                >
                  <Camera size={20} color="#94A3B8" />
                  <Text className="text-sm text-slate-400">
                    {draftAttachments.length === 0
                      ? "Add photos or a PDF"
                      : canAddMorePhotos
                        ? `Add another photo (${draftImageCount}/${MAX_TASK_IMAGES})`
                        : "Add attachment"}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {!isReminder ? (
            <View className="py-4 border-b border-slate-100 dark:border-slate-800">
              <Text className="text-sm font-semibold text-slate-500 mb-3">
                Subtasks{subtaskTitles.length > 0 ? ` (${subtaskTitles.length})` : ""}
              </Text>
              {subtaskTitles.length > 0 ? (
                <View className="mb-3" style={{ gap: 6 }}>
                  {subtaskTitles.map((subtaskTitle, index) => (
                    <View key={index} className="flex-row items-center" style={{ gap: 8 }}>
                      <Square size={16} color="#CBD5E1" />
                      <Text className="flex-1 text-sm text-slate-700 dark:text-slate-300">{subtaskTitle}</Text>
                      <TouchableOpacity
                        onPress={() => removeSubtask(index)}
                        className="w-6 h-6 rounded-full items-center justify-center bg-slate-100 dark:bg-slate-700"
                        testID={`remove-subtask-${index}`}
                      >
                        <X size={12} color="#94A3B8" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              ) : null}
              <View className="flex-row items-center border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2" style={{ gap: 8 }}>
                <TextInput
                  value={newSubtaskTitle}
                  onChangeText={setNewSubtaskTitle}
                  placeholder="Add a subtask..."
                  placeholderTextColor="#94A3B8"
                  className="flex-1 text-sm text-slate-900 dark:text-white"
                  onSubmitEditing={addSubtask}
                  returnKeyType="done"
                  blurOnSubmit={false}
                  testID="new-subtask-input"
                />
                <TouchableOpacity onPress={addSubtask} disabled={!newSubtaskTitle.trim()} testID="add-subtask-button">
                  <Plus size={18} color={newSubtaskTitle.trim() ? ACCENT : "#CBD5E1"} />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          </>
          ) : null}

          {currentStep === "when" ? (
          <>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={formStyles.label}>
                Due date <Text style={formStyles.required}>*</Text>
              </Text>
              <TouchableOpacity
                onPress={() => setShowDatePicker(true)}
                style={formStyles.choice}
                testID="due-date-picker-button"
              >
                <Calendar size={16} color={ACCENT} strokeWidth={2} />
                <Text style={formStyles.choiceText} numberOfLines={1}>
                  {dueDate
                    ? dueDate.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })
                    : "Select date"}
                </Text>
                <ChevronRight size={15} color="#C4C9D4" strokeWidth={2.2} />
              </TouchableOpacity>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={formStyles.label}>Due time</Text>
              <TouchableOpacity
                onPress={() => {
                  if (!dueDate) {
                    const today = new Date();
                    today.setHours(23, 59, 59, 0);
                    setDueDate(today);
                  }
                  if (!dueHasTime) {
                    setDueHasTime(true);
                    setDueDate((current) => suggestedDueClock(current ?? new Date()));
                  }
                  setShowTimePicker(true);
                }}
                style={formStyles.choice}
                testID="due-time-picker-button"
              >
                <Clock size={16} color={ACCENT} strokeWidth={2} />
                <Text style={formStyles.choiceText} numberOfLines={1}>
                  {dueHasTime && dueDate
                    ? dueDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
                    : "End of day"}
                </Text>
                <ChevronRight size={15} color="#C4C9D4" strokeWidth={2.2} />
              </TouchableOpacity>
            </View>
          </View>

          <View>

            {/* iOS inline picker shown in modal */}
            {Platform.OS === "ios" ? (
              <Modal visible={showDatePicker} transparent animationType="slide">
                <View className="flex-1 justify-end">
                  <View className="bg-white dark:bg-slate-900 rounded-t-3xl" style={{ shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 20 }}>
                    <View className="flex-row items-center justify-between px-5 pt-4 pb-2">
                      <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                        <Text className="text-slate-500 text-base">Cancel</Text>
                      </TouchableOpacity>
                      <Text className="text-base font-semibold text-slate-900 dark:text-white">Due Date</Text>
                      <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                        <Text className="text-indigo-600 font-semibold text-base">Done</Text>
                      </TouchableOpacity>
                    </View>
                    <DateTimePicker
                      value={dueDate ?? new Date()}
                      mode="date"
                      display="inline"
                      minimumDate={memberDueDateLimit ? new Date() : undefined}
                      onChange={(_e, date) => {
                        if (!date) return;
                        const next = new Date(date);
                        if (dueHasTime && dueDate) next.setHours(dueDate.getHours(), dueDate.getMinutes(), 0, 0);
                        else next.setHours(23, 59, 59, 0);
                        setDueDate(next);
                        setError(null);
                      }}
                      testID="date-time-picker"
                      style={{ alignSelf: "center", marginHorizontal: 8 }}
                    />
                    <TouchableOpacity
                      onPress={() => {
                        setDueDate(null);
                        setDueHasTime(false);
                        setShowDatePicker(false);
                      }}
                      style={{
                        marginHorizontal: 20,
                        marginTop: 4,
                        marginBottom: 8,
                        paddingVertical: 12,
                        borderRadius: 12,
                        backgroundColor: "#F8FAFC",
                        borderWidth: 1,
                        borderColor: "#E2E8F0",
                        alignItems: "center",
                      }}
                      testID="clear-due-date-sheet-button"
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: "#EF4444" }}>Clear date</Text>
                    </TouchableOpacity>
                    <View style={{ height: 8 }} />
                  </View>
                </View>
              </Modal>
            ) : (
              showDatePicker ? (
                <DateTimePicker
                  value={dueDate ?? new Date()}
                  mode="date"
                  display="calendar"
                  minimumDate={memberDueDateLimit ? new Date() : undefined}
                  onChange={(_e, date) => {
                    setShowDatePicker(false);
                    if (!date) return;
                    const next = new Date(date);
                    if (dueHasTime && dueDate) next.setHours(dueDate.getHours(), dueDate.getMinutes(), 0, 0);
                    else next.setHours(23, 59, 59, 0);
                    setDueDate(next);
                    setError(null);
                  }}
                  testID="date-time-picker"
                />
              ) : null
            )}

            {Platform.OS === "ios" ? (
              <Modal visible={showTimePicker} transparent animationType="slide">
                <View className="flex-1 justify-end">
                  <View className="bg-white dark:bg-slate-900 rounded-t-3xl" style={{ shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 20 }}>
                    <View className="flex-row items-center justify-between px-5 pt-4 pb-2">
                      <TouchableOpacity onPress={() => setShowTimePicker(false)}>
                        <Text className="text-slate-500 text-base">Cancel</Text>
                      </TouchableOpacity>
                      <Text className="text-base font-semibold text-slate-900 dark:text-white">Due time</Text>
                      <TouchableOpacity onPress={() => setShowTimePicker(false)}>
                        <Text className="text-indigo-600 font-semibold text-base">Done</Text>
                      </TouchableOpacity>
                    </View>
                    <DateTimePicker
                      value={dueDate ?? new Date()}
                      mode="time"
                      display="spinner"
                      onChange={(_e, date) => {
                        if (!date) return;
                        setDueHasTime(true);
                        setDueDate((current) => withDueClock(current ?? new Date(), date.getHours(), date.getMinutes()));
                      }}
                      testID="due-time-picker"
                    />
                    <TouchableOpacity
                      onPress={() => {
                        setDueHasTime(false);
                        setDueDate((current) => {
                          const next = new Date(current ?? new Date());
                          next.setHours(23, 59, 59, 0);
                          return next;
                        });
                        setShowTimePicker(false);
                      }}
                      style={{
                        marginHorizontal: 20,
                        marginTop: 4,
                        marginBottom: 8,
                        paddingVertical: 12,
                        borderRadius: 12,
                        backgroundColor: "#F8FAFC",
                        borderWidth: 1,
                        borderColor: "#E2E8F0",
                        alignItems: "center",
                      }}
                      testID="clear-due-time-sheet-button"
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: "#475569" }}>
                        Use end of day
                      </Text>
                    </TouchableOpacity>
                    <View style={{ height: 8 }} />
                  </View>
                </View>
              </Modal>
            ) : showTimePicker ? (
              <DateTimePicker
                value={dueDate ?? new Date()}
                mode="time"
                display="spinner"
                onChange={(_e, date) => {
                  setShowTimePicker(false);
                  if (!date) return;
                  setDueHasTime(true);
                  setDueDate((current) => withDueClock(current ?? new Date(), date.getHours(), date.getMinutes()));
                }}
                testID="due-time-picker"
              />
            ) : null}
          </View>

          {/* Recurring */}
          <View style={[builderStyles.card, { marginTop: 18 }]}>
            <View className="flex-row items-center justify-between mb-3">
              <View>
                <Text className="text-sm font-semibold text-slate-500">
                  Recurring task
                </Text>
                {isRecurring ? (
                  <Text className="text-xs text-slate-400 mt-0.5">
                    {recurrenceCountHint(recurrenceType)}
                  </Text>
                ) : null}
              </View>
              <Switch
                value={isRecurring}
                onValueChange={setIsRecurring}
                trackColor={{ false: "#E2E8F0", true: "#6B8EF6" }}
                thumbColor="white"
                testID="recurring-switch"
              />
            </View>
            {isRecurring ? (
              <View style={{ gap: 12, marginTop: 8 }}>
                <View className="flex-row flex-wrap" style={{ gap: 8 }}>
                  {RECURRENCE_TYPES.map((r) => {
                    const selected = recurrenceType === r.value;
                    return (
                      <TouchableOpacity
                        key={r.value}
                        onPress={() => {
                          setRecurrenceType(r.value);
                          setRecurrenceCount(String(clampRecurrenceCount(recurrenceCount, r.value)));
                        }}
                        className="px-3 py-1.5 rounded-full border"
                        style={{
                          backgroundColor: selected ? ACCENT + "20" : "#F1F5F9",
                          borderColor: selected ? ACCENT : "#E2E8F0",
                        }}
                        testID={`recurrence-${r.value}`}
                      >
                        <Text style={{ fontSize: 12, fontWeight: "600", color: selected ? ACCENT : "#64748B" }}>
                          {r.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View className="flex-row items-center" style={{ gap: 8 }}>
                  <Text className="text-sm text-slate-500">Repeat for</Text>
                  <TextInput
                    className="w-14 text-center bg-slate-100 dark:bg-slate-800 rounded-lg py-1.5 text-slate-900 dark:text-white font-semibold"
                    value={recurrenceCount}
                    onChangeText={(t) => {
                      const digits = t.replace(/[^0-9]/g, "");
                      if (digits === "") {
                        setRecurrenceCount("");
                        return;
                      }
                      setRecurrenceCount(String(clampRecurrenceCount(digits, recurrenceType)));
                    }}
                    keyboardType="numeric"
                    maxLength={String(maxRecurrenceCount(recurrenceType)).length}
                    testID="interval-input"
                  />
                  <Text className="text-sm text-slate-500">
                    {recurrenceDurationUnit(recurrenceType)}
                  </Text>
                </View>

                {recurrenceType === "weekly" ? (
                  <View>
                    <Text className="text-xs text-slate-500 mb-2">On</Text>
                    <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => {
                        const selected = selectedDayOfWeek === i;
                        return (
                          <TouchableOpacity
                            key={i}
                            testID={`day-of-week-${i}`}
                            onPress={() => setSelectedDayOfWeek(selectedDayOfWeek === i ? null : i)}
                            className="w-10 h-10 rounded-full items-center justify-center border"
                            style={{
                              backgroundColor: selected ? ACCENT + "20" : "#F1F5F9",
                              borderColor: selected ? ACCENT : "#E2E8F0",
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: "600", color: selected ? ACCENT : "#64748B" }}>
                              {day}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                {recurrenceType === "monthly" ? (
                  <View>
                    <Text className="text-xs text-slate-500 mb-2">On day</Text>
                    <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
                        const selected = selectedDayOfMonth === day;
                        return (
                          <TouchableOpacity
                            key={day}
                            testID={`day-of-month-${day}`}
                            onPress={() => setSelectedDayOfMonth(selectedDayOfMonth === day ? null : day)}
                            className="w-9 h-9 rounded-full items-center justify-center border"
                            style={{
                              backgroundColor: selected ? ACCENT + "20" : "#F1F5F9",
                              borderColor: selected ? ACCENT : "#E2E8F0",
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: "600", color: selected ? ACCENT : "#64748B" }}>
                              {day}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          </>
          ) : null}

          {currentStep === "who" ? (
          <>
          {isLocation ? (
            <View style={{ marginTop: 4 }} testID="location-assignee-locked">
              <Text style={formStyles.label}>Assigned to</Text>
              <View style={[formStyles.choice, { opacity: 1 }]}>
                <Users size={16} color={ACCENT} strokeWidth={2} />
                <Text style={formStyles.choiceText} numberOfLines={1}>
                  {team?.name?.trim() || "This workspace"} · Anyone
                </Text>
              </View>
              <Text
                style={{
                  marginTop: 10,
                  fontSize: 12,
                  lineHeight: 17,
                  color: "#64748B",
                  paddingHorizontal: 2,
                }}
              >
                No person is assigned. The first teammate who finishes it marks it done for the workspace.
              </Text>
            </View>
          ) : null}

          {!isReminder && !isLocation && members.length > 0 ? (
            <View style={{ marginTop: 4 }}>
              <Text style={formStyles.label}>
                Assign to <Text style={formStyles.required}>*</Text>
              </Text>
              <Pressable
                onPress={() => setShowAssigneePicker(true)}
                style={formStyles.choice}
                testID="assignee-picker-button"
              >
                <Users size={16} color={ACCENT} strokeWidth={2} />
                <Text style={[formStyles.choiceText, selectedAssignees.length === 0 ? { color: "#64748B", fontWeight: "500" } : null]} numberOfLines={1}>
                  {selectedAssignees.length === 0
                    ? "Select associates"
                    : allAssigneesSelected
                      ? "All associates"
                      : `${selectedAssignees.length} associate${selectedAssignees.length === 1 ? "" : "s"} selected`}
                </Text>
                <ChevronRight size={15} color="#C4C9D4" strokeWidth={2.2} />
              </Pressable>
              {selectedMembers.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginTop: 12, marginHorizontal: -16 }}
                  contentContainerStyle={{ paddingHorizontal: 16, gap: 14 }}
                  testID="assignee-avatars"
                >
                  {selectedMembers.map((member) => (
                    <View key={member.userId} style={{ width: 56, alignItems: "center" }}>
                      <View style={{ width: 48, height: 48 }}>
                        <UserAvatar
                          user={member.user}
                          size={48}
                          radius={24}
                          backgroundColor={ACCENT_SOFT}
                          textColor={ACCENT}
                          fontSize={15}
                        />
                        <Pressable
                          onPress={() => toggleAssignee(member.userId)}
                          hitSlop={8}
                          style={builderStyles.avatarRemove}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${memberDisplayName(member)}`}
                          testID={`assignee-avatar-remove-${member.userId}`}
                        >
                          <X size={10} color="#FFFFFF" strokeWidth={3} />
                        </Pressable>
                      </View>
                      <Text style={builderStyles.avatarName} numberOfLines={1}>
                        {myId && member.userId === myId
                          ? "You"
                          : (member.user.name?.trim() || member.user.email || "Unknown").split(/\s+/)[0]}
                      </Text>
                    </View>
                  ))}
                </ScrollView>
              ) : null}
            </View>
          ) : null}

          {!isReminder && !isLocation && selectedAssignees.length >= 2 ? (
            <View style={[builderStyles.card, { marginTop: 14 }]}>
              <View className="flex-row items-center justify-between">
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text className="text-sm font-semibold text-slate-500">Joint Task</Text>
                  <Text className="text-xs text-slate-400 mt-0.5">
                    Everyone works on one shared task
                  </Text>
                </View>
                <Switch
                  value={isJoint}
                  onValueChange={(val) => setIsJoint(val)}
                  trackColor={{ false: "#E2E8F0", true: "#6B8EF6" }}
                  thumbColor="white"
                  testID="joint-task-switch"
                />
              </View>
              {isJoint ? (
                <View
                  className="mt-3 px-3 py-2.5 rounded-xl"
                  style={{ backgroundColor: "#EFF6FF" }}
                  testID="joint-task-banner"
                >
                  <Text className="text-xs text-blue-600">
                    Subtasks are shared — completing one marks it done for the whole team.
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
          </>
          ) : null}

          {currentStep === "review" ? (
          <>
          <View style={builderStyles.summary} testID="task-builder-summary">
            <Text style={{ fontSize: 15, fontWeight: "700", color: "#0F172A" }} numberOfLines={2}>
              {title.trim() || "Untitled task"}
            </Text>
            <Text style={{ marginTop: 3, fontSize: 12.5, color: "#64748B" }} numberOfLines={2}>
              {[
                dueDate
                  ? `Due ${dueDate.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}${
                      dueHasTime ? `, ${dueDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : ""
                    }`
                  : "No due date",
                isReminder
                  ? null
                  : `${PRIORITIES.find((p) => p.value === priority)?.label ?? "Medium"} priority`,
                isRecurring ? "Repeats" : null,
                isReminder
                  ? "Private to you"
                  : isLocation
                    ? `${team?.name?.trim() || "Workspace"} · Anyone`
                    : allAssigneesSelected
                      ? "All associates"
                      : selectedMembers.length > 0
                        ? selectedMembers
                            .map((member) =>
                              myId && member.userId === myId
                                ? "You"
                                : (member.user.name?.trim() || member.user.email || "Unknown").split(/\s+/)[0],
                            )
                            .join(", ")
                        : "Unassigned",
                !isReminder && !isLocation && isJoint ? "Joint task" : null,
                isLocation ? "Won’t fill Stars" : null,
                !isReminder && subtaskTitles.length > 0
                  ? `${subtaskTitles.length} subtask${subtaskTitles.length === 1 ? "" : "s"}`
                  : null,
                !isReminder && draftHasPdf
                  ? "PDF attached"
                  : !isReminder && draftImageCount > 0
                    ? `${draftImageCount} photo${draftImageCount === 1 ? "" : "s"} attached`
                    : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>

          {!isReminder ? (
            <View style={[builderStyles.card, { marginTop: 14 }]}>
              <View className="flex-row items-center justify-between">
                <View
                  style={{
                    flex: 1,
                    marginRight: 12,
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: ACCENT_SOFT,
                      marginTop: 1,
                    }}
                  >
                    <Bookmark size={15} color={ACCENT} strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text className="text-sm font-semibold text-slate-700">
                      Save as template
                    </Text>
                    <Text className="text-xs text-slate-400 mt-0.5">
                      Keep title, subtasks, and settings in Saved templates for reuse.
                    </Text>
                  </View>
                </View>
                <Switch
                  value={saveAsTemplate}
                  onValueChange={setSaveAsTemplate}
                  trackColor={{ false: "#E2E8F0", true: "#A78BFA" }}
                  thumbColor="white"
                  testID="save-as-template-switch"
                />
              </View>
            </View>
          ) : null}
          </>
          ) : null}
      </AlenioBottomSheet>

      <AlenioBottomSheet
        visible={showAssigneePicker}
        title="Assign to"
        subtitle={
          selectedAssignees.length === 0
            ? "Pick who this task is for."
            : `${selectedAssignees.length} selected`
        }
        onClose={() => {
          setShowAssigneePicker(false);
          setAssigneeSearch("");
        }}
        showCloseButton
        compact
        scrollEnabled={false}
        testID="assignee-picker-sheet"
        footer={
          <Button
            variant="primary"
                  style={PRIMARY_BUTTON_STYLE}
            size="lg"
            fullWidth
            label="Done"
            onPress={() => {
              setShowAssigneePicker(false);
              setAssigneeSearch("");
            }}
            testID="assignee-picker-done"
          />
        }
      >
        <View
          style={{
            minHeight: 42,
            paddingHorizontal: 12,
            flexDirection: "row",
            alignItems: "center",
            gap: 9,
            borderRadius: 12,
            backgroundColor: "#F8FAFC",
            borderWidth: 1,
            borderColor: "#E2E8F0",
          }}
        >
          <Search size={17} color="#94A3B8" strokeWidth={2} />
          <TextInput
            value={assigneeSearch}
            onChangeText={setAssigneeSearch}
            placeholder="Search members"
            placeholderTextColor="#94A3B8"
            autoCorrect={false}
            returnKeyType="search"
            style={{
              flex: 1,
              paddingVertical: 10,
              fontSize: 14,
              color: "#0F172A",
            }}
            testID="assignee-search-input"
          />
          {assigneeSearch ? (
            <Pressable
              onPress={() => setAssigneeSearch("")}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear member search"
            >
              <X size={16} color="#94A3B8" />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={toggleAllAssignees}
          style={{
            marginTop: 4,
            paddingHorizontal: 4,
            paddingVertical: 10,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
          testID="assignee-select-all"
          accessibilityRole="button"
          accessibilityLabel={allAssigneesSelected ? "Deselect all members" : "Select all members"}
        >
          <Text style={{ fontSize: 13, color: ACCENT, fontWeight: "700" }}>
            {allAssigneesSelected ? "Deselect all" : "Select all"}
          </Text>
          <Text style={{ fontSize: 12, fontWeight: "600", color: "#94A3B8" }}>
            {selectedAssignees.length}/{allAssigneeIds.length}
          </Text>
        </Pressable>

        <ScrollView
          style={{ maxHeight: Math.min(ASSIGNEE_SHEET_MAX_HEIGHT - 280, Math.round(windowHeight * 0.42)) }}
          contentContainerStyle={{ paddingBottom: 4 }}
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
        >
          {filteredAssigneeOptions.length === 0 ? (
            <View style={{ paddingVertical: 28, alignItems: "center" }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: "#64748B" }}>
                No members found
              </Text>
            </View>
          ) : (
            <AlenioList>
              {filteredAssigneeOptions.map((member) => {
                const isSelected = selectedAssignees.includes(member.userId);
                return (
                  <AlenioListRow
                    key={member.userId}
                    leading={
                      <View style={{ width: 36, height: 36, flexShrink: 0 }}>
                        <UserAvatar
                          user={member.user}
                          size={36}
                          radius={18}
                          backgroundColor={ACCENT_SOFT}
                          textColor={ACCENT}
                          fontSize={12}
                        />
                      </View>
                    }
                    title={memberDisplayName(member)}
                    trailing={
                      isSelected ? (
                        <View
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 11,
                            backgroundColor: ACCENT,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Check size={13} color="#FFFFFF" strokeWidth={3} />
                        </View>
                      ) : (
                        <View
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 11,
                            borderWidth: 1.5,
                            borderColor: "#CBD5E1",
                            backgroundColor: "#FFFFFF",
                          }}
                        />
                      )
                    }
                    onPress={() => toggleAssignee(member.userId)}
                    accessibilityLabel={`${isSelected ? "Unassign" : "Assign"} ${memberDisplayName(member)}`}
                    testID={`assignee-${member.userId}`}
                  />
                );
              })}
            </AlenioList>
          )}
        </ScrollView>
      </AlenioBottomSheet>

      <MediaViewer
        visible={!!previewImageUrl}
        mediaUrl={previewImageUrl ?? ""}
        mediaType="image"
        onClose={() => setPreviewImageUrl(null)}
      />

      {/* Attachment options — close fully before system pickers (PDF needs this). */}
      <Modal
        visible={showPhotoOptions}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPhotoOptions(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable
            style={{
              ...StyleSheet.absoluteFillObject,
              backgroundColor: "rgba(0,0,0,0.4)",
            }}
            onPress={() => setShowPhotoOptions(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss attachment options"
          />
          <View className="bg-white dark:bg-slate-800 rounded-t-3xl px-4 pt-4 pb-10">
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-base font-bold text-slate-900 dark:text-white">
                Add attachment
              </Text>
              <TouchableOpacity onPress={() => setShowPhotoOptions(false)}>
                <X size={20} color="#94A3B8" />
              </TouchableOpacity>
            </View>
            <View style={{ gap: 12 }}>
              {canAddMorePhotos ? (
                <>
                  <TouchableOpacity
                    onPress={takePhotoWithCamera}
                    className="flex-row items-center p-4 rounded-xl border border-slate-200 dark:border-slate-700"
                    style={{ gap: 12 }}
                    testID="take-photo-button"
                  >
                    <View className="w-10 h-10 rounded-full bg-indigo-100 items-center justify-center">
                      <Camera size={20} color={ACCENT} />
                    </View>
                    <View className="flex-1">
                      <Text className="font-semibold text-slate-900 dark:text-white">
                        Take Photo
                      </Text>
                      <Text className="text-xs text-slate-400 mt-0.5">
                        Use your camera
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={pickPhotoFromLibrary}
                    className="flex-row items-center p-4 rounded-xl border border-slate-200 dark:border-slate-700"
                    style={{ gap: 12 }}
                    testID="choose-from-library-button"
                  >
                    <View className="w-10 h-10 rounded-full bg-purple-100 items-center justify-center">
                      <ImageIcon size={20} color={ACCENT} />
                    </View>
                    <View className="flex-1">
                      <Text className="font-semibold text-slate-900 dark:text-white">
                        Choose from Library
                      </Text>
                      <Text className="text-xs text-slate-400 mt-0.5">
                        Up to {MAX_TASK_IMAGES} photos
                      </Text>
                    </View>
                  </TouchableOpacity>
                </>
              ) : null}
              {canAddPdf ? (
                <TouchableOpacity
                  onPress={pickPdfAttachment}
                  className="flex-row items-center p-4 rounded-xl border border-slate-200 dark:border-slate-700"
                  style={{ gap: 12 }}
                  testID="choose-pdf-button"
                >
                  <View className="w-10 h-10 rounded-full bg-violet-100 items-center justify-center">
                    <FileText size={20} color={ACCENT} />
                  </View>
                  <View className="flex-1">
                    <Text className="font-semibold text-slate-900 dark:text-white">
                      Attach PDF
                    </Text>
                    <Text className="text-xs text-slate-400 mt-0.5">
                      One document instead of photos
                    </Text>
                  </View>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      <AlenioBottomSheet
        visible={showFormPicker}
        title="Published forms"
        subtitle="Choose the form assignees must submit to complete this task."
        onClose={() => setShowFormPicker(false)}
        showCloseButton
        compact
        testID="required-form-picker"
      >
        {formsLibrary.isPending ? (
          <ActivityIndicator color={ACCENT} style={{ marginVertical: 24 }} />
        ) : publishedForms.length === 0 ? (
          <Text style={{ color: "#64748B", fontSize: 14, lineHeight: 20, paddingVertical: 12 }}>
            No published forms yet. Publish a form in Forms, then come back.
          </Text>
        ) : (
          <View style={{ gap: 4 }}>
            {publishedForms.map((form: FormPublished) => {
              const selected = requiredFormId === form.formId;
              return (
                <Pressable
                  key={form.formId}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setRequiredFormId(form.formId);
                    setRequiredFormTitle(form.definition.title.trim() || "Untitled form");
                    setShowFormPicker(false);
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    minHeight: 48,
                    paddingHorizontal: 4,
                    paddingVertical: 8,
                  }}
                  testID={`pick-form-${form.formId}`}
                >
                  <ClipboardList size={16} color={selected ? ACCENT : "#64748B"} />
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 15,
                      fontWeight: selected ? "700" : "600",
                      color: selected ? ACCENT_INK : "#0F172A",
                    }}
                    numberOfLines={2}
                  >
                    {form.definition.title.trim() || "Untitled form"}
                  </Text>
                  {selected ? <Check size={16} color={ACCENT} /> : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </AlenioBottomSheet>

      <AlenioBottomSheet
        visible={showSplitConfirm}
        title="Separate tasks?"
        subtitle="Choose how this work is shared."
        onClose={() => setShowSplitConfirm(false)}
        showCloseButton
        compact
        scrollEnabled={false}
        testID="split-confirm-sheet"
        footer={
          <View style={{ width: "100%", gap: 10 }}>
            <Button
              variant="primary"
                  style={PRIMARY_BUTTON_STYLE}
              size="lg"
              fullWidth
              label="Enable Joint Task"
              icon={<Users size={16} color="#FFFFFF" strokeWidth={2.4} />}
              onPress={() => {
                setIsJoint(true);
                setShowSplitConfirm(false);
              }}
              testID="split-confirm-enable-joint"
            />
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              label={`Create ${selectedAssignees.length} separate tasks`}
              onPress={() => confirmCreate()}
              testID="split-confirm-create-separate"
            />
          </View>
        }
      >
        <AlenioSheetCard tint="blue" compact style={{ backgroundColor: ACCENT_SOFT }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: ACCENT_INK, lineHeight: 18 }}>
            You picked {selectedAssignees.length} people without Joint Task on. That creates{" "}
            {selectedAssignees.length} separate tasks — one each.
          </Text>
          <Text style={{ marginTop: 6, fontSize: 12, color: "#64748B", lineHeight: 17 }}>
            Turn on Joint Task if everyone should share one task.
          </Text>
        </AlenioSheetCard>
      </AlenioBottomSheet>

      <AlenioBottomSheet
        visible={showTemplatePicker}
        title={
          editingTemplate
            ? "Edit template"
            : confirmDeleteTemplate && managingTemplate
              ? "Delete template?"
              : managingTemplate
                ? managingTemplate.title
                : "Choose a template"
        }
        subtitle={
          editingTemplate
            ? "Update for next time."
            : confirmDeleteTemplate
              ? "This can’t be undone."
              : managingTemplate
                ? "Edit or remove this saved template."
                : templates.length > 0
                  ? "Tap to use · icons to manage"
                  : "Save one on the Review step."
        }
        onClose={() => {
          if (editingTemplate || managingTemplate || confirmDeleteTemplate) {
            setEditingTemplate(null);
            setManagingTemplate(null);
            setConfirmDeleteTemplate(false);
            return;
          }
          setShowTemplatePicker(false);
        }}
        showCloseButton
        compact
        bodyHeightRatio={0.36}
        scrollEnabled={
          !managingTemplate &&
          !confirmDeleteTemplate &&
          (templates.length > 4 || editingTemplate != null)
        }
        testID="template-picker-sheet"
        footer={
          editingTemplate ? (
            <View style={{ width: "100%", gap: 8 }}>
              <Button
                variant="primary"
                  style={PRIMARY_BUTTON_STYLE}
                size="lg"
                fullWidth
                label={updatingTemplate ? "Saving…" : "Save changes"}
                disabled={updatingTemplate || !editTitle.trim()}
                onPress={() =>
                  updateTemplate({
                    id: editingTemplate.id,
                    data: {
                      title: editTitle,
                      description: editDescription,
                      priority: editPriority,
                    },
                  })
                }
                testID="edit-template-save-button"
              />
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                label="Back"
                disabled={updatingTemplate}
                onPress={() => setEditingTemplate(null)}
                testID="edit-template-cancel-button"
              />
            </View>
          ) : confirmDeleteTemplate && managingTemplate ? (
            <View style={{ width: "100%", gap: 8 }}>
              <Button
                variant="primary"
                  style={PRIMARY_BUTTON_STYLE}
                size="lg"
                fullWidth
                label="Delete template"
                onPress={() => {
                  const id = managingTemplate.id;
                  if (appliedTemplateId === id) setAppliedTemplateId(null);
                  deleteTemplate(id);
                  setManagingTemplate(null);
                  setConfirmDeleteTemplate(false);
                }}
                testID="template-manage-confirm-delete"
              />
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                label="Keep template"
                onPress={() => {
                  setConfirmDeleteTemplate(false);
                  setManagingTemplate(null);
                }}
                testID="template-manage-cancel-delete"
              />
            </View>
          ) : managingTemplate ? (
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              label="Back"
              onPress={() => {
                setManagingTemplate(null);
                setConfirmDeleteTemplate(false);
              }}
              testID="template-manage-back"
            />
          ) : null
        }
      >
        {editingTemplate ? (
          <View style={{ gap: 12 }}>
            <View>
              <Text style={formStyles.label}>Title</Text>
              <View style={formStyles.field}>
                <TextInput
                  value={editTitle}
                  onChangeText={setEditTitle}
                  placeholder="Template title"
                  placeholderTextColor="#94A3B8"
                  style={formStyles.fieldInput}
                  testID="edit-template-title-input"
                />
              </View>
            </View>
            <View>
              <Text style={formStyles.label}>Description</Text>
              <View style={[formStyles.field, { minHeight: 72 }]}>
                <TextInput
                  value={editDescription}
                  onChangeText={setEditDescription}
                  placeholder="Optional"
                  placeholderTextColor="#94A3B8"
                  style={[
                    formStyles.fieldInput,
                    { minHeight: 72, textAlignVertical: "top" },
                  ]}
                  multiline
                  testID="edit-template-description-input"
                />
              </View>
            </View>
            <View>
              <Text style={formStyles.label}>Priority</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {PRIORITIES.filter((p) => p.value !== "urgent").map((p) => {
                  const selected = editPriority === p.value;
                  return (
                    <Pressable
                      key={p.value}
                      onPress={() => setEditPriority(p.value)}
                      style={[
                        builderStyles.templatePriorityChip,
                        selected
                          ? {
                              backgroundColor: `${p.color}18`,
                              borderColor: p.color,
                            }
                          : null,
                      ]}
                      testID={`edit-priority-${p.value}`}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "700",
                          color: selected ? p.color : "#94A3B8",
                        }}
                      >
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        ) : managingTemplate && confirmDeleteTemplate ? (
          <AlenioSheetCard tint="danger" compact>
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: "#991B1B",
                lineHeight: 18,
              }}
            >
              Remove “{managingTemplate.title}” from Saved templates?
            </Text>
          </AlenioSheetCard>
        ) : managingTemplate ? (
          <View style={{ gap: 8 }}>
            <AlenioSheetOption
              compact
              tint="purple"
              icon={<Pencil size={15} color={ACCENT} strokeWidth={2.3} />}
              iconColor={ACCENT}
              title="Edit"
              subtitle="Change title, notes, or priority"
              onPress={() => {
                const t = managingTemplate;
                setEditingTemplate(t);
                setEditTitle(t.title);
                setEditDescription(t.description ?? "");
                setEditPriority(t.priority === "urgent" ? "high" : t.priority);
                setManagingTemplate(null);
                setConfirmDeleteTemplate(false);
              }}
              testID="template-manage-edit"
            />
            <AlenioSheetOption
              compact
              destructive
              icon={<Trash2 size={15} color="#EF4444" strokeWidth={2.3} />}
              title="Delete"
              subtitle="Remove from saved templates"
              onPress={() => setConfirmDeleteTemplate(true)}
              testID="template-manage-delete"
            />
          </View>
        ) : templates.length === 0 ? (
          <AlenioSheetCard tint="purple" compact style={{ backgroundColor: ACCENT_SOFT }}>
            <View style={builderStyles.templateEmpty}>
              <View style={builderStyles.templateEmptyIcon}>
                <Bookmark size={18} color={ACCENT} strokeWidth={2.2} />
              </View>
              <Text style={builderStyles.templateEmptyTitle}>No templates yet</Text>
              <Text style={builderStyles.templateEmptyBody}>
                On Review, turn on Save as template. It’ll show up here next time.
              </Text>
            </View>
          </AlenioSheetCard>
        ) : (
          <View style={{ gap: 6 }}>
            {templates.map((t) => {
              const selected = appliedTemplateId === t.id;
              const priorityMeta =
                PRIORITIES.find((p) => p.value === t.priority) ?? PRIORITIES[1]!;
              const subtaskCount = t.subtasks?.length ?? 0;
              const canManage = Boolean(myId && t.createdById === myId);
              return (
                <Pressable
                  key={t.id}
                  onPress={() => applyTemplate(t)}
                  style={[
                    builderStyles.templateCard,
                    selected ? builderStyles.templateCardSelected : null,
                  ]}
                  testID={`template-${t.id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Use template ${t.title}`}
                >
                  <View
                    style={[
                      builderStyles.templateIcon,
                      { backgroundColor: `${priorityMeta.color}14` },
                    ]}
                  >
                    <Bookmark
                      size={13}
                      color={priorityMeta.color}
                      strokeWidth={2.3}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                    <Text style={builderStyles.templateTitle} numberOfLines={1}>
                      {t.title}
                    </Text>
                    <View style={builderStyles.templateMetaRow}>
                      <View
                        style={[
                          builderStyles.templateChip,
                          { backgroundColor: `${priorityMeta.color}14` },
                        ]}
                      >
                        <View
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: 3,
                            backgroundColor: priorityMeta.color,
                          }}
                        />
                        <Text
                          style={[
                            builderStyles.templateChipText,
                            { color: priorityMeta.color },
                          ]}
                        >
                          {priorityMeta.label}
                        </Text>
                      </View>
                      <Text style={builderStyles.templateMeta}>
                        {subtaskCount}{" "}
                        {subtaskCount === 1 ? "subtask" : "subtasks"}
                        {t.isRecurring ? " · Repeats" : ""}
                      </Text>
                    </View>
                  </View>
                  {canManage ? (
                    <View style={builderStyles.templateActions}>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteTemplate(false);
                          setManagingTemplate(t);
                        }}
                        hitSlop={8}
                        style={builderStyles.templateActionBtn}
                        testID={`manage-template-${t.id}`}
                        accessibilityLabel={`Manage ${t.title}`}
                      >
                        <Pencil size={13} color="#64748B" strokeWidth={2.2} />
                      </Pressable>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setManagingTemplate(t);
                          setConfirmDeleteTemplate(true);
                        }}
                        hitSlop={8}
                        style={builderStyles.templateActionBtn}
                        testID={`delete-template-${t.id}`}
                        accessibilityLabel={`Delete ${t.title}`}
                      >
                        <Trash2 size={13} color="#EF4444" strokeWidth={2.2} />
                      </Pressable>
                    </View>
                  ) : selected ? (
                    <View style={builderStyles.templateSelectedMark}>
                      <Check size={12} color="#FFFFFF" strokeWidth={2.6} />
                    </View>
                  ) : (
                    <ChevronRight size={14} color="#C4C9D4" strokeWidth={2.2} />
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </AlenioBottomSheet>
    </>
  );
}
