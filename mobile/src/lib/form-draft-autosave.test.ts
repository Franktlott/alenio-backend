import { expect, test } from "bun:test";
import type { FormDefinition, FormDraft } from "./forms";
import { createFormDraftAutosave, draftRecoveryKey, loadDraftRecovery, writeDraftRecovery, type FormDraftRecovery } from "./form-draft-autosave";

const definition = (title: string): FormDefinition => ({ title, description: "", sections: [] });
const draft = (revision: number, title: string): FormDraft => ({ id: "form", revision, updatedAt: "2026-12-12", definition: definition(title) });
const conflictError = new Error("revision conflict");

function setup(recovery: FormDraftRecovery | null = null, server = draft(1, "Original")) {
  let journal = recovery;
  const calls: number[] = [];
  const deps = {
    write: async (value: FormDraftRecovery | null) => { journal = value; },
    save: async (revision: number, next: FormDefinition) => {
      calls.push(revision);
      if (server.revision !== revision) throw conflictError;
      server = { ...server, definition: next, revision: revision + 1 };
      return server;
    },
    latest: async () => server,
    onSaved: () => {},
    isConflict: (error: unknown) => error === conflictError,
  };
  return { deps, calls, journal: () => journal, server: () => server };
}

test("serializes concurrent flushes and saves edits made while a request is in flight", async () => {
  const h = setup();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const sync = createFormDraftAutosave(h.server(), null, {
    ...h.deps,
    save: async (revision, next) => {
      if (revision === 1) { entered.resolve(); await release.promise; }
      return h.deps.save(revision, next);
    },
  });
  sync.edit(definition("First"));
  const saving = sync.flush();
  await entered.promise;
  sync.edit(definition("Second"));
  expect(sync.flush()).toBe(saving);
  expect(h.journal()?.definition.title).toBe("Second");
  release.resolve();
  expect((await saving).definition.title).toBe("Second");
  expect(h.calls).toEqual([1, 2]);
  expect(sync.getSnapshot().dirty).toBe(false);
  expect(h.journal()).toBeNull();
});

test("recovers an offline draft and flushes the restored definition", async () => {
  const h = setup();
  const offline = createFormDraftAutosave(h.server(), null, {
    ...h.deps,
    save: async () => { throw new Error("offline"); },
  });
  offline.edit(definition("On device"));
  await expect(offline.flush()).rejects.toThrow("offline");
  expect(offline.getSnapshot()).toMatchObject({ dirty: true, local: true, conflict: false });
  const recovery = h.journal()!;
  const reopened = createFormDraftAutosave(recovery.base, recovery, h.deps);
  expect(reopened.getSnapshot().definition.title).toBe("On device");
  expect((await reopened.flush()).revision).toBe(2);
  expect(h.journal()).toBeNull();
});

test("recognizes an acknowledged-on-server save and preserves newer local edits on reopen", async () => {
  const recovery = { base: draft(1, "Original"), pending: { revision: 1, definition: definition("First") }, definition: definition("Second") };
  const h = setup(recovery, draft(2, "First"));
  const sync = createFormDraftAutosave(h.server(), recovery, h.deps);
  expect(sync.getSnapshot()).toMatchObject({ dirty: true, conflict: false });
  await sync.flush();
  expect(h.calls).toEqual([2]);
  expect(h.server().definition.title).toBe("Second");
});

test("reverting while a save is in flight is itself a durable edit", async () => {
  const h = setup();
  const sync = createFormDraftAutosave(h.server(), null, h.deps);
  sync.edit(definition("Temporary"));
  const saving = sync.flush();
  sync.edit(definition("Original"));
  expect(h.journal()?.definition.title).toBe("Original");
  expect((await saving).definition.title).toBe("Original");
  expect(h.calls).toEqual([1, 2]);
});

test("handles a lost response without clearing edits or prompting to overwrite its own save", async () => {
  const h = setup();
  const sync = createFormDraftAutosave(h.server(), null, {
    ...h.deps,
    save: async (revision, next) => {
      const saved = await h.deps.save(revision, next);
      if (revision === 1) throw new Error("response lost");
      return saved;
    },
  });
  sync.edit(definition("First"));
  await expect(sync.flush()).rejects.toThrow("response lost");
  sync.edit(definition("Second"));
  expect((await sync.flush()).definition.title).toBe("Second");
  expect(h.calls).toEqual([1, 1, 2]);
});

test("keeps edits after a real conflict until the user confirms replacement", async () => {
  const h = setup(null, draft(2, "Other device"));
  const sync = createFormDraftAutosave(draft(1, "Original"), null, h.deps);
  sync.edit(definition("Local"));
  await expect(sync.flush()).rejects.toThrow("revision conflict");
  expect(sync.getSnapshot()).toMatchObject({ dirty: true, local: true, conflict: true });
  expect(h.journal()?.definition.title).toBe("Local");
  await expect(sync.flush()).rejects.toThrow("Resolve the draft conflict");
  expect(h.calls).toEqual([1]);
  expect((await sync.loadLatest(true)).definition.title).toBe("Local");
  expect(h.calls).toEqual([1, 2]);
  expect(h.journal()).toBeNull();
});

test("loading the workspace version discards only the local journal", async () => {
  const recovery = { base: draft(1, "Original"), definition: definition("Local") };
  const h = setup(recovery, draft(2, "Remote"));
  const sync = createFormDraftAutosave(h.server(), recovery, h.deps);
  expect(sync.getSnapshot().conflict).toBe(true);
  await sync.loadLatest(false);
  expect(sync.getSnapshot().definition.title).toBe("Remote");
  expect(h.calls).toEqual([]);
  expect(h.journal()).toBeNull();
});

test("a rejected payload does not block a corrected definition", async () => {
  const h = setup();
  const invalid = new Error("Invalid draft");
  const sync = createFormDraftAutosave(h.server(), null, {
    ...h.deps,
    isRejected: (error) => error === invalid,
    save: (revision, next) => next.title === "Invalid"
      ? Promise.reject(invalid) : h.deps.save(revision, next),
  });
  sync.edit(definition("Invalid"));
  await expect(sync.flush()).rejects.toThrow("Invalid draft");
  expect(h.journal()?.pending).toBeUndefined();
  sync.edit(definition("Corrected"));
  expect(sync.getSnapshot().error).toBeUndefined();
  expect((await sync.flush()).definition.title).toBe("Corrected");
});

test("remaining local edits are flagged when device storage and server saves both fail", async () => {
  const h = setup();
  const sync = createFormDraftAutosave(h.server(), null, {
    ...h.deps,
    write: async () => { throw new Error("storage full"); },
    save: async () => { throw new Error("offline"); },
  });
  sync.edit(definition("Unprotected"));
  await expect(sync.flush()).rejects.toThrow("offline");
  expect(sync.getSnapshot()).toMatchObject({ dirty: true, local: false });
  expect(sync.getSnapshot().storageError).toBeInstanceOf(Error);
});

test("waits for the current local write when reopening and isolates each user and workspace", async () => {
  const values = new Map<string, string>();
  const storage = {
    setItem: async (key: string, value: string) => { values.set(key, value); },
    removeItem: async (key: string) => { values.delete(key); },
    getItem: async (key: string) => values.get(key) ?? null,
  };
  const key = draftRecoveryKey("user:owner", "team", "form");
  void writeDraftRecovery(storage, key, { base: draft(1, "Original"), definition: definition("First") });
  void writeDraftRecovery(storage, key, { base: draft(1, "Original"), definition: definition("Newest") });
  expect((await loadDraftRecovery(storage, key, "form"))?.definition.title).toBe("Newest");
  for (const other of [
    draftRecoveryKey("user", "owner:team", "form"),
    draftRecoveryKey("user:owner", "team", "different"),
  ]) expect(await loadDraftRecovery(storage, other)).toBeNull();
});
