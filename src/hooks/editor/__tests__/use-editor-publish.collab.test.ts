/**
 * @file use-editor-publish.collab.test.ts
 * @description FLAG-ON C4b publish barrier. With `VITE_YJS_EDITOR` mocked on and
 * a Y.Doc-backed store (whose `.collab` slice is present), `handlePublish` must:
 *   1. BLOCK when the collab slice is not `synced` (never export a divergent copy);
 *   2. POST the Supabase token + page id to the collab `/api/flush` endpoint and
 *      export ONLY after that flush returns ok;
 *   3. ABORT (no export) when the flush is non-ok / errors / has no token.
 * The default flag-off save→export path is covered by use-editor-publish.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { toast } from "sonner";

// Flag ON for this suite only.
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: true }));

// The Y.Doc store imports the provider transitively; mock it so no socket opens.
vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    synced = false;
    destroy = vi.fn();
  }
  return { HocuspocusProvider };
});

const { mockExport, mockFlushRepository, mockGetRepository } = vi.hoisted(() => ({
  mockExport: vi.fn(),
  mockFlushRepository: vi.fn(),
  mockGetRepository: vi.fn(),
}));
vi.mock("../use-export", () => ({ useExport: mockExport }));
vi.mock("@/lib/supabase/queries", () => ({
  flushPageGithubRepository: mockFlushRepository,
  getPageGithubRepository: mockGetRepository,
}));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useEditorPublish } from "../use-editor-publish";
import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { getCollabStore } from "@/store/editor-store.shared";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuthStore } from "@/store/auth-store";
import type { UseExportResult } from "../use-export";
import type { CollabStatus } from "@/store/editor-store.shared";
import type { Page } from "@/types";

let exportState: UseExportResult;

function mockSession(accessToken: string | null) {
  vi.mocked(getSupabaseClient).mockReturnValue({
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: accessToken ? { access_token: accessToken, user: { id: "user-1" } } : null },
      }),
    },
  } as never);
}

function makeStore(status: CollabStatus) {
  const store = createYjsEditorStore();
  store.getState().setPage({ id: "p", owner_id: "owner", title: "Page", sections: [], github_repo_name: "site" } satisfies Page);
  // A "synced" store is also connected with no pending edits — the barrier now
  // requires all three to be fully synced (see the C4f offline/pending gate).
  getCollabStore(store)!.setState({
    status,
    synced: status === "synced",
    authorityEpoch: status === "synced" ? 1 : null,
    connection: status === "synced" ? "connected" : "connecting",
    pendingChanges: 0,
  });
  return store;
}

beforeEach(() => {
  vi.clearAllMocks();
  exportState = { startExport: vi.fn().mockResolvedValue(undefined), isExporting: false, status: "idle", result: null, error: null, jobId: null, isMonitoringPaused: false, checkAgain: vi.fn() };
  mockExport.mockImplementation(() => exportState);
  mockFlushRepository.mockResolvedValue(undefined);
  mockGetRepository.mockResolvedValue("server-site");
  mockSession("token-abc");
  useAuthStore.setState({ user: { id: "user-1" } as never });
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, version: 3 }) }) as never;
});

describe("useEditorPublish — C4b barrier (flag ON)", () => {
  it("blocks publish when the collab slice is not synced (no flush, no export)", async () => {
    const store = makeStore("connecting");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Still syncing — try again in a moment");
    expect(result.current.isPublishing).toBe(false);
  });

  it("uses only the separately loaded protected repository value", async () => {
    const store = makeStore("synced");
    store.getState().updatePage({ github_repo_name: "new-site" });
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(mockFlushRepository).toHaveBeenCalledWith("user-1", "p", expect.any(AbortSignal));
    expect(mockGetRepository).toHaveBeenCalledWith("user-1", "p", expect.any(AbortSignal));
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(exportState.startExport).toHaveBeenCalledWith("p", "server-site");
  });

  it("blocks publish while OFFLINE even if status is still 'synced' (sticky)", async () => {
    const store = makeStore("synced");
    getCollabStore(store)!.setState({ connection: "disconnected" });
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Still syncing — try again in a moment");
  });

  it("blocks publish while local edits are still unacknowledged (pendingChanges > 0)", async () => {
    const store = makeStore("synced");
    getCollabStore(store)!.setState({ pendingChanges: 2 });
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
  });

  it("blocks publish during reconnect before the provider has resynced", async () => {
    const store = makeStore("synced");
    getCollabStore(store)!.setState({ synced: false, connection: "connected" });
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(mockFlushRepository).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
  });

  it("aborts when the selected page changes while protected settings are flushing", async () => {
    const store = makeStore("synced");
    mockFlushRepository.mockImplementationOnce(async () => {
      store.getState().setPage({ id: "other", owner_id: "owner", title: "Other", sections: [] } satisfies Page);
    });
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Still syncing — try again in a moment");
  });

  it("allows a synced collaborator edit to re-materialize the page during the server flush", async () => {
    const store = makeStore("synced");
    globalThis.fetch = vi.fn().mockImplementationOnce(async () => {
      store.getState().updatePage({ title: "Collaborator edit during server flush" });
      return { ok: true };
    }) as never;
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).toHaveBeenCalledOnce();
    expect(exportState.startExport).toHaveBeenCalledWith("p", "server-site");
  });

  it("flushes then exports: POSTs the token to /api/flush, then startExport", async () => {
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(mockFlushRepository).toHaveBeenCalledWith("user-1", "p", expect.any(AbortSignal));
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://localhost:1234/api/flush?pageId=p&authorityEpoch=1",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: "Bearer token-abc" },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(exportState.startExport).toHaveBeenCalledWith("p", "server-site");
    expect(result.current.isPublishing).toBe(false);
  });

  it("aborts (no export) when the flush endpoint returns non-ok", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ ok: false, reason: "empty-sections" }) }) as never;
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't sync before publishing");
  });

  it("waits for the protected repository write and aborts if it fails", async () => {
    mockFlushRepository.mockRejectedValueOnce(new Error("admin RPC failed"));
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      "Couldn't save the repository setting",
      { description: "admin RPC failed" },
    );
  });

  it("stops publishing when the protected repository queue never settles", async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    mockFlushRepository.mockImplementationOnce((_userId, _pageId, signal: AbortSignal) => (
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => { reject(new Error("Saving the repository setting timed out")); });
      })
    ));
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    let publishing!: Promise<void>;
    act(() => { publishing = result.current.handlePublish(); });
    await vi.waitFor(() => { expect(mockFlushRepository).toHaveBeenCalledOnce(); });
    deadline.abort();
    await act(async () => { await publishing; });
    timeout.mockRestore();

    expect(result.current.isPublishing).toBe(false);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      "Couldn't save the repository setting",
      { description: "Saving the repository setting timed out" },
    );
  });

  it("aborts (no export) when the flush request throws", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("network down")) as never;
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't sync before publishing");
  });

  it("aborts (no export) when there is no Supabase access token", async () => {
    mockSession(null);
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't sync before publishing");
  });

  it("does not call the flag-off savePage path when the collab slice is present", async () => {
    const savePage = vi.fn().mockResolvedValue(true);
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, savePage));

    await act(async () => { await result.current.handlePublish(); });

    expect(savePage).not.toHaveBeenCalled();
    expect(exportState.startExport).toHaveBeenCalledWith("p", "server-site");
  });
});

describe("useEditorPublish — Phase 2 Rollback (flag ON)", () => {
  it("POSTs the token + epoch to /api/rollback and toasts success on 2xx", async () => {
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handleCollabRollback(); });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://localhost:1234/api/rollback?pageId=p&authorityEpoch=1",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: "Bearer token-abc" },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Unsaved changes discarded");
  });

  it("blocks rollback when the collab slice is not fully synced (no request)", async () => {
    const store = makeStore("connecting");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handleCollabRollback(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Still syncing — try again in a moment");
  });

  it("surfaces an error when the rollback endpoint returns non-ok", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ ok: false, reason: "stale-generation" }) }) as never;
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handleCollabRollback(); });

    expect(toast.error).toHaveBeenCalledWith("Couldn't discard your changes", {
      description: "Please try again in a moment.",
    });
  });

  it("surfaces an error when there is no Supabase access token", async () => {
    mockSession(null);
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    await act(async () => { await result.current.handleCollabRollback(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't discard your changes", {
      description: "Please try again in a moment.",
    });
  });
});

describe("useEditorPublish — Phase 3 Restore (flag ON)", () => {
  it("POSTs the token + epoch + snapshotId to /api/restore and returns true on 2xx", async () => {
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    let outcome: boolean | undefined;
    await act(async () => { outcome = await result.current.handleCollabRestore("snap-1"); });

    expect(outcome).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://localhost:1234/api/restore?pageId=p&authorityEpoch=1&snapshotId=snap-1",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: "Bearer token-abc" },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Restored to the selected version");
  });

  it("blocks restore when the collab slice is not fully synced (no request)", async () => {
    const store = makeStore("connecting");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    let outcome: boolean | undefined;
    await act(async () => { outcome = await result.current.handleCollabRestore("snap-1"); });

    expect(outcome).toBe(false);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Still syncing — try again in a moment");
  });

  it("returns false and surfaces an error when the restore endpoint returns non-ok", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ ok: false, reason: "snapshot-not-found" }) }) as never;
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn()));

    let outcome: boolean | undefined;
    await act(async () => { outcome = await result.current.handleCollabRestore("snap-1"); });

    expect(outcome).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Couldn't restore that version", {
      description: "Please try again in a moment.",
    });
  });
});
