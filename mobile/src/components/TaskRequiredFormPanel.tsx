import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { FormAnswerFields } from "@/components/forms/FormAnswerFields";
import { FormTakingActions, FormTakingBody } from "@/components/forms/FormTaking";
import { ApiError } from "@/lib/api/api";
import { applyAnswer, hasCompletionFields, missingRequired } from "@/lib/form-answers";
import { formId as newFormClientId, formsApi, formsKey, type FormAnswers, type FormDefinition } from "@/lib/forms";
import { pickProgress, progressKey, readLocalProgress } from "@/lib/form-progress";
import { invalidateTaskCaches } from "@/lib/invalidate-task-caches";

const taskScope = (taskId: string) => `task:${taskId}`;

/** Embed a published form inside task detail — fill to complete, or read-only after submit. */
export function TaskRequiredFormPanel({
  teamId,
  userId,
  taskId,
  formId: requiredFormId,
  completed,
  canWrite,
  onSubmitted,
}: {
  teamId: string;
  userId: string;
  taskId: string;
  formId: string;
  completed: boolean;
  canWrite: boolean;
  onSubmitted?: () => void;
}) {
  if (completed) {
    return <CompletedTaskForm teamId={teamId} userId={userId} taskId={taskId} formId={requiredFormId} />;
  }
  if (!canWrite) {
    return (
      <View style={styles.card} testID="task-form-read-only-note">
        <Text style={styles.note}>This workspace is read-only, so the form cannot be submitted.</Text>
      </View>
    );
  }
  return (
    <OpenTaskForm
      teamId={teamId}
      userId={userId}
      taskId={taskId}
      formId={requiredFormId}
      onSubmitted={onSubmitted}
    />
  );
}

function CompletedTaskForm({
  teamId,
  userId,
  taskId,
  formId: requiredFormId,
}: {
  teamId: string;
  userId: string;
  taskId: string;
  formId: string;
}) {
  const query = useQuery({
    queryKey: [...formsKey(userId, teamId), "task-response", taskId],
    queryFn: () => formsApi.taskResponse(teamId, taskId),
  });

  if (query.isPending) {
    return (
      <View style={styles.card} testID="task-form-response-loading">
        <ActivityIndicator />
      </View>
    );
  }
  if (query.isError || !query.data) {
    return (
      <View style={styles.card} testID="task-form-response-missing">
        <Text style={styles.note}>The submitted response could not be loaded.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap} testID="task-form-response-readonly">
      <Text style={styles.sectionLabel}>Submitted response</Text>
      <FormAnswerFields
        teamId={teamId}
        definition={query.data.definition}
        answers={query.data.answers}
      />
    </View>
  );
}

function OpenTaskForm({
  teamId,
  userId,
  taskId,
  formId: requiredFormId,
  onSubmitted,
}: {
  teamId: string;
  userId: string;
  taskId: string;
  formId: string;
  onSubmitted?: () => void;
}) {
  const client = useQueryClient();
  const scope = taskScope(taskId);
  const published = useQuery({
    queryKey: [...formsKey(userId, teamId), "published", requiredFormId],
    queryFn: () => formsApi.published(teamId, requiredFormId),
  });
  const resume = useQuery({
    queryKey: [...formsKey(userId, teamId), "progress", requiredFormId, scope],
    enabled: published.isSuccess,
    queryFn: async () => {
      const versionId = published.data!.versionId;
      const local = readLocalProgress(
        await AsyncStorage.getItem(progressKey(userId, teamId, requiredFormId, scope)).catch(() => null),
      );
      const server = await formsApi.progress(teamId, requiredFormId, scope).catch(() => null);
      return pickProgress(local, server, versionId) ?? { versionId, answers: {} as FormAnswers, updatedAt: "" };
    },
  });

  if (published.isPending || (published.isSuccess && resume.isPending)) {
    return (
      <View style={styles.card} testID="task-form-loading">
        <ActivityIndicator />
      </View>
    );
  }
  if (published.isError || !published.data) {
    return (
      <View style={styles.card} testID="task-form-missing">
        <Text style={styles.note}>This form is unavailable. Ask a leader to publish it again.</Text>
      </View>
    );
  }

  return (
    <TaskFormFill
      teamId={teamId}
      userId={userId}
      taskId={taskId}
      formId={requiredFormId}
      versionId={published.data.versionId}
      definition={published.data.definition}
      initialAnswers={resume.data?.answers ?? {}}
      onReload={() => published.refetch()}
      onCompleted={() => {
        void client.invalidateQueries({ queryKey: ["task", taskId, teamId] });
        invalidateTaskCaches(client, teamId);
        void client.invalidateQueries({ queryKey: [...formsKey(userId, teamId), "task-response", taskId] });
        onSubmitted?.();
      }}
    />
  );
}

function TaskFormFill({
  teamId,
  userId,
  taskId,
  formId: requiredFormId,
  versionId,
  definition,
  initialAnswers,
  onReload,
  onCompleted,
}: {
  teamId: string;
  userId: string;
  taskId: string;
  formId: string;
  versionId: string;
  definition: FormDefinition;
  initialAnswers: FormAnswers;
  onReload: () => Promise<unknown>;
  onCompleted: () => void;
}) {
  const submitting = useRef(false);
  const [answers, setAnswers] = useState<FormAnswers>(initialAnswers);
  const [busyFields, setBusyFields] = useState<ReadonlySet<string>>(() => new Set());
  const [clientId] = useState(() => newFormClientId("submission"));
  const [formVersionId, setFormVersionId] = useState(versionId);
  const [formDefinition, setFormDefinition] = useState(definition);
  const scope = taskScope(taskId);
  const storageKey = progressKey(userId, teamId, requiredFormId, scope);
  const savesProgress = hasCompletionFields(formDefinition);
  const touched = useRef(Object.keys(initialAnswers).length > 0);

  const submit = useMutation({
    mutationFn: () =>
      formsApi.respond(teamId, requiredFormId, formVersionId, clientId, answers, { taskId }),
    onSettled: () => {
      submitting.current = false;
    },
    onSuccess: async () => {
      await AsyncStorage.removeItem(storageKey).catch(() => undefined);
      onCompleted();
    },
  });

  const reload = useMutation({
    mutationFn: async () => formsApi.published(teamId, requiredFormId),
    onSuccess: (latest) => {
      void AsyncStorage.removeItem(storageKey).catch(() => undefined);
      void formsApi.clearProgress(teamId, requiredFormId, scope).catch(() => undefined);
      touched.current = false;
      setFormVersionId(latest.versionId);
      setFormDefinition(latest.definition);
      setAnswers({});
      setBusyFields(new Set());
      submit.reset();
      void onReload();
    },
  });

  useEffect(() => {
    if (!savesProgress || submit.isSuccess) return;
    const hasAnswers = Object.keys(answers).length > 0;
    if (!hasAnswers && !touched.current) return;
    touched.current = true;
    const updatedAt = new Date().toISOString();
    void (hasAnswers
      ? AsyncStorage.setItem(storageKey, JSON.stringify({ versionId: formVersionId, answers, updatedAt }))
      : AsyncStorage.removeItem(storageKey)).catch(() => undefined);
    const timer = setTimeout(() => {
      void (hasAnswers
        ? formsApi.saveProgress(teamId, requiredFormId, formVersionId, answers, scope)
        : formsApi.clearProgress(teamId, requiredFormId, scope)
      ).catch(() => undefined);
    }, 900);
    return () => clearTimeout(timer);
  }, [answers, savesProgress, submit.isSuccess, formVersionId, storageKey, teamId, requiredFormId, scope]);

  const blocker = missingRequired(formDefinition, answers);
  const capturePending = busyFields.size > 0;
  const pending = submit.isPending || reload.isPending;
  const stale =
    submit.error instanceof ApiError
    && submit.error.status === 409
    && submit.error.body?.error?.code === "STALE_VERSION";
  const errorMessage =
    submit.error instanceof ApiError
      ? submit.error.body?.error?.message ?? submit.error.message
      : submit.isError
        ? "Could not submit. Try again."
        : null;

  return (
    <View style={styles.wrap} testID="task-required-form">
      <Text style={styles.sectionLabel}>Complete form</Text>
      <FormTakingBody
        teamId={teamId}
        definition={formDefinition}
        answers={answers}
        onChange={(field, value) => {
          setAnswers((current) => applyAnswer(formDefinition, current, field, value));
          if (submit.isError) submit.reset();
        }}
        onCaptureBusy={(field, busy) => {
          setBusyFields((current) => {
            if (current.has(field) === busy) return current;
            const next = new Set(current);
            if (busy) next.add(field);
            else next.delete(field);
            return next;
          });
        }}
        disabled={pending || stale}
      />
      {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}
      <FormTakingActions
        definition={formDefinition}
        answers={answers}
        notice={
          capturePending ? (
            <Text style={styles.hint}>Finish or remove pending captures before submitting.</Text>
          ) : blocker && !stale ? (
            <Text style={styles.hint}>Complete all required fields</Text>
          ) : null
        }
      >
        {stale ? (
          <Button
            label="Load latest version"
            variant="secondary"
            fullWidth
            onPress={() => reload.mutate()}
            loading={reload.isPending}
            testID="task-form-reload"
          />
        ) : (
          <Button
            label="Submit & complete task"
            fullWidth
            disabled={pending || capturePending || Boolean(blocker)}
            loading={submit.isPending}
            onPress={() => {
              if (submitting.current || pending || capturePending || blocker) return;
              submitting.current = true;
              submit.mutate();
            }}
            testID="task-form-submit-complete"
          />
        )}
      </FormTakingActions>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14, marginTop: 8 },
  card: {
    marginTop: 8,
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: "#94A3B8",
  },
  note: { fontSize: 14, lineHeight: 20, color: "#64748B", textAlign: "center" },
  hint: { fontSize: 12, lineHeight: 16, color: "#64748B" },
  error: { fontSize: 13, lineHeight: 18, color: "#B42318" },
});
