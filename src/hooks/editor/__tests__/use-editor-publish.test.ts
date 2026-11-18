/**
 * @file use-editor-publish.test.ts
 * @description C4b publish barrier. With
 * the Y.Doc-backed store, `handlePublish` must:
 *   1. BLOCK when the collab slice is not `synced` (never export a divergent copy);
 *   2. POST the Supabase token + page id to the collab `/api/flush` endpoint and
 *      export ONLY after that flush returns ok;
 *   3. ABORT (no export) when the flush is non-ok / errors / has no token.
 * Also covers the busy state, overlapping-request guard and the export outcome toasts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { toast } from "sonner";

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
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuthStore } from "@/store/auth-store";
import { useUIStore } from "@/store/ui-store";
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
  store.collab.setState({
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

describe("useEditorPublish — C4b barrier", () => {
  it("blocks publish when the collab slice is not synced (no flush, no export)", async () => {
    const store = makeStore("connecting");
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Still syncing — try again in a moment");
    expect(result.current.isPublishing).toBe(false);
  });

  it("uses only the separately loaded protected repository value", async () => {
    const store = makeStore("synced");
    store.getState().updatePage({ github_repo_name: "new-site" });
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(mockFlushRepository).toHaveBeenCalledWith("user-1", "p", expect.any(AbortSignal));
    expect(mockGetRepository).toHaveBeenCalledWith("user-1", "p", expect.any(AbortSignal));
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(exportState.startExport).toHaveBeenCalledWith("p", "server-site");
  });

  it("blocks publish while OFFLINE even if status is still 'synced' (sticky)", async () => {
    const store = makeStore("synced");
    store.collab.setState({ connection: "disconnected" });
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Still syncing — try again in a moment");
  });

  it("blocks publish while local edits are still unacknowledged (pendingChanges > 0)", async () => {
    const store = makeStore("synced");
    store.collab.setState({ pendingChanges: 2 });
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
  });

  it("blocks publish during reconnect before the provider has resynced", async () => {
    const store = makeStore("synced");
    store.collab.setState({ synced: false, connection: "connected" });
    const { result } = renderHook(() => useEditorPublish(store));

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
    const { result } = renderHook(() => useEditorPublish(store));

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
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).toHaveBeenCalledOnce();
    expect(exportState.startExport).toHaveBeenCalledWith("p", "server-site");
  });

  it("flushes then exports: POSTs the token to /api/flush, then startExport", async () => {
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));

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
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      statusText: "Conflict",
      json: async () => ({ ok: false, reason: "empty-sections" }),
    }) as never;
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(exportState.startExport).not.toHaveBeenCalled();
    // The server's status + reason reach the user so a failed publish is diagnosable.
    expect(toast.error).toHaveBeenCalledWith("Couldn't sync before publishing", {
      description: "The collaboration server rejected the flush (409: empty-sections).",
    });
  });

  it("falls back to the status text when the flush rejection body is not JSON", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      statusText: "Bad Gateway",
      json: async () => { throw new SyntaxError("not json"); },
    }) as never;
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't sync before publishing", {
      description: "The collaboration server rejected the flush (502: Bad Gateway).",
    });
  });

  it("gives the flush its own budget, separate from the repository RPCs, and reports a timeout", async () => {
    const repoDeadline = new AbortController();
    const flushDeadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout")
      .mockReturnValueOnce(repoDeadline.signal)
      .mockReturnValueOnce(flushDeadline.signal);
    globalThis.fetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => (
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => { reject(new DOMException("aborted", "AbortError")); });
      })
    )) as never;
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));

    let publishing!: Promise<void>;
    act(() => { publishing = result.current.handlePublish(); });
    await vi.waitFor(() => { expect(globalThis.fetch).toHaveBeenCalledOnce(); });
    // The repository budget expiring must NOT abort an in-flight flush.
    repoDeadline.abort();
    expect(vi.mocked(globalThis.fetch).mock.calls[0]![1]!.signal).toBe(flushDeadline.signal);
    flushDeadline.abort();
    await act(async () => { await publishing; });

    expect(timeout).toHaveBeenCalledTimes(2);
    expect(timeout).toHaveBeenNthCalledWith(1, 15_000);
    expect(timeout).toHaveBeenNthCalledWith(2, 60_000);
    timeout.mockRestore();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't sync before publishing", {
      description: "The collaboration server took more than 60 s to flush this page. Wait a moment and try again.",
    });
    expect(result.current.isPublishing).toBe(false);
  });

  it("waits for the protected repository write and aborts if it fails", async () => {
    mockFlushRepository.mockRejectedValueOnce(new Error("admin RPC failed"));
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));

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
    const { result } = renderHook(() => useEditorPublish(store));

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
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't sync before publishing", {
      description: "Couldn't reach the collaboration server. Check your connection and try again.",
    });
  });

  it("aborts (no export) when there is no Supabase access token", async () => {
    mockSession(null);
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));

    await act(async () => { await result.current.handlePublish(); });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't sync before publishing", {
      description: "Your session couldn't be verified. Reload the editor and sign in again.",
    });
  });

  it("keeps the busy state while the repository setting flushes, then exports", async () => {
    let resolveRepo!: () => void;
    mockFlushRepository.mockImplementation(() => new Promise<void>((r) => { resolveRepo = r; }));
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));
    let publishing!: Promise<void>;
    act(() => { publishing = result.current.handlePublish(); });
    expect(result.current.isPublishing).toBe(true);
    expect(exportState.startExport).not.toHaveBeenCalled();
    await act(async () => { resolveRepo(); await publishing; });
    expect(exportState.startExport).toHaveBeenCalledWith("p", "server-site");
    expect(result.current.isPublishing).toBe(false);
  });

  it("prevents overlapping publish requests before React rerenders", async () => {
    let resolveRepo!: () => void;
    mockFlushRepository.mockImplementation(() => new Promise<void>((r) => { resolveRepo = r; }));
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => { first = result.current.handlePublish(); second = result.current.handlePublish(); });
    expect(mockFlushRepository).toHaveBeenCalledOnce();
    await act(async () => { resolveRepo(); await Promise.all([first, second]); });
    expect(exportState.startExport).toHaveBeenCalledOnce();
  });

  it("does not start another publish while an export is running", async () => {
    exportState.isExporting = true;
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));
    await act(async () => { await result.current.handlePublish(); });
    expect(result.current.isPublishing).toBe(true);
    expect(mockFlushRepository).not.toHaveBeenCalled();
  });

  it("reports unexpected thrown failures without exposing infrastructure details and resets busy state", async () => {
    exportState.startExport = vi.fn().mockRejectedValue(new Error("private service address"));
    const store = makeStore("synced");
    const { result } = renderHook(() => useEditorPublish(store));
    await act(async () => { await result.current.handlePublish(); });
    expect(result.current.isPublishing).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Publish failed", {
      description: "Something went wrong while publishing. Please try again.",
    });
  });

  it("shows the success toast with no download action", () => {
    const store = makeStore("synced");
    const { rerender } = renderHook(() => useEditorPublish(store));
    exportState = { ...exportState, status: "done", result: {} };
    rerender();
    expect(toast.success).toHaveBeenCalledWith("Published successfully", {
      className: "chrome-publish-toast",
      description: "May take up to 2 min to go live.",
    });
    const [, options] = (toast.success as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;
    expect(options).not.toHaveProperty("action");
  });

  it("clears the Blog tab's publish-needed note once the site is published", () => {
    useUIStore.setState({ blogChangedSincePublish: true });
    const store = makeStore("synced");
    const { rerender } = renderHook(() => useEditorPublish(store));
    expect(useUIStore.getState().blogChangedSincePublish).toBe(true);
    exportState = { ...exportState, status: "done", result: {} };
    rerender();
    expect(useUIStore.getState().blogChangedSincePublish).toBe(false);
  });

  it("reports the worker's safe actionable error for a failed export", () => {
    exportState = {
      ...exportState,
      status: "failed",
      error: "Publishing is blocked because the configured GitHub repository is public. Make it private and try again.",
    };
    const store = makeStore("synced");
    renderHook(() => useEditorPublish(store));
    expect(toast.error).toHaveBeenCalledWith("Publish failed", {
      description: "Publishing is blocked because the configured GitHub repository is public. Make it private and try again.",
    });
  });

  it("keeps the generic failed-export message when the worker has no detail", () => {
    exportState.status = "failed";
    const store = makeStore("synced");
    renderHook(() => useEditorPublish(store));
    expect(toast.error).toHaveBeenCalledWith("Publish failed", {
      description: "Something went wrong while publishing. Please try again.",
    });
  });
});
