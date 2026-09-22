/**
 * @file use-page-crud.collab.test.ts
 * @description FLAG-ON provider-mode branch of the load path. With
 * `VITE_YJS_EDITOR` mocked on and a Y.Doc-backed store, `loadPage*` must CONNECT
 * the collab provider (server-hydrated) and NOT call `fetchEditorPage`/`setPage`.
 * The provider module is mocked so no websocket server is required. The default
 * fetch-mode (flag-off) path is covered by use-page-crud.test.ts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

// Flag ON for this suite only.
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: true }));

// Mock the provider so createCollabProvider records config + drives onSynced
// without opening a socket.
const { providerState } = vi.hoisted(() => ({
  providerState: { instances: [] as { config: Record<string, unknown> }[], autoSync: true },
}));

vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    synced = false;
    destroy = vi.fn();
    setAwarenessField = vi.fn();
    constructor(config: Record<string, unknown>) {
      providerState.instances.push({ config });
      if (providerState.autoSync) {
        queueMicrotask(() => {
          this.synced = true;
          (config.onSynced as (d: { state: boolean }) => void)({ state: true });
        });
      }
    }
  }
  return { HocuspocusProvider };
});

vi.mock("@/lib/editor/server-state", () => ({
  fetchEditorPage: vi.fn(),
  invalidateEditorData: vi.fn(),
}));

vi.mock("@/lib/supabase/queries", () => ({
  savePage: vi.fn(),
  SaveConflictError: class SaveConflictError extends Error { override name = "SaveConflictError"; },
}));

vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), warning: vi.fn() } }));

import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { getCollabStore } from "@/store/editor-store.shared";
import { fetchEditorPage } from "@/lib/editor/server-state";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useUIStore } from "@/store";

function mockSession(accessToken: string | null) {
  vi.mocked(getSupabaseClient).mockReturnValue({
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: {
          session: accessToken
            ? {
                access_token: accessToken,
                user: { id: "user-1", email: "jane@example.com", user_metadata: {} },
              }
            : null,
        },
      }),
    },
  } as never);
}

const PAGE_ID = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ authorityEpoch: 1, schemaVersion: 6 }),
  }));
  providerState.instances.length = 0;
  providerState.autoSync = true;
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("usePageCrud — provider mode (flag ON)", () => {
  it("loadPageById connects the provider and does NOT fetch the page", async () => {
    mockSession("token-abc");
    const store = createYjsEditorStore();

    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => {
      await result.current.loadPageById(PAGE_ID);
    });

    expect(fetchEditorPage).not.toHaveBeenCalled();
    expect(providerState.instances).toHaveLength(1);
    expect(providerState.instances[0]!.config.name).toBe(`${PAGE_ID}:1:v6`);
    // Token is passed as a function so reconnects fetch a fresh token.
    expect(typeof providerState.instances[0]!.config.token).toBe("function");
    expect(getCollabStore(store)!.getState().status).toBe("synced");
    expect(getCollabStore(store)!.getState().synced).toBe(true);
    expect(store.getState().saveStatus).toBe("clean");
    expect(result.current.error).toBeNull();
  });

  it("bounds the fresh-token lookup used by reconnects", async () => {
    const getSession = vi.fn()
      .mockResolvedValueOnce({
        data: {
          session: {
            access_token: "initial-token",
            user: { id: "user-1", email: "jane@example.com", user_metadata: {} },
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          session: {
            access_token: "bootstrap-token",
            user: { id: "user-1", email: "jane@example.com", user_metadata: {} },
          },
        },
      })
      .mockImplementation(() => new Promise(() => undefined));
    vi.mocked(getSupabaseClient).mockReturnValue({ auth: { getSession } } as never);
    const store = createYjsEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => { await result.current.loadPageById(PAGE_ID); });

    const reconnectDeadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(reconnectDeadline.signal);
    try {
      const tokenProvider = providerState.instances[0]!.config.token as () => Promise<string>;
      const token = tokenProvider();
      reconnectDeadline.abort();
      await expect(token).rejects.toThrow(/session refresh timed out/i);
    } finally {
      timeout.mockRestore();
    }
  });

  it("resets the preview slug once synced", async () => {
    useUIStore.getState().setPreviewSlug("stale-sub-page");
    mockSession("token-abc");
    const store = createYjsEditorStore();

    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => {
      await result.current.loadPageById(PAGE_ID);
    });

    expect(useUIStore.getState().previewSlug).toBeNull();
  });

  it("surfaces an error and does not connect when there is no session token", async () => {
    mockSession(null);
    const store = createYjsEditorStore();

    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => {
      await result.current.loadPageById(PAGE_ID);
    });

    expect(providerState.instances).toHaveLength(0);
    expect(fetchEditorPage).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/signed out/i);
    expect(getCollabStore(store)!.getState().status).toBe("idle");
  });

  it("stops loading when the authentication lookup never settles", async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    vi.mocked(getSupabaseClient).mockReturnValue({
      auth: { getSession: vi.fn(() => new Promise(() => undefined)) },
    } as never);
    const store = createYjsEditorStore();
    const { result } = renderHook(() => usePageCrud(store));

    let loading!: Promise<void>;
    act(() => { loading = result.current.loadPageById(PAGE_ID); });
    deadline.abort();
    await act(async () => { await loading; });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toMatch(/failed to load/i);
    expect(providerState.instances).toHaveLength(0);
    timeout.mockRestore();
  });
});

// M1: savePage must stay a silent no-op while collab is genuinely active (the
// projection is the writer) — only the flag-off/misconfigured case (covered in
// use-page-crud.test.ts) should reject. Connect the provider first so
// getCollabStore(store) resolves non-null, matching how callers (handleSave /
// useAutosave) only ever reach savePage once collab is confirmed active.
describe("usePageCrud — savePage stays a silent no-op while collab is active", () => {
  it("resolves true without rejecting once the collab store is connected", async () => {
    mockSession("token-abc");
    const store = createYjsEditorStore();

    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => {
      await result.current.loadPageById(PAGE_ID);
    });
    expect(getCollabStore(store)).not.toBeNull();

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.savePage();
    });

    expect(outcome).toBe(true);
  });
});
