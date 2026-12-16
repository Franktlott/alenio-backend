import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, useColorScheme, useWindowDimensions, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useNavigation, usePreventRemove, type NavigationAction } from "expo-router/react-navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, FileText, Info, Plus } from "lucide-react-native";
import { AppText, Button } from "@/components/ui";
import { FormDesigner } from "@/components/forms/FormDesigner";
import { FormDetails, type Tab as DetailTab } from "@/components/forms/FormDetails";
import { FormAnswerFields } from "@/components/forms/FormAnswerFields";
import { FormScrollLockProvider, useFormScrollLockState } from "@/components/forms/form-scroll-lock";
import { SenecaGenerateFormSheet } from "@/components/forms/SenecaGenerateFormSheet";
import { FormCreateSheet } from "@/components/forms/FormCreateSheet";
import { FormLibraryView, type FormLibraryEntry } from "@/components/forms/FormLibraryView";
import { FormPhonePreview } from "@/components/forms/FormPhonePreview";
import { FormScreenBand, formCardChrome } from "@/components/forms/FormCard";
import { FormPrimaryButton as Primary } from "@/components/forms/FormScreenChrome";
import { FormCompletionSession } from "@/components/forms/FormCompletionSession";
import { FormTakingBody } from "@/components/forms/FormTaking";
import { workspaceColorsFor } from "@/components/workspace/workspace-colors";
import { ApiError } from "@/lib/api/api";
import {
  createFormDraftAutosave, draftRecoveryKey, draftRecoveryPrefix, loadDraftRecovery, writeDraftRecovery,
  type FormDraftRecovery,
} from "@/lib/form-draft-autosave";
import { applyAnswer, hasCompletionFields, missingRequired, normalizeDefinition } from "@/lib/form-answers";
import { isNotOpenYet, opensLabel } from "@/lib/form-schedule";
import { pickProgress, progressKey, readLocalProgress } from "@/lib/form-progress";
import {
  formId, formsApi, formsKey,
  type FormAnswer, type FormAnswers, type FormDefinition, type FormDraft, type FormLibrary, type FormPublished, type FormResponse,
} from "@/lib/forms";
import { useFormsSettings } from "@/lib/use-forms-settings";
import { fitsFormPhoneSplit, usesFormLibrarySplit } from "@/lib/form-phone-layout";
import { useFormDisplay } from "@/lib/use-form-display";
import { MODAL_SUPPORTED_ORIENTATIONS } from "@/lib/modal-supported-orientations";
import { SafeKeyboardAvoidingView } from "@/lib/safe-keyboard-controller";

type Screen = "manage" | "details" | "draft" | "fill" | "responses" | "response";
type Context = { userId: string; teamId: string };
type FormContext = Context & { id: string };

function formParams(teamId: string, view: Screen, id: string, responseId?: string, occurrenceId?: string, tab?: string) {
  // `screen` and `params` are reserved by React Navigation, so use `view`.
  return {
    teamId,
    view,
    id,
    ...(responseId ? { responseId } : {}),
    ...(occurrenceId ? { occurrenceId } : {}),
    ...(tab ? { tab } : {}),
  };
}

function openForm(teamId: string, view: Screen, id: string, responseId?: string, occurrenceId?: string, tab?: string) {
  router.push({ pathname: "/workspace-forms", params: formParams(teamId, view, id, responseId, occurrenceId, tab) });
}

/** Switch library ↔ details/manage without stacking a second Forms screen. */
function showForm(teamId: string, view: Screen, id: string, responseId?: string, tab?: string) {
  // navigate updates params on the existing Forms route; setParams alone can
  // drop `view` when it was never in the original URL.
  router.navigate({ pathname: "/workspace-forms", params: formParams(teamId, view, id, responseId, undefined, tab) });
}

function back() {
  if (router.canGoBack()) router.back();
  else router.replace("/(app)/execute");
}

/** Leave a details/manage view without popping Forms off the stack. */
function backToLibrary(teamId: string) {
  router.setParams({ teamId, view: undefined, id: undefined, responseId: undefined, tab: undefined });
}

function useTheme() {
  return workspaceColorsFor(useColorScheme() === "dark");
}

/** Compact create control for the Library pane header. */
function NewFormButton({ onPress, disabled, loading }: { onPress: () => void; disabled?: boolean; loading?: boolean }) {
  const theme = useTheme();
  return <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button" accessibilityLabel="New form"
    accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(loading) }}
    style={[styles.newButton, { backgroundColor: theme.plum }, disabled && { opacity: 0.6 }]} testID="forms-new-blank">
    {loading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Plus size={18} color="#FFFFFF" strokeWidth={2.4} />}
  </Pressable>;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function dateLabel(date: string) {
  return new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function WorkspaceForms() {
  const { teamId, view: screen, id, responseId, occurrenceId, opensAt, tab } = useLocalSearchParams<{
    teamId?: string; view?: Screen; id?: string; responseId?: string; occurrenceId?: string; opensAt?: string; tab?: string;
  }>();
  const { settings, userId, sessionPending } = useFormsSettings(teamId);
  const navigation = useNavigation();
  // The iOS edge swipe would steal strokes from signature fields and
  // accidentally leave a form mid-edit. Back stays available from the header.
  const formOpen = Boolean(id);
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !formOpen, fullScreenGestureEnabled: false });
  }, [navigation, formOpen]);
  if (!teamId) return <Page title="Forms"><Notice message="Choose a workspace to open Forms." /></Page>;
  if (sessionPending || (userId && settings.isPending)) return <Page title="Forms"><Loading /></Page>;
  if (!userId) return <Page title="Forms"><Notice message="Sign in to open workspace forms." /></Page>;
  if (settings.isError && (!settings.data || !canUseLocalDrafts(settings.error))) {
    return <Page title="Forms"><Failure error={settings.error} retry={() => void settings.refetch()} /></Page>;
  }
  const access = settings.data;
  if (!access?.enabled && !access?.canManage) return <Page title="Forms"><Notice message="Forms is turned off for this workspace." /></Page>;
  if (!access) return <Page title="Forms"><Notice message="Forms is turned off for this workspace." /></Page>;
  const context = { userId, teamId };
  if (id && (screen === "draft" || screen === "responses" || screen === "response")) {
    if (!access.canManage) return <Page title="Forms"><Notice message="Only workspace owners and leaders can open this page." /></Page>;
    if (screen === "draft") return <DraftPage key={`${userId}:${teamId}:${id}`} {...context} id={id} />;
    if (screen === "response" && responseId) return <ResponsePage {...context} id={id} responseId={responseId} />;
    return <ResponsesPage {...context} id={id} />;
  }
  // Scheduled work that hasn't opened gets a quiet read-only notice: no fields, no submit, no timers.
  if (id && screen === "fill" && occurrenceId && isNotOpenYet(opensAt)) return <NotOpenYet teamId={teamId} userId={userId} id={id} opensAt={opensAt!} />;
  if (id && screen === "fill") return <FillPage key={`${userId}:${teamId}:${id}:${occurrenceId ?? ""}`} {...context} id={id} occurrenceId={occurrenceId} />;
  const manage = screen === "manage" && access.canManage;
  // Duo / wide: open form details inside the library split, not a standalone page.
  if (id && screen === "details") {
    return <LibraryDetailsRoute key={`${userId}:${teamId}:details:${id}`} {...context} id={id} canManage={access.canManage}
      initialTab={tab === "activity" ? "Activity" : undefined} />;
  }
  return <LibraryPage key={`${userId}:${teamId}:${manage}`} {...context} canManage={access.canManage} manage={manage} />;
}

/** Wide / Duo: always open details inside the library split. Phones: full details page. */
function LibraryDetailsRoute({ teamId, userId, id, canManage, initialTab }: FormContext & { canManage: boolean; initialTab?: DetailTab }) {
  const { width, height } = useWindowDimensions();
  const { spanned, iconRailEdge, systemBarEdge } = useFormDisplay();
  const duo = Boolean(spanned || iconRailEdge || systemBarEdge);
  const embed = usesFormLibrarySplit(width, height, { duo, openingDetails: true });
  if (embed) return <LibraryPage teamId={teamId} userId={userId} canManage={canManage} manage={false} focusId={id} />;
  return <DetailsPage teamId={teamId} userId={userId} id={id} canManage={canManage} initialTab={initialTab} />;
}

function Page({ title, subtitle, children, footer, aside }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; aside?: ReactNode }) {
  const theme = useTheme();
  const { scrollEnabled, setLocked } = useFormScrollLockState();
  const { sceneInsetLeft, sceneInsetRight } = useFormDisplay();
  return (
    <FormScrollLockProvider setLocked={setLocked}>
    <SafeAreaView edges={["bottom"]} style={[styles.page, { backgroundColor: theme.surface }]} testID="workspace-forms-screen">
      <FormScreenBand onBack={back} />
      <View style={[styles.stage, aside ? styles.stageSplit : null, { paddingLeft: 16 + sceneInsetLeft, paddingRight: 16 + sceneInsetRight }]} testID={aside ? "forms-split" : undefined}>
        <View style={styles.main}>
          <View style={styles.pageHeader} testID="forms-page-header">
            <View style={[styles.iconTile, { backgroundColor: theme.soft }]}>
              <FileText size={formCardChrome.headerGlyph} color={theme.accent} />
            </View>
            <View style={styles.flex}>
              <AppText variant="sectionTitle" color={theme.ink} accessibilityRole="header" numberOfLines={2}>{title}</AppText>
              {subtitle ? <AppText variant="supporting" color={theme.secondary} numberOfLines={2}>{subtitle}</AppText> : null}
            </View>
          </View>
          <ScrollView style={styles.body} scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            contentContainerStyle={styles.bodyContent} automaticallyAdjustKeyboardInsets={!aside}>
            <View style={styles.content}>{children}</View>
          </ScrollView>
          {footer ? <View style={[styles.pageFooter, { borderTopColor: theme.border }]}>{footer}</View> : null}
        </View>
        {aside ? <SafeKeyboardAvoidingView behavior="padding" automaticOffset style={styles.aside}>{aside}</SafeKeyboardAvoidingView> : null}
      </View>
    </SafeAreaView>
    </FormScrollLockProvider>
  );
}

function LiveBanner({ version }: { version: number }) {
  const theme = useTheme();
  return <View style={[styles.liveBanner, { backgroundColor: theme.soft, borderColor: theme.border }]} testID="forms-live-banner">
    <Info size={15} color={theme.plum} style={styles.liveIcon} />
    <AppText variant="supporting" color={theme.ink} style={styles.flex}>
      <AppText variant="supporting" color={theme.ink} style={styles.liveStrong}>This form is live (version {version}). </AppText>
      Your changes stay in a draft until you publish. Members keep using version {version} until then.
    </AppText>
  </View>;
}

function Loading() {
  const theme = useTheme();
  return <ActivityIndicator color={theme.accent} accessibilityLabel="Loading forms" testID="forms-loading" />;
}

function Notice({ message }: { message: string }) {
  const theme = useTheme();
  return <AppText variant="body" color={theme.secondary} testID="forms-notice">{message}</AppText>;
}

function Failure({ error, retry }: { error: unknown; retry?: () => void }) {
  const theme = useTheme();
  return <View style={styles.stack} accessibilityRole="alert" testID="forms-error">
    <AppText variant="body" color={theme.ink}>{errorText(error)}</AppText>
    {retry ? <Button label="Try again" variant="secondary" onPress={retry} /> : null}
  </View>;
}

function LibraryRow({ title, subtitle, label, onPress, testID }: { title: string; subtitle: string; label?: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ? `${label}: ${title}` : title} testID={testID}
      style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.iconTile, { backgroundColor: theme.soft }]}><FileText size={18} color={theme.plum} /></View>
      <View style={styles.flex}>
        <AppText variant="rowTitle" color={theme.ink} numberOfLines={2}>{title}</AppText>
        <AppText variant="supporting" color={theme.secondary} numberOfLines={2}>{subtitle}</AppText>
      </View>
      <ChevronRight size={18} color={theme.secondary} />
    </Pressable>
  );
}

function LibraryPage({ teamId, userId, canManage, manage, focusId }: Context & { canManage: boolean; manage: boolean; focusId?: string }) {
  const theme = useTheme();
  const client = useQueryClient();
  const key = formsKey(userId, teamId);
  const library = useQuery({ queryKey: key, queryFn: () => formsApi.library(teamId), networkMode: "always" });
  const prefix = draftRecoveryPrefix(userId, teamId);
  const recoveryKey = ["forms-recovered-drafts", prefix] as const;
  const localDrafts = useQuery({
    queryKey: recoveryKey,
    queryFn: async () => {
      const keys = (await AsyncStorage.getAllKeys()).filter((entry) => entry.startsWith(prefix));
      const records = await Promise.all(keys.map((entry) => loadDraftRecovery(AsyncStorage, entry, decodeURIComponent(entry.slice(prefix.length)))));
      return records.flatMap((record) => record ? [{ ...record.base, definition: record.definition }] : []);
    },
    enabled: canManage,
    networkMode: "always",
  });
  const refetchLocal = localDrafts.refetch;
  useFocusEffect(useCallback(() => {
    if (canManage) void refetchLocal();
  }, [canManage, refetchLocal]));
  const isUnavailable = library.isError && canUseLocalDrafts(library.error);
  const drafts = new Map((library.data?.drafts ?? []).map((draft) => [draft.id, draft]));
  const recovered = ((library.isError && !isUnavailable ? [] : localDrafts.data) ?? [])
    .filter((draft) => !library.isSuccess || drafts.has(draft.id));
  for (const draft of recovered) drafts.set(draft.id, draft);
  const recoveredIds = new Set(recovered.map((draft) => draft.id));
  const published = library.isSuccess ? library.data.published : [];
  const publishedIds = new Set(published.map((form) => form.formId));
  const showDrafts = canManage && (library.isSuccess || isUnavailable || library.isPending);
  const stats = library.data?.stats ?? {};
  const entries: FormLibraryEntry[] = [
    ...published.map((form): FormLibraryEntry => ({
      id: form.formId,
      status: "Published",
      responseCount: canManage ? stats[form.formId]?.responseCount : undefined,
      archived: Boolean(drafts.get(form.formId)?.archivedAt),
      definition: form.definition,
      updatedAt: form.publishedAt,
      version: form.version,
    })),
    ...(showDrafts ? [...drafts.values()].filter((draft) => !publishedIds.has(draft.id)).map((draft): FormLibraryEntry => ({
      id: draft.id,
      status: "Draft",
      archived: Boolean(draft.archivedAt),
      definition: draft.definition,
      updatedAt: draft.updatedAt,
    })) : []),
  ];
  entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  // Everyone sees published forms. Managers also see drafts here; archived stays under the footer / Manage.
  const listed = manage
    ? entries
    : canManage
      ? entries.filter((entry) => !entry.archived)
      : entries.filter((entry) => entry.status === "Published" && !entry.archived);
  const hiddenCount = entries.length - listed.length;
  const [creating, setCreating] = useState(false);
  const [createStep, setCreateStep] = useState<"start" | "templates">("start");
  const openCreate = (step: "start" | "templates" = "start") => { setCreateStep(step); setCreating(true); };
  const [senecaOpen, setSenecaOpen] = useState(false);
  const create = useMutation({
    mutationFn: (definition: FormDefinition) => formsApi.create(teamId, definition),
    onSuccess: (draft) => {
      setCreating(false);
      setSenecaOpen(false);
      client.setQueryData([...key, "draft", draft.id], draft);
      void client.invalidateQueries({ queryKey: key });
      openForm(teamId, "draft", draft.id);
    },
    onError: () => {
      setCreating(false);
      void client.invalidateQueries({ queryKey: key });
    },
  });
  const { archive, duplicate, remove, deleteTarget, askDelete, cancelDelete } = useFormActions({
    teamId, userId, onDuplicated: (draft) => openForm(teamId, "draft", draft.id),
  });
  return <>
  <FormLibraryView teamId={teamId} userId={userId} mode={manage ? "manage" : "library"} hiddenCount={hiddenCount} entries={listed} canManage={canManage} pending={!library.isSuccess}
    duplicating={duplicate.isPending} focusId={focusId}
    onBack={focusId || manage ? () => backToLibrary(teamId) : back}
    onOpen={(action, id, responseId) => {
      if (action === "details") {
        showForm(teamId, "details", id, responseId);
        return;
      }
      openForm(teamId, action === "edit" ? "draft" : action, id, responseId);
    }}
    onDuplicate={(entry) => duplicate.mutate(entry)}
    onArchive={(entry, archived) => archive.mutate({ id: entry.id, archived })}
    onManage={() => showForm(teamId, "manage", "")}
    onDelete={askDelete}
    onCreate={canManage ? () => openCreate() : undefined}
    onTemplates={canManage ? () => openCreate("templates") : undefined}
    create={canManage && library.isSuccess
      ? <NewFormButton onPress={() => openCreate()} disabled={create.isPending} loading={create.isPending} />
      : undefined}
    notice={<>
      {create.isError ? <Failure error={create.error} /> : null}
      {duplicate.isError ? <Failure error={duplicate.error} /> : null}
      {archive.isError ? <Failure error={archive.error} /> : null}
      {library.isPending && !entries.length ? <Loading /> : null}
      {library.isError ? <Failure error={library.error} retry={() => void library.refetch()} /> : null}
    </>}
  />
  {canManage ? <FormCreateSheet visible={creating} startAt={createStep} busy={create.isPending} onClose={() => setCreating(false)} onPick={(definition) => create.mutate(definition)} onSeneca={() => { setCreating(false); setSenecaOpen(true); }} /> : null}
  {canManage ? <SenecaGenerateFormSheet visible={senecaOpen} teamId={teamId} saving={create.isPending} error={create.isError ? errorText(create.error) : null}
    onClose={() => setSenecaOpen(false)} onCreate={(definition) => create.mutate(definition)} /> : null}
  {canManage ? <DeleteFormDialog target={deleteTarget} remove={remove} onCancel={cancelDelete} /> : null}
  </>;
}

/** Archive, duplicate and delete for a form, shared by the Library and the Details page. */
function useFormActions({ teamId, userId, onDuplicated, onRemoved }: Context & {
  onDuplicated: (draft: FormDraft) => void; onRemoved?: () => void;
}) {
  const client = useQueryClient();
  const key = formsKey(userId, teamId);
  const recoveryKey = ["forms-recovered-drafts", draftRecoveryPrefix(userId, teamId)] as const;
  const [deleteTarget, setDeleteTarget] = useState<FormLibraryEntry>();
  const archive = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) => formsApi.archive(teamId, id, archived),
    onSuccess: () => void client.invalidateQueries({ queryKey: key, exact: true }),
  });
  const duplicate = useMutation({
    mutationFn: (entry: FormLibraryEntry) => {
      const title = entry.definition.title.trim() || "Untitled form";
      return formsApi.create(teamId, { ...entry.definition, title: `${title} (copy)`.slice(0, 300) });
    },
    onSuccess: (draft) => {
      client.setQueryData([...key, "draft", draft.id], draft);
      void client.invalidateQueries({ queryKey: key });
      onDuplicated(draft);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => formsApi.delete(teamId, id),
    networkMode: "always",
    onSuccess: async (_result, id) => {
      const draftKey = [...key, "draft", id];
      const responsesKey = [...key, "responses", id];
      await Promise.all([
        client.cancelQueries({ queryKey: key, exact: true }),
        client.cancelQueries({ queryKey: recoveryKey }),
      ]);
      client.setQueryData<FormLibrary>(key, (current) => current && ({
        ...current,
        drafts: current.drafts.filter((draft) => draft.id !== id),
        published: current.published.filter((form) => form.formId !== id),
      }));
      client.setQueryData<FormDraft[]>(recoveryKey, (current) => current?.filter((draft) => draft.id !== id));
      client.removeQueries({ queryKey: draftKey });
      client.removeQueries({ queryKey: responsesKey });
      client.removeQueries({ queryKey: [...key, "published", id] });
      await writeDraftRecovery(AsyncStorage, draftRecoveryKey(userId, teamId, id), null).catch(() => undefined);
      setDeleteTarget(undefined);
      void client.invalidateQueries({ queryKey: key, exact: true });
      onRemoved?.();
    },
  });
  const askDelete = (entry: FormLibraryEntry) => { remove.reset(); setDeleteTarget(entry); };
  const cancelDelete = () => {
    if (remove.isPending) return;
    setDeleteTarget(undefined);
    remove.reset();
  };
  return { archive, duplicate, remove, deleteTarget, askDelete, cancelDelete };
}

function DeleteFormDialog({ target, remove, onCancel }: {
  target?: FormLibraryEntry; remove: ReturnType<typeof useFormActions>["remove"]; onCancel: () => void;
}) {
  const theme = useTheme();
  if (!target) return null;
  return <Modal transparent animationType="fade" supportedOrientations={[...MODAL_SUPPORTED_ORIENTATIONS]} onRequestClose={onCancel}>
    <View style={styles.overlay}>
      <View style={[styles.dialog, { backgroundColor: theme.surface }]} accessibilityViewIsModal testID="forms-delete-dialog">
        <AppText variant="sectionTitle" color={theme.ink} accessibilityRole="header">Delete this form?</AppText>
        <AppText variant="body" color={theme.secondary}>
          This permanently deletes “{target.definition.title.trim() || "Untitled form"}”, including any published versions and responses.
        </AppText>
        {remove.isError ? <Failure error={remove.error} /> : null}
        <View style={styles.actions}>
          <Button label="Cancel" variant="secondary" onPress={onCancel} disabled={remove.isPending} />
          <Button label="Delete" variant="destructive" onPress={() => { if (!remove.isPending) remove.mutate(target.id); }}
            loading={remove.isPending} disabled={remove.isPending} testID="forms-delete-confirm" />
        </View>
      </View>
    </View>
  </Modal>;
}

/** One published or draft form: responses and the main actions. Phones show it as a page. */
function DetailsPage({ teamId, userId, id, canManage, initialTab }: FormContext & { canManage: boolean; initialTab?: DetailTab }) {
  const theme = useTheme();
  const key = formsKey(userId, teamId);
  const library = useQuery({ queryKey: key, queryFn: () => formsApi.library(teamId), networkMode: "always" });
  const { archive, duplicate, remove, deleteTarget, askDelete, cancelDelete } = useFormActions({
    teamId, userId, onDuplicated: (draft) => openForm(teamId, "draft", draft.id), onRemoved: back,
  });
  const form = library.data?.published.find((item) => item.formId === id);
  const draft = library.data?.drafts.find((item) => item.id === id);
  const stats = library.data?.stats ?? {};
  const entry: FormLibraryEntry | undefined = form ? {
    id, status: "Published", archived: Boolean(draft?.archivedAt), definition: form.definition, updatedAt: form.publishedAt,
    version: form.version, responseCount: canManage ? stats[id]?.responseCount : undefined,
  } : draft && canManage ? { id, status: "Draft", archived: Boolean(draft.archivedAt), definition: draft.definition, updatedAt: draft.updatedAt } : undefined;
  const { sceneInsetLeft, sceneInsetRight } = useFormDisplay();
  return <SafeAreaView edges={["bottom"]} style={[styles.page, styles.detailsScreen, { backgroundColor: theme.surface }]} testID="workspace-forms-screen">
    <FormScreenBand onBack={() => backToLibrary(teamId)} testID="forms-details-header" />
    <View style={[styles.stage, { paddingLeft: 16 + sceneInsetLeft, paddingRight: 16 + sceneInsetRight }]} testID="forms-details">
      {library.isPending ? <Loading /> : library.isError ? <Failure error={library.error} retry={() => void library.refetch()} />
        : !entry ? <Notice message="This form isn't available." />
          : <FormDetails teamId={teamId} userId={userId} entry={entry} canManage={canManage} initialTab={initialTab} duplicating={duplicate.isPending}
            onOpen={(action, formId, responseId) => openForm(teamId, action === "edit" ? "draft" : action, formId, responseId)}
            onDuplicate={(item) => duplicate.mutate(item)} onArchive={(item, archived) => archive.mutate({ id: item.id, archived })}
            onDelete={askDelete} />}
      {archive.isError ? <Failure error={archive.error} /> : null}
    </View>
    {canManage ? <DeleteFormDialog target={deleteTarget} remove={remove} onCancel={cancelDelete} /> : null}
  </SafeAreaView>;
}

function canUseLocalDrafts(error: unknown) {
  return !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
}

function DraftPage({ teamId, userId, id }: FormContext) {
  const storageKey = draftRecoveryKey(userId, teamId, id);
  const query = useQuery({
    queryKey: [...formsKey(userId, teamId), "draft", id],
    queryFn: () => formsApi.draft(teamId, id),
    networkMode: "always",
    retry: false,
  });
  const recovery = useQuery({
    queryKey: ["forms-draft-recovery", storageKey],
    queryFn: () => loadDraftRecovery(AsyncStorage, storageKey, id),
    networkMode: "always",
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  if (recovery.isPending || query.isPending) return <Page title="Form editor"><Loading /></Page>;
  if (recovery.isError) return <Page title="Form editor"><Failure error={recovery.error} retry={() => void recovery.refetch()} /></Page>;
  if (query.isError && !canUseLocalDrafts(query.error)) {
    return <Page title="Form editor"><Failure error={query.error} retry={() => void query.refetch()} /></Page>;
  }
  const initial = query.data ?? recovery.data?.base;
  if (!initial) return <Page title="Form editor"><Failure error={query.error ?? new Error("Draft not found.")} retry={() => void query.refetch()} /></Page>;
  return <DraftEditor {...{ teamId, userId, id, initial, storageKey }} recovery={recovery.data} />;
}

function DraftEditor({ teamId, userId, id, initial, recovery, storageKey }: FormContext & {
  initial: FormDraft; recovery: FormDraftRecovery | null; storageKey: string;
}) {
  const client = useQueryClient();
  const key = formsKey(userId, teamId);
  const [sync] = useState(() => createFormDraftAutosave(initial, recovery, {
    write: (value) => writeDraftRecovery(AsyncStorage, storageKey, value),
    save: (revision, definition) => formsApi.save(teamId, id, revision, definition),
    latest: () => formsApi.draft(teamId, id),
    onSaved: (draft) => {
      client.setQueryData([...key, "draft", id], draft);
      client.setQueryData<FormLibrary>(key, (library) => library
        ? { ...library, drafts: [draft, ...library.drafts.filter((item) => item.id !== draft.id)] } : undefined);
    },
    isConflict: (error) => error instanceof ApiError && error.status === 409,
    isRejected: (error) => error instanceof ApiError && [400, 401, 403, 404, 413, 422].includes(error.status),
  }));
  const [recoveredOnOpen] = useState(!!recovery);
  const state = useSyncExternalStore(sync.subscribe, sync.getSnapshot);
  const { definition, dirty, conflict } = state;
  const library = useQuery({ queryKey: key, queryFn: () => formsApi.library(teamId), networkMode: "always" });
  const live = library.data?.published.find((form) => form.formId === id);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  // Wide landscape screens show a live phone beside the editor instead of a separate preview page.
  const split = fitsFormPhoneSplit(windowWidth, windowHeight);
  const [previewRequested, setPreview] = useState(false);
  const preview = previewRequested && !split;
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [announcement, setAnnouncement] = useState<string>();
  const [confirmPublish, setConfirmPublish] = useState(false);
  const exclusive = useRef(false);
  useEffect(() => {
    sync.activate();
    if (recoveredOnOpen) void sync.retryLocal();
    return () => sync.deactivate();
  }, [sync, recoveredOnOpen]);
  const publish = useMutation({
    mutationFn: async () => {
      const saved = await sync.flush();
      const form = await formsApi.publish(teamId, id, saved.revision);
      await sync.recordPublished({ ...saved, revision: saved.revision + 1, updatedAt: form.publishedAt });
      return form;
    },
    onSuccess: (form) => {
      setConfirmPublish(false);
      setAnnouncement(`Version ${form.version} published.`);
      void client.invalidateQueries({ queryKey: key, exact: true });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409 && !sync.getSnapshot().conflict) sync.markConflict(error);
      setConfirmPublish(false);
    },
    onSettled: () => { exclusive.current = false; },
  });
  const reload = useMutation({
    mutationFn: (keepEdits: boolean) => sync.loadLatest(keepEdits),
    onSuccess: (_, keepEdits) => {
      setAnnouncement(keepEdits ? "Your draft was saved." : "Latest saved draft loaded.");
      setConfirmPublish(false);
      publish.reset();
    },
    onSettled: () => { exclusive.current = false; },
  });
  const saveDraft = useMutation({
    mutationFn: () => sync.flush(),
    onSuccess: () => setAnnouncement("Draft saved."),
    onSettled: () => { exclusive.current = false; },
  });
  const pending = publish.isPending || reload.isPending || saveDraft.isPending;
  // Edits stay journaled on this device, but only "Save draft" sends them to the workspace.
  const leave = useConfirmLeave(dirty || pending);
  const discardEdits = () => {
    void writeDraftRecovery(AsyncStorage, storageKey, null).catch(() => undefined).finally(leave.discard);
  };
  const [overwrite, setOverwrite] = useState(false);
  const retry = () => {
    reload.reset();
    void sync.retryLocal();
    void sync.flush().catch(() => {});
  };
  const resolve = (keepEdits: boolean) => {
    if (exclusive.current || sync.getSnapshot().saving) return;
    exclusive.current = true;
    setOverwrite(false);
    reload.mutate(keepEdits);
  };
  const status = conflict ? (state.local ? "Draft conflict · edits kept on this device" : "Draft conflict · edits not kept on this device")
    : state.saving ? "Saving draft…"
    : state.storageError && dirty ? "Couldn't keep a copy on this device"
    : dirty ? "Unsaved changes" : "Draft saved";
  return (
    <Page title={preview ? "Form preview" : "Form editor"} subtitle={preview ? "Test answers are not saved" : status}
      aside={split ? <FormPhonePreview teamId={teamId} definition={definition} /> : undefined}
      footer={
        <View style={styles.stack}>
          {announcement ? <Notice message={announcement} /> : null}
          {!conflict && (state.error || publish.isError || reload.isError || state.storageError) ? <Failure error={reload.error ?? publish.error ?? state.error ?? state.storageError} retry={(dirty || state.storageError) && !pending && !state.saving ? retry : undefined} /> : null}
          {confirmPublish && !preview ? <>
            <Notice message={live ? `This publishes version ${live.version + 1}. Members switch to it right away, and earlier responses keep the version they answered.` : "Your latest edits will be saved and published. Previous responses keep the version they answered."} />
            <View style={styles.footerRow}>
              <View style={styles.footerSlot}>
                <Button variant="secondary" size="md" fullWidth label="Cancel" onPress={() => setConfirmPublish(false)} disabled={pending} />
              </View>
              <View style={styles.footerSlot}>
                <Primary fullWidth label="Publish now" onPress={() => {
                  if (exclusive.current) return;
                  exclusive.current = true;
                  publish.mutate();
                }} disabled={pending || conflict} loading={publish.isPending} testID="forms-confirm-publish" />
              </View>
            </View>
          </> : <View style={styles.footerRow}>
            {!preview ? <View style={styles.footerSlot}>
              <Button variant="secondary" size="md" fullWidth label={saveDraft.isPending || state.saving ? "Saving…" : "Save draft"}
                onPress={() => { if (!exclusive.current) saveDraft.mutate(); }}
                disabled={!dirty || pending || state.saving || conflict} loading={saveDraft.isPending}
                testID="forms-save-draft" />
            </View> : null}
            {split ? null : <View style={styles.footerSlot}>
              <Button variant="secondary" size="md" fullWidth label={preview ? "Return to editor" : "Preview"} disabled={pending}
                onPress={() => { setAnswers({}); setPreview(!preview); }} testID="forms-preview-toggle" />
            </View>}
            {!preview ? <View style={styles.footerSlot}>
              <Primary fullWidth label={live ? `Publish v${live.version + 1}` : "Publish"} onPress={() => setConfirmPublish(true)} disabled={pending || conflict} testID="forms-publish" />
            </View> : null}
          </View>}
        </View>
      }>
      {leave.request && !pending ? <LeaveNotice cancel={leave.cancel} discard={discardEdits} message="Your unsaved changes will be discarded. Use Save draft to keep them." /> : null}
      {live && !preview ? <LiveBanner version={live.version} /> : null}
      {conflict ? <View style={styles.stack}>
        <Notice message="Someone saved this draft elsewhere. Use the workspace version or replace it with your local edits." />
        {state.storageError ? <Failure error={state.storageError} retry={() => void sync.retryLocal()} /> : null}
        {reload.isError ? <Failure error={reload.error} /> : null}
        <Button variant="secondary" label="Discard my edits and load latest" onPress={() => resolve(false)} disabled={pending || state.saving} testID="forms-reload-latest" />
        {dirty ? overwrite ? <View style={styles.actions}>
          <Button variant="ghost" label="Cancel" onPress={() => setOverwrite(false)} disabled={pending} />
          <Primary label="Replace workspace draft" onPress={() => resolve(true)} disabled={pending || state.saving} testID="forms-replace-workspace-draft" />
        </View> : <Button variant="secondary" label="Keep my edits" onPress={() => setOverwrite(true)} disabled={pending || state.saving} /> : null}
      </View> : null}
      {preview ? <FormTakingBody teamId={teamId} definition={definition} answers={answers} onChange={(field, value) => updateAnswer(setAnswers, field, value, definition)} preview /> :
        <FormDesigner definition={definition} onChange={(next) => {
          if (exclusive.current) return;
          sync.edit(normalizeDefinition(next));
          setAnnouncement(undefined);
          setConfirmPublish(false);
          publish.reset();
        }} disabled={pending} />}
    </Page>
  );
}

function updateAnswer(
  setAnswers: React.Dispatch<React.SetStateAction<FormAnswers>>, field: string, value: FormAnswer | undefined,
  definition: FormDefinition,
) {
  setAnswers((current) => applyAnswer(definition, current, field, value));
}

function NotOpenYet({ teamId, userId, id, opensAt }: FormContext & { id: string; opensAt: string }) {
  const theme = useTheme();
  const query = useQuery({ queryKey: [...formsKey(userId, teamId), "published", id], queryFn: () => formsApi.published(teamId, id) });
  return <Page title={query.data?.definition.title || "Not open yet"} footer={<Primary label="Back" onPress={back} testID="forms-not-open-back" />}>
    <View style={styles.stack} testID="forms-not-open">
      <AppText variant="rowTitle" color={theme.ink}>Not open yet</AppText>
      <AppText variant="body" color={theme.secondary}>{opensLabel(opensAt)}. Come back then to complete it.</AppText>
    </View>
  </Page>;
}

function FillPage({ teamId, userId, id, occurrenceId }: FormContext & { occurrenceId?: string }) {
  const query = useQuery({ queryKey: [...formsKey(userId, teamId), "published", id], queryFn: () => formsApi.published(teamId, id) });
  // Forms with completion checkboxes and scheduled occurrences resume from the newest saved progress:
  // this device's journal or the workspace copy.
  const savesProgress = query.data ? hasCompletionFields(query.data.definition) || Boolean(occurrenceId) : false;
  const resume = useQuery({
    queryKey: [...formsKey(userId, teamId), "progress", id, occurrenceId ?? ""],
    enabled: savesProgress,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const versionId = query.data!.versionId;
      const local = readLocalProgress(await AsyncStorage.getItem(progressKey(userId, teamId, id, occurrenceId)).catch(() => null));
      const server = await formsApi.progress(teamId, id, occurrenceId).catch(() => null);
      return pickProgress(local, server, versionId) ?? { versionId, answers: {} as FormAnswers, updatedAt: "" };
    },
  });
  if (query.isPending || (savesProgress && resume.isPending)) return <Page title="Open form"><Loading /></Page>;
  if (query.isError && !query.data) return <Page title="Open form"><Failure error={query.error} retry={() => void query.refetch()} /></Page>;
  if (!query.data) return <Page title="Open form"><Notice message="This form isn't published." /></Page>;
  return <FillForm teamId={teamId} userId={userId} id={id} initial={query.data} loadLatest={() => query.refetch()}
    resumed={resume.data?.answers} occurrenceId={occurrenceId} />;
}

function FillForm({ teamId, userId, id, initial, loadLatest, resumed, occurrenceId }: FormContext & {
  initial: FormPublished; loadLatest: () => Promise<{ data?: FormPublished; isSuccess: boolean }>; resumed?: FormAnswers;
  occurrenceId?: string;
}) {
  const client = useQueryClient();
  const theme = useTheme();
  const submitting = useRef(false);
  // Pin the version and keep answers across query refreshes.
  const [form, setForm] = useState(initial);
  const [answers, setAnswers] = useState<FormAnswers>(() => resumed ?? {});
  const savesProgress = hasCompletionFields(form.definition) || Boolean(occurrenceId);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "device">("idle");
  const touched = useRef(Object.keys(resumed ?? {}).length > 0);
  const storageKey = progressKey(userId, teamId, id, occurrenceId);
  const [busyFields, setBusyFields] = useState<ReadonlySet<string>>(() => new Set());
  const [clientId, setClientId] = useState(() => formId("submission"));
  const submit = useMutation({
    mutationFn: () => formsApi.respond(teamId, id, form.versionId, clientId, answers, occurrenceId ? { occurrenceId } : undefined),
    onSettled: () => { submitting.current = false; },
    onSuccess: () => {
      void AsyncStorage.removeItem(storageKey).catch(() => {});
      void client.invalidateQueries({ queryKey: [...formsKey(userId, teamId), "responses", id] });
      void client.invalidateQueries({ queryKey: formsKey(userId, teamId), exact: true });
      // A completed occurrence leaves the Agenda as open work.
      void client.invalidateQueries({ queryKey: ["forms", teamId, "occurrences"] });
    },
  });
  const reload = useMutation({
    mutationFn: async () => {
      const result = await loadLatest();
      if (!result.isSuccess || !result.data) throw new Error("Couldn't load the latest version.");
      return result.data;
    },
    onSuccess: (latest) => {
      void AsyncStorage.removeItem(storageKey).catch(() => {});
      void formsApi.clearProgress(teamId, id, occurrenceId).catch(() => {});
      touched.current = false;
      setForm(latest); setClientId(formId("submission")); setAnswers({}); setBusyFields(new Set()); submit.reset(); },
  });
  const pending = submit.isPending || reload.isPending;
  const capturePending = busyFields.size > 0;
  // Only a newer published version needs "load latest"; other conflicts (already completed, closed) just explain themselves.
  const changed = submit.error instanceof ApiError && submit.error.status === 409 && submit.error.body?.error?.code === "STALE_VERSION";
  const uncertain = submit.isError && (!(submit.error instanceof ApiError) || submit.error.status >= 500);
  // Progress is saved as you go for completion forms and scheduled work, so leaving never loses answers.
  const leave = useConfirmLeave(!submit.isSuccess && (pending || capturePending || (!savesProgress && Object.keys(answers).length > 0)));
  const blocker = missingRequired(form.definition, answers);
  const submitted = submit.isSuccess;
  useEffect(() => {
    if (!savesProgress || submitted) return;
    const hasAnswers = Object.keys(answers).length > 0;
    if (!hasAnswers && !touched.current) return;
    touched.current = true;
    const updatedAt = new Date().toISOString();
    void (hasAnswers
      ? AsyncStorage.setItem(storageKey, JSON.stringify({ versionId: form.versionId, answers, updatedAt }))
      : AsyncStorage.removeItem(storageKey)).catch(() => {});
    setSaveState("saving");
    let live = true;
    const timer = setTimeout(() => {
      void (hasAnswers
        ? formsApi.saveProgress(teamId, id, form.versionId, answers, occurrenceId)
        : formsApi.clearProgress(teamId, id, occurrenceId)
      ).then(() => { if (live) setSaveState("saved"); }, () => { if (live) setSaveState("device"); });
    }, 900);
    return () => { live = false; clearTimeout(timer); };
  }, [answers, savesProgress, submitted, form.versionId, storageKey, teamId, id, occurrenceId]);
  if (submit.isSuccess) return <Page title={occurrenceId ? "Completed" : "Response submitted"} subtitle={form.definition.title} footer={<Primary label="Done" onPress={back} testID="forms-submitted-done" />}>
    <Notice message="Your response was saved to the workspace." />
  </Page>;
  const saveLabel = saveState === "saving" ? "Saving progress…" : saveState === "saved" ? "Progress saved"
    : saveState === "device" ? "Saved on this device" : "Progress saves automatically";
  const footerMessage = capturePending ? "Finish or remove pending captures before submitting."
    : blocker && !changed ? "Complete all required fields"
      : savesProgress ? saveLabel : undefined;
  return <FormCompletionSession
    key={form.versionId}
    teamId={teamId}
    definition={form.definition}
    answers={answers}
    onChange={(field, value) => {
      updateAnswer(setAnswers, field, value, form.definition);
      if (submit.isError) submit.reset();
    }}
    onCaptureBusy={(field, busy) => {
      setBusyFields((current) => {
        if (current.has(field) === busy) return current;
        const updated = new Set(current);
        if (busy) updated.add(field);
        else updated.delete(field);
        return updated;
      });
    }}
    disabled={pending || changed || uncertain}
    onClose={back}
    footerMessage={footerMessage}
    leaveNotice={leave.request && !pending ? <LeaveNotice cancel={leave.cancel} discard={leave.discard} /> : null}
    notice={<>
      {submit.isError || reload.isError ? <Failure error={reload.error ?? submit.error} /> : null}
      {uncertain ? <AppText variant="meta" color={theme.secondary}>Retry to check or finish sending without submitting twice.</AppText> : null}
    </>}
    secondaryAction={savesProgress && !changed ? { label: "Save & exit", onPress: back } : undefined}
    reloadAction={changed ? { label: "Load latest version", onPress: () => reload.mutate(), disabled: pending } : undefined}
    submitLabel={uncertain ? "Retry submission" : "Submit response"}
    submitDisabled={pending || capturePending || Boolean(blocker)}
    submitLoading={submit.isPending}
    onSubmit={() => {
      if (submitting.current || pending || capturePending || blocker) return;
      submitting.current = true;
      submit.mutate();
    }}
  />;
}

function ResponsesPage({ teamId, userId, id }: FormContext) {
  const query = useQuery({ queryKey: [...formsKey(userId, teamId), "responses", id], queryFn: () => formsApi.responses(teamId, id) });
  return <Page title="Responses">
    {query.isPending ? <Loading /> : query.isError ? <Failure error={query.error} retry={() => void query.refetch()} /> : query.data.length ? query.data.map((response) => (
      <LibraryRow key={response.id} title={response.submittedByName || "Workspace member"} subtitle={dateLabel(response.submittedAt)} testID={`forms-response-${response.id}`} onPress={() => openForm(teamId, "response", id, response.id)} />
    )) : <Notice message="Nothing has been submitted yet." />}
  </Page>;
}

function ResponsePage({ teamId, userId, id, responseId }: FormContext & { responseId: string }) {
  const theme = useTheme();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const responsesKey = [...formsKey(userId, teamId), "responses", id] as const;
  const query = useQuery({ queryKey: [...responsesKey, responseId], queryFn: () => formsApi.response(teamId, id, responseId) });
  const remove = useMutation({
    mutationFn: () => formsApi.deleteResponse(teamId, id, responseId),
    networkMode: "always",
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: responsesKey });
      client.setQueryData<FormResponse[]>(responsesKey, (current) => current?.filter((response) => response.id !== responseId));
      client.removeQueries({ queryKey: [...responsesKey, responseId] });
      void client.invalidateQueries({ queryKey: responsesKey, exact: true });
      setConfirming(false);
      back();
    },
  });
  const cancel = () => {
    if (remove.isPending) return;
    setConfirming(false);
    remove.reset();
  };
  if (query.isPending) return <Page title="Response"><Loading /></Page>;
  if (query.isError) return <Page title="Response"><Failure error={query.error} retry={() => void query.refetch()} /></Page>;
  const response = query.data;
  return <>
    <Page title={response.definition.title} subtitle={`${response.submittedByName || "Workspace member"} · ${dateLabel(response.submittedAt)}`}
      footer={<View style={styles.actions}>
        <Button size="sm" variant="secondary" label="Delete response" onPress={() => { remove.reset(); setConfirming(true); }} testID="forms-response-delete" />
      </View>}>
      <FormAnswerFields teamId={teamId} definition={response.definition} answers={response.answers} />
    </Page>
    {confirming ? <Modal transparent animationType="fade" supportedOrientations={[...MODAL_SUPPORTED_ORIENTATIONS]} onRequestClose={cancel}>
      <View style={styles.overlay}>
        <View style={[styles.dialog, { backgroundColor: theme.surface }]} accessibilityViewIsModal testID="forms-response-delete-dialog">
          <AppText variant="sectionTitle" color={theme.ink} accessibilityRole="header">Delete response?</AppText>
          <AppText variant="body" color={theme.secondary}>
            This permanently deletes the response from {response.submittedByName || "this workspace member"}, including any attachments. The form and other responses are not affected.
          </AppText>
          {remove.isError ? <Failure error={remove.error} /> : null}
          <View style={styles.actions}>
            <Button label="Cancel" variant="secondary" onPress={cancel} disabled={remove.isPending} />
            <Button label="Delete response" variant="destructive" onPress={() => { if (!remove.isPending) remove.mutate(); }}
              loading={remove.isPending} disabled={remove.isPending} testID="forms-response-delete-confirm" />
          </View>
        </View>
      </View>
    </Modal> : null}
  </>;
}

function useConfirmLeave(blocked: boolean) {
  const navigation = useNavigation();
  const [request, setRequest] = useState<NavigationAction>();
  const [confirmed, setConfirmed] = useState(false);
  usePreventRemove(blocked && !confirmed, ({ data }) => setRequest(data.action));
  useEffect(() => {
    if (confirmed && request) {
      navigation.dispatch(request);
      setConfirmed(false);
      setRequest(undefined);
    }
  }, [confirmed, navigation, request]);
  useEffect(() => {
    if (!blocked) setRequest(undefined);
  }, [blocked]);
  return { request: blocked ? request : undefined, cancel: () => setRequest(undefined), discard: () => setConfirmed(true) };
}

function LeaveNotice({ cancel, discard, message = "Your unsaved changes will be discarded." }: { cancel: () => void; discard: () => void; message?: string }) {
  const theme = useTheme();
  return <Modal transparent animationType="fade" supportedOrientations={[...MODAL_SUPPORTED_ORIENTATIONS]} onRequestClose={cancel}>
    <View style={styles.overlay}>
      <View style={[styles.dialog, { backgroundColor: theme.surface }]} accessibilityViewIsModal testID="forms-discard-confirmation">
        <AppText variant="sectionTitle" color={theme.ink}>Leave without saving?</AppText>
        <Notice message={message} />
        <View style={styles.actions}>
          <Button label="Keep editing" variant="secondary" onPress={cancel} />
          <Button label="Discard and leave" variant="destructive" onPress={discard} />
        </View>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  detailsScreen: { overflow: "hidden", zIndex: 1 },
  flex: { flex: 1, minWidth: 0 },
  stage: { flex: 1, width: "100%", paddingVertical: 12 },
  stageSplit: { flexDirection: "row", gap: 12 },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  pageHeader: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 10 },
  pageFooter: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 8 },
  body: { flex: 1, minHeight: 0 },
  bodyContent: { flexGrow: 1 },
  content: { width: "100%", paddingVertical: formCardChrome.bodyPad, gap: 12 },
  aside: { alignItems: "center" },
  stack: { gap: 8 },
  newButton: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  footerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  footerSlot: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  liveBanner: { flexDirection: "row", gap: 8, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  liveIcon: { marginTop: 1 },
  liveStrong: { fontWeight: "700" },
  activity: { gap: 8, padding: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  row: { minHeight: 60, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 10 },
  iconTile: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(25,23,43,0.55)", padding: 20 },
  dialog: { width: "100%", maxWidth: 400, padding: 18, borderRadius: 16, gap: 12 },
});
