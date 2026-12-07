/**
 * @file editor-store.yjs.collab.test.ts
 * @description Regression coverage for the collab slice's per-page doc REBUILD.
 *
 * A Y.Doc is a UNION CRDT with one persistent clientID, so reusing ONE doc
 * across collab rooms leaks its struct/tombstone history between pages: page A's
 * sections bleed into page B, AND (worse) the tombstones from leaving A replay
 * when A is revisited — DELETING A's content and projecting it empty. `connect()`
 * must REBUILD the doc (fresh clientID) when switching pages, not merely clear
 * it. These tests assert the observable effect (no section bleed on a switch; a
 * same-page reconnect preserves content). The `@hocuspocus/provider` module is
 * mocked so no websocket is opened.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as Y from "yjs";

const mocks = vi.hoisted(() => ({
  providers: [] as Array<{ configuration: Record<string, unknown>; destroy: ReturnType<typeof vi.fn> }>,
  snapshots: new Map<string, { update: Uint8Array; authorityEpoch: number | null }>(),
  quarantined: new Map<string, {
    update: Uint8Array;
    authorityEpoch: number | null;
    quarantineKey: string;
    documentKey: string;
    quarantinedAt: number;
  }>(),
  authorityEpoch: 1,
  quarantineFailure: null as Error | null,
  liveLoadFailure: null as Error | null,
  quarantineLoadFailure: null as Error | null,
  quarantineNeverSettles: false,
}));

vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    configuration: Record<string, unknown>;
    synced = false;
    destroy = vi.fn();
    setAwarenessField = vi.fn();
    constructor(config: Record<string, unknown>) {
      this.configuration = config;
      mocks.providers.push(this);
    }
  }
  return { HocuspocusProvider };
});

vi.mock("@/lib/editor/yjs/offline-update-store", () => ({
  OFFLINE_STORAGE_TIMEOUT_MS: 3_000,
  offlineDocumentKey: (userId: string | undefined, pageId: string) => `${userId ?? "anonymous"}:${pageId}`,
  saveOfflineUpdate: vi.fn(async (key: string, update: Uint8Array, authorityEpoch: number) => {
    mocks.snapshots.set(key, { update: update.slice(), authorityEpoch });
  }),
  loadOfflineUpdate: vi.fn(async (key: string) => {
    if (mocks.liveLoadFailure) throw mocks.liveLoadFailure;
    return mocks.snapshots.get(key) ?? null;
  }),
  clearOfflineUpdate: vi.fn(async (key: string) => { mocks.snapshots.delete(key); }),
  quarantineOfflineUpdate: vi.fn(async (
    key: string,
    record: { update: Uint8Array; authorityEpoch: number | null },
  ) => {
    if (mocks.quarantineNeverSettles) return new Promise(() => undefined);
    if (mocks.quarantineFailure) throw mocks.quarantineFailure;
    const quarantineKey = `quarantine:${key}:test`;
    const quarantined = {
      ...record,
      update: record.update.slice(),
      quarantineKey,
      documentKey: key,
      quarantinedAt: 1,
    };
    mocks.quarantined.set(quarantineKey, quarantined);
    mocks.snapshots.delete(key);
    return quarantined;
  }),
  loadLatestQuarantinedOfflineUpdate: vi.fn(async (key: string) => {
    if (mocks.quarantineLoadFailure) throw mocks.quarantineLoadFailure;
    return [...mocks.quarantined.values()].find((record) => record.documentKey === key) ?? null;
  }),
  clearQuarantinedOfflineUpdate: vi.fn(async (key: string) => {
    mocks.quarantined.delete(key);
  }),
}));

import {
  COLLAB_INITIAL_CONNECT_TIMEOUT_MS,
  createYjsEditorStore,
} from "@/store/editor-store.yjs";
import {
  clearOfflineUpdate,
  clearQuarantinedOfflineUpdate,
  loadOfflineUpdate,
  offlineDocumentKey,
  saveOfflineUpdate,
} from "@/lib/editor/yjs/offline-update-store";
import { COLLAB_YDOC_SCHEMA_VERSION, pageToYDoc } from "@/lib/editor/yjs/page-ydoc";
import { createUndoGesture } from "@/lib/editor/undo-gesture";
import type { Page } from "@/types";

function pageWith(id: string, sectionIds: string[]): Page {
  return {
    id,
    owner_id: "owner",
    title: `Page ${id}`,
    sections: sectionIds.map((sid, i) => ({
      id: sid,
      type: "about" as const,
      label: `Section ${sid}`,
      show: true,
      sort_order: i,
      layout: "card" as const,
      content: { text: sid, alignment: "left" as const },
    })),
  } as Page;
}

async function waitForProviderCount(count: number): Promise<void> {
  await vi.waitFor(() => { expect(mocks.providers).toHaveLength(count); });
}

describe("collab slice — per-page doc rebuild (cross-room leakage / revisit-deletion guard)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorityEpoch = 1;
    mocks.quarantineFailure = null;
    mocks.liveLoadFailure = null;
    mocks.quarantineLoadFailure = null;
    mocks.quarantineNeverSettles = false;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        authorityEpoch: mocks.authorityEpoch,
        schemaVersion: COLLAB_YDOC_SCHEMA_VERSION,
      }),
    }));
    mocks.providers.length = 0;
    mocks.snapshots.clear();
    mocks.quarantined.clear();
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("empties the doc when connecting to a DIFFERENT page (no section bleed)", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    expect(collab).not.toBeNull();

    // Connected to page A, with A's sections hydrated into the shared doc.
    void collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(1);
    store.getState().setPage(pageWith("page-A", ["a1", "a2"]));
    expect(store.getState().page?.sections?.map((s) => s.id)).toEqual(["a1", "a2"]);

    // Switch to page B: the doc must be reset FIRST so A's sections can't merge
    // into B's room. (B's own content would arrive from the server afterwards;
    // the provider is mocked here, so the doc is simply left empty.)
    void collab.getState().connect({ pageId: "page-B", token: "t" });
    await waitForProviderCount(2);

    const sectionsAfter = store.getState().page?.sections ?? [];
    expect(sectionsAfter).toHaveLength(0);
    // Explicitly: NONE of page A's section ids survive into page B's doc.
    expect(sectionsAfter.some((s) => s.id === "a1" || s.id === "a2")).toBe(false);
  });

  it("does NOT reset on a same-page reconnect (preserves the doc)", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;

    void collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(1);
    store.getState().setPage(pageWith("page-A", ["a1", "a2"]));

    // Reconnect to the SAME page (e.g. after a dropped socket) — content stays.
    void collab.getState().connect({ pageId: "page-A", token: "t" });

    expect(store.getState().page?.sections?.map((s) => s.id)).toEqual(["a1", "a2"]);
  });

  it("keeps one undo step per edit, and one per undo gesture, on the doc rebuilt for another page", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const steps = () => store.temporal.getState().pastStates.length;

    void collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(1);
    store.getState().setPage(pageWith("page-A", ["a1"]));
    void collab.getState().connect({ pageId: "page-B", token: "t" });
    await waitForProviderCount(2);
    store.getState().setPage(pageWith("page-B", ["b1"]));

    // Where a step ends is decided by a listener on the doc, so the rebuilt doc needs it too.
    store.getState().updatePage({ title: "One" });
    store.getState().updatePage({ title: "Two" });
    expect(steps()).toBe(2);

    const gesture = createUndoGesture();
    for (const color of ["#111111", "#222222", "#333333"]) {
      gesture.run(() => { store.getState().updateSection("b1", { background_color: color }); });
    }
    expect(steps()).toBe(3);
    store.temporal.getState().undo();
    expect(store.getState().page?.sections?.[0]?.background_color).toBeUndefined();
    expect(store.getState().page?.title).toBe("Two");
  });

  it("rebuilds the doc before joining a newer generation of the same page", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;

    const firstConnection = collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(1);
    store.getState().setPage(pageWith("page-A", ["old-generation"]));

    const firstProvider = mocks.providers[0]!.configuration as {
      onAuthenticationFailed: (payload: { reason: string }) => void;
      onSynced: (payload: { state: boolean }) => void;
    };
    firstProvider.onSynced({ state: true });
    await firstConnection;
    firstProvider.onAuthenticationFailed({ reason: "authority generation changed" });
    mocks.authorityEpoch = 2;

    void collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(2);

    const secondProvider = mocks.providers[1]!.configuration as {
      document: Y.Doc;
      name: string;
    };
    expect(secondProvider.name).toBe("page-A:2:v6");
    expect(secondProvider.document.getArray("sections")).toHaveLength(0);
    expect(store.getState().page?.sections).toEqual([]);
  });

  it("ignores a superseded provider's late synced callback", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;

    const firstConnection = collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(1);
    const firstProvider = mocks.providers[0]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
    };

    const secondConnection = collab.getState().connect({ pageId: "page-B", token: "t" });
    await firstConnection;
    await waitForProviderCount(2);
    firstProvider.onSynced({ state: true });

    expect(collab.getState().status).toBe("connecting");
    expect(collab.getState().synced).toBe(false);

    const secondProvider = mocks.providers[1]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
    };
    secondProvider.onSynced({ state: true });
    await secondConnection;
    expect(collab.getState().status).toBe("synced");
  });

  it("ignores every stateful callback from a superseded provider", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;

    const firstConnection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const firstProvider = mocks.providers[0]!.configuration as {
      onStatus: (payload: { status: "connected" | "disconnected" }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
      onStateless: (payload: { payload: string }) => void;
    };

    const secondConnection = collab.getState().connect({
      pageId: "page-B",
      token: "t",
      user: { id: "user-1" },
    });
    await firstConnection;
    await waitForProviderCount(2);
    const secondProvider = mocks.providers[1]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
    };
    secondProvider.onSynced({ state: true });
    await secondConnection;
    vi.mocked(saveOfflineUpdate).mockClear();

    firstProvider.onStatus({ status: "disconnected" });
    firstProvider.onUnsyncedChanges({ number: 7 });
    firstProvider.onStateless({
      payload: JSON.stringify({ type: "sync-health", ok: false, reason: "old-provider" }),
    });
    await Promise.resolve();

    expect(collab.getState()).toMatchObject({
      connection: "connected",
      pendingChanges: 0,
      saveHealth: "ok",
      saveHealthReason: null,
    });
    expect(saveOfflineUpdate).not.toHaveBeenCalled();
  });

  it("retries a transient live-key read failure and allows a later page switch", async () => {
    vi.mocked(loadOfflineUpdate).mockRejectedValueOnce(new Error("temporary IndexedDB failure"));
    const store = createYjsEditorStore();
    const collab = store.collab;
    const user = { id: "user-1" };

    const firstConnection = collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(1);
    store.getState().setPage(pageWith("page-A", ["a1"]));
    const firstProvider = mocks.providers[0]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    firstProvider.onSynced({ state: true });
    await firstConnection;
    await vi.waitFor(() => { expect(loadOfflineUpdate).toHaveBeenCalledTimes(2); });
    await vi.waitFor(() => { expect(collab.getState().saveHealth).toBe("ok"); });

    store.getState().updateSection("a1", { label: "Durable after retry" });
    firstProvider.onUnsyncedChanges({ number: 1 });
    await vi.waitFor(() => { expect(saveOfflineUpdate).toHaveBeenCalled(); });

    const secondConnection = collab.getState().connect({ pageId: "page-B", token: "t", user });
    await waitForProviderCount(2);
    const secondProvider = mocks.providers[1]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
    };
    secondProvider.onSynced({ state: true });
    await expect(secondConnection).resolves.toBeUndefined();
  });

  it("lets a page switch retry a recovery fence after the eager retry also failed", async () => {
    vi.mocked(loadOfflineUpdate)
      .mockRejectedValueOnce(new Error("initial IndexedDB failure"))
      .mockRejectedValueOnce(new Error("eager retry failure"));
    const store = createYjsEditorStore();
    const collab = store.collab;
    const user = { id: "user-1" };

    const firstConnection = collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(1);
    const firstProvider = mocks.providers[0]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    firstProvider.onSynced({ state: true });
    await firstConnection;
    await vi.waitFor(() => { expect(loadOfflineUpdate).toHaveBeenCalledTimes(2); });

    store.getState().updatePage({ title: "Held behind recovery fence" });
    firstProvider.onUnsyncedChanges({ number: 1 });
    const secondConnection = collab.getState().connect({ pageId: "page-B", token: "t", user });
    await waitForProviderCount(2);
    expect(loadOfflineUpdate).toHaveBeenCalledTimes(4);
    expect(saveOfflineUpdate).toHaveBeenCalled();

    const secondProvider = mocks.providers[1]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
    };
    secondProvider.onSynced({ state: true });
    await expect(secondConnection).resolves.toBeUndefined();
  });

  it("quarantines a stale draft discovered by the page-switch recovery retry", async () => {
    const staleDoc = new Y.Doc();
    staleDoc.getMap("meta").set("id", "page-A");
    staleDoc.getMap("__collab_authority").set("epoch", 1);
    mocks.snapshots.set("user-1:page-A", {
      update: Y.encodeStateAsUpdate(staleDoc),
      authorityEpoch: 1,
    });
    vi.mocked(loadOfflineUpdate)
      .mockRejectedValueOnce(new Error("initial IndexedDB failure"))
      .mockRejectedValueOnce(new Error("eager retry failure"));
    mocks.authorityEpoch = 2;
    const store = createYjsEditorStore();
    const collab = store.collab;
    const user = { id: "user-1" };

    const firstConnection = collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(1);
    const firstProvider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    firstProvider.document.getMap("__collab_authority").set("epoch", 2);
    firstProvider.onSynced({ state: true });
    await firstConnection;
    await vi.waitFor(() => { expect(loadOfflineUpdate).toHaveBeenCalledTimes(2); });
    store.getState().updatePage({ title: "Current generation edit" });
    firstProvider.onUnsyncedChanges({ number: 1 });

    const secondConnection = collab.getState().connect({ pageId: "page-B", token: "t", user });
    await waitForProviderCount(2);
    expect(mocks.snapshots.has("user-1:page-A")).toBe(true);
    expect([...mocks.quarantined.values()]).toEqual([
      expect.objectContaining({ documentKey: "user-1:page-A", authorityEpoch: 1 }),
    ]);

    const secondProvider = mocks.providers[1]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
    };
    secondProvider.onSynced({ state: true });
    await expect(secondConnection).resolves.toBeUndefined();
  });

  it("blocks a page switch when pending edits cannot be stored durably", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const user = { id: "user-1" };

    void collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(1);
    store.getState().setPage(pageWith("page-A", ["a1"]));
    const firstProvider = mocks.providers[0]!.configuration as {
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    firstProvider.onUnsyncedChanges({ number: 1 });
    store.getState().updateSection("a1", { label: "Must survive" });
    vi.mocked(saveOfflineUpdate).mockRejectedValueOnce(new Error("storage full"));

    await expect(collab.getState().connect({ pageId: "page-B", token: "t", user }))
      .rejects.toThrow("could not be saved");

    expect(store.getState().page?.id).toBe("page-A");
    expect(store.getState().page?.sections?.[0]?.label).toBe("Must survive");
    expect(mocks.providers[0]!.destroy).not.toHaveBeenCalled();
    expect(collab.getState().status).toBe("error");
  });

  it("bounds a page switch when browser storage never settles", async () => {
    vi.useFakeTimers();
    const store = createYjsEditorStore();
    const collab = store.collab;

    void collab.getState().connect({ pageId: "page-A", token: "t", user: { id: "user-1" } });
    await waitForProviderCount(1);
    store.getState().setPage(pageWith("page-A", ["a1"]));
    collab.setState({ pendingChanges: 1 });
    vi.mocked(saveOfflineUpdate).mockImplementationOnce(() => new Promise(() => undefined));

    const switching = collab.getState().connect({
      pageId: "page-B",
      token: "t",
      user: { id: "user-1" },
    });
    const rejected = expect(switching).rejects.toThrow("could not be saved");
    await vi.advanceTimersByTimeAsync(3_001);
    await rejected;

    expect(mocks.providers[0]!.destroy).not.toHaveBeenCalled();
    expect(store.getState().page?.id).toBe("page-A");
  });

  it("always tears down on disconnect when browser storage never settles", async () => {
    vi.useFakeTimers();
    const store = createYjsEditorStore();
    const collab = store.collab;

    void collab.getState().connect({ pageId: "page-A", token: "t", user: { id: "user-1" } });
    await waitForProviderCount(1);
    collab.setState({ pendingChanges: 1 });
    vi.mocked(saveOfflineUpdate).mockImplementationOnce(() => new Promise(() => undefined));

    collab.getState().disconnect();
    await vi.advanceTimersByTimeAsync(3_001);

    expect(mocks.providers[0]!.destroy).toHaveBeenCalledOnce();
    expect(collab.getState().status).toBe("idle");
  });

  it("reconnects the same page while an earlier disconnect snapshot is still pending", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const user = { id: "user-1" };
    const firstConnection = collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(1);
    const firstProvider = mocks.providers[0]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
    };
    firstProvider.onSynced({ state: true });
    await firstConnection;
    collab.setState({ pendingChanges: 1 });

    let releaseSnapshot!: () => void;
    vi.mocked(saveOfflineUpdate).mockImplementationOnce(() => new Promise<void>((resolve) => {
      releaseSnapshot = resolve;
    }));
    collab.getState().disconnect();
    expect(collab.getState().status).toBe("idle");

    const reconnect = collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(2);
    const secondProvider = mocks.providers[1]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
    };
    secondProvider.onSynced({ state: true });
    await reconnect;
    releaseSnapshot();
    await Promise.resolve();

    expect(mocks.providers[0]!.destroy).toHaveBeenCalledOnce();
    expect(mocks.providers[1]!.destroy).not.toHaveBeenCalled();
    expect(collab.getState().status).toBe("synced");
  });

  it("restores unsent edits after an offline page switch", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const user = { id: "user-1" };

    void collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(1);
    store.getState().setPage(pageWith("page-A", ["a1"]));
    const firstProvider = mocks.providers[0]!.configuration as {
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    firstProvider.onUnsyncedChanges({ number: 1 });
    store.getState().updateSection("a1", { label: "Offline edit" });
    await Promise.resolve();

    void collab.getState().connect({ pageId: "page-B", token: "t", user });
    void collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(2);

    const reconnect = mocks.providers.at(-1)!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
    };
    reconnect.document.getMap("__collab_authority").set("epoch", 1);
    reconnect.onSynced({ state: true });

    expect(store.getState().page?.sections?.[0]?.label).toBe("Offline edit");
  });

  it("quarantines and refuses to merge a draft from an older authority epoch", async () => {
    const staleDoc = new Y.Doc();
    staleDoc.getMap("meta").set("id", "page-A");
    staleDoc.getMap("meta").set("title", "Stale title");
    staleDoc.getMap("__collab_authority").set("epoch", 1);
    mocks.snapshots.set("user-1:page-A", {
      update: Y.encodeStateAsUpdate(staleDoc),
      authorityEpoch: 1,
    });

    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
      onStateless: (payload: { payload: string }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    provider.document.getMap("meta").set("id", "page-A");
    provider.document.getMap("meta").set("title", "Current title");
    provider.document.getMap("__collab_authority").set("epoch", 2);
    provider.onSynced({ state: true });
    await connection;

    expect(store.getState().page?.title).toBe("Current title");
    expect(collab.getState().saveHealthReason).toBe("stale-offline-draft");
    await vi.waitFor(() => { expect(mocks.quarantined.size).toBe(1); });
    expect(mocks.snapshots.has("user-1:page-A")).toBe(false);
    expect(collab.getState().staleDraft).not.toBeNull();

    // A later live edit reuses the normal key without replacing the immutable
    // quarantine record.
    store.getState().updatePage({ title: "New live edit" });
    provider.onUnsyncedChanges({ number: 1 });
    await vi.waitFor(() => {
      expect(mocks.snapshots.has("user-1:page-A")).toBe(true);
    });
    expect(mocks.quarantined.size).toBe(1);
  });

  it("still preserves a live-key draft when the separate quarantine lookup fails", async () => {
    const staleDoc = new Y.Doc();
    staleDoc.getMap("meta").set("id", "page-A");
    staleDoc.getMap("meta").set("title", "Only offline copy");
    staleDoc.getMap("__collab_authority").set("epoch", 1);
    mocks.snapshots.set("user-1:page-A", {
      update: Y.encodeStateAsUpdate(staleDoc),
      authorityEpoch: 1,
    });
    mocks.quarantineLoadFailure = new Error("quarantine index unavailable");

    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
    };
    provider.document.getMap("__collab_authority").set("epoch", 2);
    provider.onSynced({ state: true });
    await connection;

    await vi.waitFor(() => { expect(mocks.quarantined.size).toBe(1); });
    expect(mocks.snapshots.has("user-1:page-A")).toBe(false);
    expect(collab.getState().staleDraft).not.toBeNull();
  });

  it("does not reuse a live key when its recovery read fails", async () => {
    mocks.liveLoadFailure = new Error("live key read failed");
    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    provider.document.getMap("__collab_authority").set("epoch", 1);
    provider.onSynced({ state: true });
    await connection;
    store.getState().updatePage({ title: "Must remain in memory" });
    provider.onUnsyncedChanges({ number: 1 });
    await Promise.resolve();

    expect(saveOfflineUpdate).not.toHaveBeenCalled();
    expect(collab.getState()).toMatchObject({
      saveHealth: "error",
      saveHealthReason: "offline-storage",
    });
    expect(collab.getState().error).toContain("could not be checked");
  });

  it("keeps a failed stale-draft quarantine downloadable and write-fences its live key", async () => {
    const staleDoc = new Y.Doc();
    staleDoc.getMap("meta").set("id", "page-A");
    staleDoc.getMap("meta").set("title", "Recover me");
    staleDoc.getMap("__collab_authority").set("epoch", 1);
    const staleRecord = {
      update: Y.encodeStateAsUpdate(staleDoc),
      authorityEpoch: 1,
    };
    mocks.snapshots.set("user-1:page-A", staleRecord);
    mocks.quarantineFailure = new Error("IndexedDB quota exceeded");

    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
      onStateless: (payload: { payload: string }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    provider.document.getMap("meta").set("id", "page-A");
    provider.document.getMap("meta").set("title", "Current title");
    provider.document.getMap("__collab_authority").set("epoch", 2);
    provider.onSynced({ state: true });
    await connection;
    await vi.waitFor(() => {
      expect(collab.getState().error).toContain("could not be quarantined");
    });

    expect(collab.getState().staleDraft).not.toBeNull();
    store.getState().updatePage({ title: "New current edit" });
    provider.onUnsyncedChanges({ number: 1 });
    await Promise.resolve();

    // The stale bytes remain at the active key and the new edit is held in
    // memory until the user explicitly resolves the recovery draft.
    expect(mocks.snapshots.get("user-1:page-A")).toBe(staleRecord);
    expect(saveOfflineUpdate).not.toHaveBeenCalled();

    const vector = Y.encodeStateVector(provider.document);
    provider.onStateless({
      payload: JSON.stringify({
        type: "sync-health",
        ok: true,
        durableStateVector: btoa(String.fromCharCode(...vector)),
      }),
    });
    await Promise.resolve();
    expect(mocks.snapshots.get("user-1:page-A")).toBe(staleRecord);

    collab.getState().staleDraft!.discard();
    await vi.waitFor(() => { expect(saveOfflineUpdate).toHaveBeenCalledOnce(); });
    expect(mocks.snapshots.get("user-1:page-A")?.authorityEpoch).toBe(2);
  });

  it("bounds a hanging quarantine so Dismiss can resume durable writes", async () => {
    const staleDoc = new Y.Doc();
    staleDoc.getMap("meta").set("id", "page-A");
    staleDoc.getMap("__collab_authority").set("epoch", 1);
    mocks.snapshots.set("user-1:page-A", {
      update: Y.encodeStateAsUpdate(staleDoc),
      authorityEpoch: 1,
    });
    mocks.quarantineNeverSettles = true;

    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    provider.document.getMap("__collab_authority").set("epoch", 2);
    provider.onSynced({ state: true });
    await connection;
    store.getState().updatePage({ title: "Current generation" });
    provider.onUnsyncedChanges({ number: 1 });
    collab.getState().staleDraft!.discard();

    await new Promise((resolve) => { setTimeout(resolve, 3_001); });
    await Promise.resolve();
    expect(saveOfflineUpdate).toHaveBeenCalledOnce();
    expect(mocks.snapshots.get("user-1:page-A")?.authorityEpoch).toBe(2);
    expect(collab.getState().staleDraft).toBeNull();
  }, 10_000);

  it("clears a local draft only after a durable server vector covers it", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
      onStateless: (payload: { payload: string }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    provider.document.getMap("__collab_authority").set("epoch", 1);
    provider.onSynced({ state: true });
    await connection;

    store.getState().updatePage({ title: "Durable title" });
    provider.onUnsyncedChanges({ number: 1 });
    await Promise.resolve();
    expect(mocks.snapshots.has("user-1:page-A")).toBe(true);

    const vector = Y.encodeStateVector(provider.document);
    const base64 = btoa(String.fromCharCode(...vector));
    provider.onStateless({
      payload: JSON.stringify({ type: "sync-health", ok: true, durableStateVector: base64 }),
    });
    await Promise.resolve();

    expect(mocks.snapshots.has("user-1:page-A")).toBe(false);
  });

  it("does not resurrect the recovery banner after Dismiss (quarantine succeeds)", async () => {
    // A cross-epoch draft with real content is preserved for recovery.
    const staleDoc = new Y.Doc();
    staleDoc.getMap("meta").set("id", "page-A");
    staleDoc.getMap("meta").set("title", "Recover me");
    staleDoc.getMap("__collab_authority").set("epoch", 1);
    mocks.snapshots.set("user-1:page-A", {
      update: Y.encodeStateAsUpdate(staleDoc),
      authorityEpoch: 1,
    });

    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
    };
    provider.document.getMap("__collab_authority").set("epoch", 2);
    provider.onSynced({ state: true });
    await connection;

    await vi.waitFor(() => { expect(collab.getState().staleDraft).not.toBeNull(); });
    // Let the quarantine settle — under the old code this is where the banner
    // was re-exposed (exposeQuarantinedDraft) and would resurrect after Dismiss.
    await Promise.resolve();
    await Promise.resolve();

    collab.getState().staleDraft!.discard();
    // Flush every microtask the discard + quarantine chain can schedule.
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    await Promise.resolve();

    expect(collab.getState().staleDraft).toBeNull();
    expect(collab.getState().saveHealth).toBe("ok");
    // The quarantine row is gone, so a later reconnect finds nothing to recover.
    expect(mocks.quarantined.size).toBe(0);
  });

  it("clears the live offline draft on a clean disconnect", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    provider.document.getMap("__collab_authority").set("epoch", 1);
    provider.onSynced({ state: true });
    await connection;

    store.getState().updatePage({ title: "Saved title" });
    provider.onUnsyncedChanges({ number: 1 });
    await Promise.resolve();
    expect(mocks.snapshots.has("user-1:page-A")).toBe(true);
    // Server acknowledges the edit → back to a clean, healthy resting state.
    provider.onUnsyncedChanges({ number: 0 });
    await Promise.resolve();

    collab.getState().disconnect();
    await Promise.resolve();
    // The redundant live draft is removed so it can't be misread as a stale
    // cross-epoch draft on the next reopen.
    expect(mocks.snapshots.has("user-1:page-A")).toBe(false);
  });

  it("keeps the live offline draft when disconnecting with pending edits", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({
      pageId: "page-A",
      token: "t",
      user: { id: "user-1" },
    });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      document: Y.Doc;
      onSynced: (payload: { state: boolean }) => void;
      onUnsyncedChanges: (payload: { number: number }) => void;
    };
    provider.document.getMap("__collab_authority").set("epoch", 1);
    provider.onSynced({ state: true });
    await connection;

    store.getState().updatePage({ title: "Unsent title" });
    provider.onUnsyncedChanges({ number: 1 });
    await Promise.resolve();
    expect(mocks.snapshots.has("user-1:page-A")).toBe(true);

    // Disconnect while an edit is still pending: those bytes are the only copy
    // of unsynced work and must survive the teardown.
    collab.getState().disconnect();
    await Promise.resolve();
    expect(mocks.snapshots.has("user-1:page-A")).toBe(true);
  });

  it("preserves an item edit concurrent with a gallery reorder through real store actions", async () => {
    const leftStore = createYjsEditorStore();
    const rightStore = createYjsEditorStore();
    void leftStore.collab.getState().connect({ pageId: "page-A", token: "t" });
    void rightStore.collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(2);
    const leftProvider = mocks.providers[0]!.configuration as { document: Y.Doc };
    const rightProvider = mocks.providers[1]!.configuration as { document: Y.Doc };
    const page = pageWith("page-A", ["gallery"]);
    page.sections![0]!.content = {
      enhancedGalleryImages: [
        { id: "image-a", url: "a.jpg", caption: "old-a" },
        { id: "image-b", url: "b.jpg", caption: "old-b" },
      ],
    };
    const seed = Y.encodeStateAsUpdate(pageToYDoc(page));
    Y.applyUpdate(leftProvider.document, seed);
    Y.applyUpdate(rightProvider.document, seed);
    leftStore.getState().updateSectionContent("gallery", {
      enhancedGalleryImages: [
        { id: "image-a", url: "a.jpg", caption: "edited-a" },
        { id: "image-b", url: "b.jpg", caption: "old-b" },
      ],
    });
    rightStore.getState().updateSectionContent("gallery", {
      enhancedGalleryImages: [
        { id: "image-b", url: "b.jpg", caption: "old-b" },
        { id: "image-a", url: "a.jpg", caption: "old-a" },
      ],
    });

    // Capture both peers' independent deltas before either peer sees the other
    // update. This models the updates that cross on the wire while offline.
    const leftDelta = Y.encodeStateAsUpdate(leftProvider.document);
    const rightDelta = Y.encodeStateAsUpdate(rightProvider.document);
    Y.applyUpdate(leftProvider.document, rightDelta);
    Y.applyUpdate(rightProvider.document, leftDelta);

    const leftContent = leftStore.getState().page?.sections?.[0]?.content as Record<string, unknown>;
    const rightContent = rightStore.getState().page?.sections?.[0]?.content as Record<string, unknown>;
    const leftImages = leftContent.enhancedGalleryImages as Array<{ id: string; caption: string }>;
    const rightImages = rightContent.enhancedGalleryImages as Array<{ id: string; caption: string }>;
    expect(leftImages).toEqual(rightImages);
    expect(leftImages.map((image) => image.id)).toEqual(["image-b", "image-a"]);
    expect(leftImages.find((image) => image.id === "image-a")?.caption).toBe("edited-a");
  });

  it("preserves a section reorder concurrent with deleting another section", async () => {
    const leftStore = createYjsEditorStore();
    const rightStore = createYjsEditorStore();
    void leftStore.collab.getState().connect({ pageId: "page-A", token: "t" });
    void rightStore.collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(2);
    const leftDoc = mocks.providers[0]!.configuration.document as Y.Doc;
    const rightDoc = mocks.providers[1]!.configuration.document as Y.Doc;
    const seed = Y.encodeStateAsUpdate(pageToYDoc(pageWith("page-A", ["a", "b", "c"])));
    Y.applyUpdate(leftDoc, seed);
    Y.applyUpdate(rightDoc, seed);

    leftStore.getState().reorderSections(["c", "a", "b"]);
    rightStore.getState().removeSection("b");
    const leftDelta = Y.encodeStateAsUpdate(leftDoc);
    const rightDelta = Y.encodeStateAsUpdate(rightDoc);
    Y.applyUpdate(leftDoc, rightDelta);
    Y.applyUpdate(rightDoc, leftDelta);

    expect(leftStore.getState().page?.sections?.map((section) => section.id)).toEqual(["c", "a"]);
    expect(rightStore.getState().page?.sections?.map((section) => section.id)).toEqual(["c", "a"]);
  });

  it("does not let a concurrent insertion rewrite the reordered survivors", async () => {
    const leftStore = createYjsEditorStore();
    const rightStore = createYjsEditorStore();
    void leftStore.collab.getState().connect({ pageId: "page-A", token: "t" });
    void rightStore.collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(2);
    const leftDoc = mocks.providers[0]!.configuration.document as Y.Doc;
    const rightDoc = mocks.providers[1]!.configuration.document as Y.Doc;
    const seed = Y.encodeStateAsUpdate(pageToYDoc(pageWith("page-A", ["a", "b", "c"])));
    Y.applyUpdate(leftDoc, seed);
    Y.applyUpdate(rightDoc, seed);

    leftStore.getState().reorderSections(["c", "a", "b"]);
    rightStore.getState().addSection("about", "a");
    const insertedId = rightStore.getState().page?.sections
      ?.find((section) => !["a", "b", "c"].includes(section.id))?.id;
    expect(insertedId).toBeTruthy();
    const leftDelta = Y.encodeStateAsUpdate(leftDoc);
    const rightDelta = Y.encodeStateAsUpdate(rightDoc);
    Y.applyUpdate(leftDoc, rightDelta);
    Y.applyUpdate(rightDoc, leftDelta);

    const leftOrder = leftStore.getState().page?.sections?.map((section) => section.id) ?? [];
    const rightOrder = rightStore.getState().page?.sections?.map((section) => section.id) ?? [];
    expect(leftOrder).toEqual(rightOrder);
    expect(leftOrder).toContain(insertedId);
    expect(leftOrder.filter((id) => id !== insertedId)).toEqual(["c", "a", "b"]);
  });

  it("preserves a concurrent reorder when whole-section maintenance changes content", async () => {
    const leftStore = createYjsEditorStore();
    const rightStore = createYjsEditorStore();
    void leftStore.collab.getState().connect({ pageId: "page-A", token: "t" });
    void rightStore.collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(2);
    const leftDoc = mocks.providers[0]!.configuration.document as Y.Doc;
    const rightDoc = mocks.providers[1]!.configuration.document as Y.Doc;
    const baseline = pageWith("page-A", ["a", "x", "b", "c"]);
    baseline.sections![0]!.sort_order = 0;
    baseline.sections![1]!.sort_order = 0.5;
    baseline.sections![2]!.sort_order = 1;
    baseline.sections![3]!.sort_order = 2;
    const seed = Y.encodeStateAsUpdate(pageToYDoc(baseline));
    Y.applyUpdate(leftDoc, seed);
    Y.applyUpdate(rightDoc, seed);

    leftStore.getState().reorderSections(["c", "a", "x", "b"]);
    rightStore.getState().updatePage((live) => ({
      sections: (live.sections ?? []).map((section) => ({
        ...section,
        content: { ...section.content, text: `${section.id} recolored` },
      })),
    }));
    const leftDelta = Y.encodeStateAsUpdate(leftDoc);
    const rightDelta = Y.encodeStateAsUpdate(rightDoc);
    Y.applyUpdate(leftDoc, rightDelta);
    Y.applyUpdate(rightDoc, leftDelta);

    expect(leftStore.getState().page?.sections?.map((section) => section.id))
      .toEqual(["c", "a", "x", "b"]);
    expect(rightStore.getState().page?.sections?.map((section) => section.id))
      .toEqual(["c", "a", "x", "b"]);
    expect(rightStore.getState().page?.sections?.every((section) => (
      (section.content as { text?: string }).text?.endsWith("recolored")
    ))).toBe(true);
  });

  it("rejects an initial connection that never syncs instead of loading forever", async () => {
    vi.useFakeTimers();
    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(1);

    const rejected = expect(connection).rejects.toThrow("did not respond");
    await vi.advanceTimersByTimeAsync(COLLAB_INITIAL_CONNECT_TIMEOUT_MS);
    await rejected;
    expect(collab.getState().status).toBe("error");
  });

  it("bounds offline recovery inside the same initial connection deadline", async () => {
    vi.useFakeTimers();
    vi.mocked(loadOfflineUpdate).mockImplementationOnce(() => new Promise(() => undefined));
    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({ pageId: "page-A", token: "t" });

    const rejected = expect(connection).rejects.toThrow("did not respond");
    await vi.advanceTimersByTimeAsync(COLLAB_INITIAL_CONNECT_TIMEOUT_MS + 1);
    await rejected;
    expect(collab.getState().status).toBe("error");
  });

  it("surfaces a server authorization close instead of staying falsely synced", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const connection = collab.getState().connect({ pageId: "page-A", token: "t" });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      onSynced: (payload: { state: boolean }) => void;
      onClose: (payload: { event: { reason: string } }) => void;
    };
    provider.onSynced({ state: true });
    await connection;

    provider.onClose({ event: { reason: "Authorization revoked" } });

    expect(collab.getState()).toMatchObject({
      status: "error",
      connection: "disconnected",
      synced: false,
      error: "Authorization revoked",
    });
  });
});

describe("collab slice — discardUnsyncedChanges escape hatch", () => {
  // These tests replace `window.location` to observe reload(); capture the
  // original descriptor so we can restore it and avoid leaking a broken
  // location into any later test.
  let originalLocation: PropertyDescriptor | undefined;
  beforeEach(() => {
    originalLocation = Object.getOwnPropertyDescriptor(window, "location");
    vi.clearAllMocks();
    mocks.authorityEpoch = 1;
    mocks.quarantineFailure = null;
    mocks.liveLoadFailure = null;
    mocks.quarantineLoadFailure = null;
    mocks.quarantineNeverSettles = false;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        authorityEpoch: mocks.authorityEpoch,
        schemaVersion: COLLAB_YDOC_SCHEMA_VERSION,
      }),
    }));
    mocks.providers.length = 0;
    mocks.snapshots.clear();
    mocks.quarantined.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (originalLocation) Object.defineProperty(window, "location", originalLocation);
  });

  it("clears this page's live + quarantined offline records, then reloads", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    // Connect so the slice adopts this page's offline key (set once the offline
    // reads settle, before the provider is created).
    void collab.getState().connect({ pageId: "page-A", token: "t", user: { id: "user-1" } });
    await waitForProviderCount(1);

    // Seed a bad live draft + a quarantined sibling for this page — the wedged
    // edits an escape-hatch discard must delete.
    const key = offlineDocumentKey("user-1", "page-A");
    mocks.snapshots.set(key, { update: new Uint8Array([1]), authorityEpoch: 1 });
    const quarantineKey = `quarantine:${key}:test`;
    mocks.quarantined.set(quarantineKey, {
      update: new Uint8Array([2]),
      authorityEpoch: 1,
      quarantineKey,
      documentKey: key,
      quarantinedAt: 1,
    });

    // Only observe the clears attributable to the discard itself.
    vi.mocked(clearOfflineUpdate).mockClear();
    vi.mocked(clearQuarantinedOfflineUpdate).mockClear();

    // Reload must not run during connect (URL resolution needs the real
    // location), so stub it only now, right before the discard.
    const reload = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { reload } });

    await collab.getState().discardUnsyncedChanges();

    expect(clearOfflineUpdate).toHaveBeenCalledWith(key);
    expect(clearQuarantinedOfflineUpdate).toHaveBeenCalledWith(quarantineKey);
    expect(mocks.snapshots.has(key)).toBe(false);
    expect(mocks.quarantined.has(quarantineKey)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    // The reload happens only AFTER the offline record is durably cleared —
    // otherwise the bad edits would be replayed back into the doc on reload.
    expect(vi.mocked(clearOfflineUpdate).mock.invocationCallOrder[0]!)
      .toBeLessThan(reload.mock.invocationCallOrder[0]!);
  });

  it("still reloads when there is no offline key (nothing to clear)", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    // No connect → offlineKey stays null.
    const reload = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { reload } });

    await collab.getState().discardUnsyncedChanges();

    expect(clearOfflineUpdate).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not resurrect the record when an offline write was in flight at discard time", async () => {
    const store = createYjsEditorStore();
    const collab = store.collab;
    const user = { id: "user-1" };
    const connection = collab.getState().connect({ pageId: "page-A", token: "t", user });
    await waitForProviderCount(1);
    const provider = mocks.providers[0]!.configuration as {
      onSynced: (p: { state: boolean }) => void;
      onUnsyncedChanges: (p: { number: number }) => void;
    };
    provider.onSynced({ state: true });
    await connection;

    const key = offlineDocumentKey("user-1", "page-A");
    mocks.snapshots.delete(key);

    // Make the offline write triggered by the next edit hang until we release
    // it, simulating a write already in flight when the user hits discard.
    let releaseWrite!: () => void;
    const gate = new Promise<void>((r) => { releaseWrite = r; });
    vi.mocked(saveOfflineUpdate).mockImplementation(
      async (k: string, update: Uint8Array, authorityEpoch: number) => {
        await gate;
        mocks.snapshots.set(k, { update: update.slice(), authorityEpoch });
      },
    );

    store.getState().updatePage({ title: "edit while save is wedged" });
    provider.onUnsyncedChanges({ number: 1 });
    await vi.waitFor(() => { expect(saveOfflineUpdate).toHaveBeenCalled(); });

    const reload = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { reload } });

    // Kick off the discard but don't await it yet — it must block on the
    // in-flight write before clearing.
    const discardPromise = collab.getState().discardUnsyncedChanges();
    // The write hasn't landed, so there's nothing on disk yet.
    expect(mocks.snapshots.has(key)).toBe(false);

    // Now the in-flight write lands — without the TOCTOU guard this would write
    // the record back AFTER the clear, resurrecting the bad edits.
    releaseWrite();
    await discardPromise;

    // The clear ran AFTER the write landed → the record is gone, not resurrected.
    expect(mocks.snapshots.has(key)).toBe(false);
    expect(clearOfflineUpdate).toHaveBeenCalledWith(key);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
