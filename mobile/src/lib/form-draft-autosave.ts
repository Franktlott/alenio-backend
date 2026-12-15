import type { FormDefinition, FormDraft } from "./forms";

type PendingSave = { revision: number; definition: FormDefinition };
export type FormDraftRecovery = { base: FormDraft; definition: FormDefinition; pending?: PendingSave; blocked?: boolean };
export type DraftSyncState = {
  base: FormDraft;
  definition: FormDefinition;
  dirty: boolean;
  local: boolean;
  saving: boolean;
  conflict: boolean;
  error?: unknown;
  storageError?: unknown;
};

type Dependencies = {
  write: (value: FormDraftRecovery | null) => Promise<void>;
  save: (revision: number, definition: FormDefinition) => Promise<FormDraft>;
  latest: () => Promise<FormDraft>;
  onSaved: (draft: FormDraft) => void;
  isConflict: (error: unknown) => boolean;
  isRejected?: (error: unknown) => boolean;
};

export const draftRecoveryPrefix = (userId: string, teamId: string) =>
  `forms-draft:v1:${encodeURIComponent(userId)}:${encodeURIComponent(teamId)}:`;
export const draftRecoveryKey = (userId: string, teamId: string, id: string) =>
  `${draftRecoveryPrefix(userId, teamId)}${encodeURIComponent(id)}`;

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function same(a: FormDefinition, b: FormDefinition) {
  return a === b || stable(a) === stable(b);
}

function matchesSave(draft: FormDraft, pending?: PendingSave) {
  return !!pending && draft.revision === pending.revision + 1 && same(draft.definition, pending.definition);
}

function hasDefinition(value: unknown): value is FormDefinition {
  if (!value || typeof value !== "object") return false;
  const { title, description, sections } = value as Partial<FormDefinition>;
  return typeof title === "string" && typeof description === "string" && Array.isArray(sections)
    && sections.every((section) => typeof section?.id === "string" && typeof section.title === "string"
      && Array.isArray(section.fields) && section.fields.every((field: unknown) => {
        if (!field || typeof field !== "object") return false;
        const { id, type, label, helpText, required } = field as Partial<FormDefinition["sections"][number]["fields"][number]>;
        return typeof id === "string" && typeof type === "string" && typeof label === "string"
          && typeof helpText === "string" && typeof required === "boolean";
      }));
}

export function readDraftRecovery(raw: string | null, id?: string): FormDraftRecovery | null {
  if (!raw) return null;
  try {
    const journal = JSON.parse(raw) as Partial<FormDraftRecovery> | null;
    const base = journal?.base;
    if (!base || typeof base.id !== "string" || (id !== undefined && base.id !== id)
      || !Number.isSafeInteger(base.revision) || base.revision < 1
      || typeof base.updatedAt !== "string" || !hasDefinition(base.definition)
      || !hasDefinition(journal?.definition)) return null;
    const pending = journal.pending;
    return {
      base,
      definition: journal.definition,
      ...(pending?.revision === base.revision && hasDefinition(pending.definition) ? { pending } : {}),
      ...(journal.blocked === true ? { blocked: true } : {}),
    };
  } catch {
    return null;
  }
}

// One serialized writer per draft, including across unmount/remount.
const writers = new Map<string, Promise<void>>();

export function writeDraftRecovery(
  storage: { setItem: (key: string, value: string) => Promise<void>; removeItem: (key: string) => Promise<void> },
  key: string,
  value: FormDraftRecovery | null,
) {
  const previous = writers.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() =>
    value ? storage.setItem(key, JSON.stringify(value)) : storage.removeItem(key),
  );
  writers.set(key, next);
  const cleanup = () => { if (writers.get(key) === next) writers.delete(key); };
  void next.then(cleanup, cleanup);
  return next;
}

export async function loadDraftRecovery(storage: { getItem: (key: string) => Promise<string | null> }, key: string, id?: string) {
  await writers.get(key)?.catch(() => {});
  return readDraftRecovery(await storage.getItem(key), id);
}

export function createFormDraftAutosave(initial: FormDraft, recovered: FormDraftRecovery | null, deps: Dependencies) {
  const base = recovered && recovered.base.revision > initial.revision ? recovered.base : initial;
  const definition = recovered?.definition ?? base.definition;
  let pending = recovered?.pending;
  const conflict = !same(initial.definition, definition) && !!recovered && (
    recovered.blocked === true || (initial.revision > recovered.base.revision && !matchesSave(initial, pending))
  );
  if (matchesSave(initial, pending)) pending = undefined;
  let state: DraftSyncState = {
    base,
    definition,
    dirty: !same(definition, base.definition) || !!pending,
    local: true,
    saving: false,
    conflict,
  };
  const listeners = new Set<() => void>();
  let writeGeneration = 0;
  let flushing: Promise<FormDraft> | undefined;
  let active = true;

  function update(patch: Partial<DraftSyncState>) {
    state = { ...state, ...patch };
    state.dirty = !same(state.definition, state.base.definition) || !!pending;
    for (const listener of listeners) listener();
  }

  function persist() {
    const generation = ++writeGeneration;
    const value = state.dirty ? { base: state.base, definition: state.definition, pending, blocked: state.conflict } : null;
    update({ local: !value, storageError: undefined });
    return deps.write(value).then(
      () => { if (generation === writeGeneration) update({ local: true }); },
      (storageError: unknown) => { if (generation === writeGeneration) update({ local: !value, storageError }); },
    );
  }

  function accept(draft: FormDraft) {
    pending = undefined;
    update({ base: draft, conflict: false, error: undefined });
    deps.onSaved(draft);
    return persist();
  }

  function flush(): Promise<FormDraft> {
    if (flushing) return flushing;
    if (!state.dirty) return Promise.resolve(state.base);
    if (state.conflict) return Promise.reject(new Error("Resolve the draft conflict before saving."));
    update({ saving: true, error: undefined });
    async function drain() {
      do {
        // Retry the same payload first if a previous request might have saved.
        const sent = pending ?? { revision: state.base.revision, definition: state.definition };
        pending = sent;
        await persist();
        let result: FormDraft;
        try {
          result = await deps.save(sent.revision, sent.definition);
        } catch (error) {
          if (!deps.isConflict(error)) {
            if (deps.isRejected?.(error)) {
              pending = undefined;
              if (active) await persist();
              if (active && !same(sent.definition, state.definition) && state.dirty) continue;
            }
            throw error;
          }
          const latest = await deps.latest();
          if (!matchesSave(latest, sent) && !same(latest.definition, state.definition)) {
            update({ conflict: true });
            if (active) void persist();
            throw error;
          }
          result = latest;
        }
        // Never replace current edits with an older response; only advance base.
        if (active) {
          if (same(state.definition, sent.definition)) update({ definition: result.definition });
          await accept(result);
        }
        else return result; // New editor will reconcile the journal and server.
      } while (state.dirty && active);
      return state.base;
    }
    const task = drain().catch((error: unknown) => {
      update({ error });
      throw error;
    }).finally(() => {
      flushing = undefined;
      update({ saving: false });
    });
    flushing = task;
    return task;
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    activate() { active = true; },
    deactivate() { active = false; },
    edit(next: FormDefinition) {
      if (same(next, state.definition)) return;
      update({ definition: next, error: deps.isRejected?.(state.error) ? undefined : state.error });
      void persist();
    },
    flush,
    retryLocal: persist,
    markConflict(error: unknown) {
      update({ conflict: true, error });
      void persist();
    },
    async loadLatest(keepEdits: boolean) {
      const latest = await deps.latest();
      if (!keepEdits) update({ definition: latest.definition });
      await accept(latest);
      if (keepEdits) return flush();
      if (state.storageError) throw state.storageError;
      return latest;
    },
    async recordPublished(form: FormDraft) {
      await accept(form);
    },
  };
}
