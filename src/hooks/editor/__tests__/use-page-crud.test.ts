/**
 * @file use-page-crud.test.ts
 * @description The editor's load path. With the Y.Doc-backed store, `loadPage*` CONNECT
 * the collab provider (server-hydrated) — nothing is fetched or seeded client-side — and
 * resolve which page to open (owned, shared, admin fallback) with request-ordering
 * guarantees. The provider module is mocked so no websocket server is required.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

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

vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), warning: vi.fn() } }));

import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { createEditorStore } from "@/store/editor-store";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuthStore, useUIStore } from "@/store";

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

describe("usePageCrud — provider mode", () => {
  it("loadPageById connects the provider (the server hydrates the page)", async () => {
    mockSession("token-abc");
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => {
      await result.current.loadPageById(PAGE_ID);
    });

    expect(providerState.instances).toHaveLength(1);
    expect(providerState.instances[0]!.config.name).toBe(`${PAGE_ID}:1:v6`);
    // Token is passed as a function so reconnects fetch a fresh token.
    expect(typeof providerState.instances[0]!.config.token).toBe("function");
    expect(store.collab.getState().status).toBe("synced");
    expect(store.collab.getState().synced).toBe(true);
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
    const store = createEditorStore();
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
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => {
      await result.current.loadPageById(PAGE_ID);
    });

    expect(useUIStore.getState().previewSlug).toBeNull();
  });

  it("surfaces an error and does not connect when there is no session token", async () => {
    mockSession(null);
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => {
      await result.current.loadPageById(PAGE_ID);
    });

    expect(providerState.instances).toHaveLength(0);
    expect(result.current.error).toMatch(/signed out/i);
    expect(store.collab.getState().status).toBe("idle");
  });

  it("stops loading when the authentication lookup never settles", async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    vi.mocked(getSupabaseClient).mockReturnValue({
      auth: { getSession: vi.fn(() => new Promise(() => undefined)) },
    } as never);
    const store = createEditorStore();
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

it("resets the undo history once a page is connected", async () => {
  mockSession("token-abc");
  const store = createEditorStore();
  store.getState().setPage({ id: PAGE_ID, owner_id: "o", title: "A", sections: [] } as never);
  store.getState().updatePage({ title: "Edited A" });
  expect(store.temporal.getState().pastStates.length).toBeGreaterThan(0);

  const { result } = renderHook(() => usePageCrud(store));
  await act(async () => { await result.current.loadPageById(PAGE_ID); });

  expect(store.temporal.getState().pastStates).toHaveLength(0);
  expect(store.temporal.getState().futureStates).toHaveLength(0);
});

// ── Which page opens ─────────────────────────────────────────────────────────

/**
 * Supabase mock for loadPage. It may issue two pages_v2 queries in order:
 *   1. owned pages:  from(...).select(...).eq("owner_id", ...).order(...).limit(10)
 *   2. second query (depends on the caller):
 *        - non-admin: RLS-scoped collaborator lookup .select(...).order(...).limit(1)
 *        - admin:     any page .select("id").limit(100)   (random fallback)
 */
function mockSupabaseWithPages(ownedRows: { id: string }[], allRows: { id: string }[] = []) {
  const makeBuilder = (rows: { id: string }[]) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: rows, error: null }),
  });
  vi.mocked(getSupabaseClient).mockReturnValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } } }),
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: "t", user: { id: "u1", email: "a@b.c", user_metadata: {} } } },
      }),
    },
    from: vi.fn().mockReturnValueOnce(makeBuilder(ownedRows)).mockReturnValueOnce(makeBuilder(allRows)),
  } as never);
}

const connectedPageIds = () => providerState.instances.map((i) => String(i.config.name).split(":")[0]);

describe("usePageCrud.loadPage — which page opens", () => {
  beforeEach(() => { useAuthStore.getState().reset(); });

  it("connects the first owned page when one exists", async () => {
    mockSupabaseWithPages([{ id: "owned-page" }]);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => { await result.current.loadPage(); });
    expect(connectedPageIds()).toEqual(["owned-page"]);
    expect(result.current.error).toBeNull();
  });

  it("does NOT auto-create and surfaces an empty-state error for non-admins with no pages", async () => {
    mockSupabaseWithPages([]);
    useAuthStore.getState().setAdmin(false);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => { await result.current.loadPage(); });
    expect(providerState.instances).toHaveLength(0);
    expect(result.current.error).toMatch(/don't have any pages yet/i);
  });

  // Regression: an editor collaborator owns 0 pages but is accepted on a shared
  // page. loadPage must fall back to the RLS-scoped (owner OR accepted
  // collaborator) lookup and land them on it, instead of the "no pages" screen.
  it("opens an accepted collaborator page for non-admins with no owned pages", async () => {
    mockSupabaseWithPages([], [{ id: "shared-page" }]);
    useAuthStore.getState().setAdmin(false);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => { await result.current.loadPage(); });
    expect(connectedPageIds()).toEqual(["shared-page"]);
    expect(result.current.error).toBeNull();
  });

  it("opens a random existing page for admins with no owned pages", async () => {
    mockSupabaseWithPages([], [{ id: "p1" }, { id: "p2" }, { id: "p3" }]);
    useAuthStore.getState().setAdmin(true);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => { await result.current.loadPage(); });
    expect(providerState.instances).toHaveLength(1);
    expect(["p1", "p2", "p3"]).toContain(connectedPageIds()[0]);
    expect(result.current.error).toBeNull();
  });

  it("shows an empty state for admins when no pages exist anywhere", async () => {
    mockSupabaseWithPages([], []);
    useAuthStore.getState().setAdmin(true);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => { await result.current.loadPage(); });
    expect(providerState.instances).toHaveLength(0);
    expect(result.current.error).toMatch(/no pages yet/i);
  });

  it("sets an error (and stops loading) when the provider connect fails", async () => {
    mockSession("token-abc");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    await act(async () => { await result.current.loadPageById(PAGE_ID); });
    expect(result.current.error).toMatch(/failed to load page/i);
    expect(result.current.isLoading).toBe(false);
  });
});

// ── Request ordering ─────────────────────────────────────────────────────────

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

type SessionResult = { data: { session: { access_token: string; user: { id: string; email: string; user_metadata: object } } } };
const SESSION: SessionResult = { data: { session: { access_token: "t", user: { id: "u1", email: "a@b.c", user_metadata: {} } } } };

describe("usePageCrud request ordering", () => {
  it.each(["older first", "newer first"] as const)("connects only the latest requested page when %s resolves", async (order) => {
    const older = deferred<SessionResult>();
    const newer = deferred<SessionResult>();
    const getSession = vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise).mockResolvedValue(SESSION);
    vi.mocked(getSupabaseClient).mockReturnValue({ auth: { getSession } } as never);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => { first = result.current.loadPageById("B"); second = result.current.loadPageById("C"); });
    if (order === "older first") {
      await act(async () => { older.resolve(SESSION); await first; });
      expect(providerState.instances).toHaveLength(0);
      expect(result.current.isLoading).toBe(true);
    }
    await act(async () => { newer.resolve(SESSION); await second; });
    if (order === "newer first") {
      await act(async () => { older.resolve(SESSION); await first; });
    }
    expect(connectedPageIds()).toEqual(["C"]);
    expect(result.current.isLoading).toBe(false);
  });

  it("ignores an old load error while the latest request is pending", async () => {
    const older = deferred<SessionResult>();
    const newer = deferred<SessionResult>();
    const getSession = vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise).mockResolvedValue(SESSION);
    vi.mocked(getSupabaseClient).mockReturnValue({ auth: { getSession } } as never);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => { first = result.current.loadPageById("B"); second = result.current.loadPageById("C"); });
    await act(async () => { older.reject(new Error("old request")); await first; });
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await act(async () => { newer.resolve(SESSION); await second; });
    expect(connectedPageIds()).toEqual(["C"]);
  });

  it("does not connect a page after its hook unmounts", async () => {
    const request = deferred<SessionResult>();
    vi.mocked(getSupabaseClient).mockReturnValue({ auth: { getSession: vi.fn().mockReturnValue(request.promise) } } as never);
    const store = createEditorStore();
    const { result, unmount } = renderHook(() => usePageCrud(store));
    let loading!: Promise<void>;
    act(() => { loading = result.current.loadPageById("late"); });
    unmount();
    request.resolve(SESSION);
    await loading;
    expect(providerState.instances).toHaveLength(0);
  });
});
