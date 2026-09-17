import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { createEditorStore } from "@/store/editor-store";
import { createPage, fetchPage } from "@/lib/supabase/queries";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuthStore, useUIStore } from "@/store";
import type { Page } from "@/types";

// This suite exercises the FLAG-OFF (Immer) fetch-mode load/save path. Pin the
// flag off so `createEditorStore` resolves to the Immer store even under the
// flag-on test run — the FLAG-ON provider path is covered by
// use-page-crud.collab.test.ts. (C4c)
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: false }));

// ── Mocks ───────────────────────────────────────────────────────────────────

const { mockSavePageQuery, mockToast } = vi.hoisted(() => ({
  mockSavePageQuery: vi.fn(),
  mockToast: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

vi.mock("sonner", () => ({ toast: mockToast }));

vi.mock("@/lib/supabase/queries", () => ({
  savePage: mockSavePageQuery,
  SaveConflictError: class SaveConflictError extends Error { override name = "SaveConflictError"; },
  fetchPage: vi.fn(),
  createPage: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(),
}));

/**
 * Build a minimal supabase client mock for loadPage. loadPage may issue two
 * pages_v2 queries in order:
 *   1. owned pages:  from(...).select(...).eq("owner_id", ...).order(...).limit(10)
 *   2. second query (depends on the caller):
 *        - non-admin: RLS-scoped collaborator lookup .select(...).order(...).limit(1)
 *        - admin:     any page .select("id").limit(100)   (random fallback)
 * The second builder resolves with `allRows` in both cases.
 * `from` returns a fresh builder per call so each query resolves independently.
 */
function mockSupabaseWithPages(
  ownedRows: { id: string }[],
  allRows: { id: string }[] = [],
) {
  const makeBuilder = (rows: { id: string }[]) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: rows, error: null }),
  });
  vi.mocked(getSupabaseClient).mockReturnValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } } }) },
    from: vi
      .fn()
      .mockReturnValueOnce(makeBuilder(ownedRows))
      .mockReturnValueOnce(makeBuilder(allRows)),
  } as never);
}

function createTestPage(): Page {
  return {
    id: "test-page-id",
    owner_id: "test-owner-id",
    title: "Test Page",
    sections: [],
  } as unknown as Page;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("usePageCrud.savePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns true and marks saved when the query succeeds", async () => {
    mockSavePageQuery.mockResolvedValue(1);
    const store = createEditorStore();
    store.getState().setPage(createTestPage());

    const { result } = renderHook(() => usePageCrud(store));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.savePage();
    });

    expect(outcome).toBe(true);
    expect(mockSavePageQuery).toHaveBeenCalledTimes(1);
    expect(store.getState().saveStatus).toBe("clean");
  });

  // A-27: a failed explicit save used to be entirely invisible — the query
  // swallowed the Postgres error into `false` and nothing surfaced it. The
  // reason must reach the user, not just the save-status dot.
  it("returns false, marks error and toasts the reason when the query fails", async () => {
    mockSavePageQuery.mockRejectedValue(new Error("permission denied for save_full_page"));
    const store = createEditorStore();
    store.getState().setPage(createTestPage());

    const { result } = renderHook(() => usePageCrud(store));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.savePage();
    });

    expect(outcome).toBe(false);
    expect(store.getState().saveStatus).toBe("error");
    expect(store.getState().saveError).toBe("permission denied for save_full_page");
    expect(mockToast.error).toHaveBeenCalledWith("Couldn't save", {
      description: "permission denied for save_full_page",
    });
  });

  it("toasts a fallback description when the failure is not an Error", async () => {
    mockSavePageQuery.mockRejectedValue("nope");
    const store = createEditorStore();
    store.getState().setPage(createTestPage());

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.savePage();
    });

    expect(mockToast.error).toHaveBeenCalledWith("Couldn't save", {
      description: "Couldn't save. Please try again.",
    });
  });

  it("returns false and marks error when the query throws", async () => {
    mockSavePageQuery.mockRejectedValue(new Error("network"));
    const store = createEditorStore();
    store.getState().setPage(createTestPage());

    const { result } = renderHook(() => usePageCrud(store));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.savePage();
    });

    expect(outcome).toBe(false);
    expect(store.getState().saveStatus).toBe("error");
  });

  // A conflict now means a higher-priority session (owner/editor/admin order) saved
  // first. The editor auto-reloads the latest + warns, rather than hard-blocking.
  it("on a save conflict, warns and reloads instead of latching the error", async () => {
    const { SaveConflictError } = await import("@/lib/supabase/queries");
    mockSavePageQuery.mockRejectedValue(new SaveConflictError("changed in another session"));
    vi.mocked(fetchPage).mockResolvedValue(null);
    const store = createEditorStore();
    store.getState().setPage(createTestPage());

    const { result } = renderHook(() => usePageCrud(store));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.savePage();
    });

    expect(outcome).toBe(false);
    expect(mockSavePageQuery).toHaveBeenCalledTimes(1);
    expect(mockToast.warning).toHaveBeenCalled();
    expect(mockToast.error).not.toHaveBeenCalled();
    expect(store.getState().saveConflict).toBe(false);
  });

  it("returns false without calling the query when there is no page", async () => {
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.savePage();
    });

    expect(outcome).toBe(false);
    expect(mockSavePageQuery).not.toHaveBeenCalled();
  });
});

describe("usePageCrud.loadPage (owned page found)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().reset();
  });

  it("loads the first owned page when one exists", async () => {
    mockSupabaseWithPages([{ id: "owned-page" }]);
    vi.mocked(fetchPage).mockResolvedValue(createTestPage());
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPage();
    });

    expect(fetchPage).toHaveBeenCalledWith("owned-page");
    expect(store.getState().page).not.toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("sets an error when fetchPage returns null for an owned page", async () => {
    mockSupabaseWithPages([{ id: "owned-page" }]);
    vi.mocked(fetchPage).mockResolvedValue(null);
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPage();
    });

    expect(result.current.error).toMatch(/failed to load page data/i);
  });
});

describe("usePageCrud.loadPageById", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads a page by its id and stores it in the editor", async () => {
    vi.mocked(fetchPage).mockResolvedValue(createTestPage());
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPageById("test-page-id");
    });

    expect(fetchPage).toHaveBeenCalledWith("test-page-id");
    expect(store.getState().page).not.toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("sets an error message when fetchPage returns null", async () => {
    vi.mocked(fetchPage).mockResolvedValue(null);
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPageById("missing-id");
    });

    expect(result.current.error).toMatch(/failed to load page data/i);
    expect(store.getState().page).toBeNull();
  });

  it("sets an error message when fetchPage throws", async () => {
    vi.mocked(fetchPage).mockRejectedValue(new Error("network failure"));
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPageById("bad-id");
    });

    expect(result.current.error).toMatch(/failed to load page/i);
    expect(store.getState().page).toBeNull();
  });

  it("resets the undo history when a new page is loaded", async () => {
    // Simulate an admin who has edited page A: the temporal stack has snapshots.
    const store = createEditorStore();
    store.getState().setPage(createTestPage());
    store.getState().updatePage({ title: "Edited A" });
    expect(store.temporal.getState().pastStates.length).toBeGreaterThan(0);

    // Switching to page B must start a fresh baseline — no stale snapshots that
    // "go back" could pop to revert into the previous page.
    vi.mocked(fetchPage).mockResolvedValue({
      ...createTestPage(),
      id: "page-b",
    } as unknown as Page);

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPageById("page-b");
    });

    expect(store.temporal.getState().pastStates).toHaveLength(0);
    expect(store.temporal.getState().futureStates).toHaveLength(0);
    expect(store.getState().page?.id).toBe("page-b");
  });

  it("resets the preview to the main/home page when a new page is loaded", async () => {
    // A sub-page is being previewed from the previously edited page. Switching to
    // a different page must return the preview to the main page (previewSlug=null),
    // otherwise the stale slug renders "Section not found" in the live preview.
    useUIStore.getState().setPreviewSlug("some-old-sub-page");
    vi.mocked(fetchPage).mockResolvedValue(createTestPage());
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPageById("page-b");
    });

    expect(useUIStore.getState().previewSlug).toBeNull();
  });

  it("resets the selected section when a new page is loaded", async () => {
    // activeSectionId is a UI-store singleton (like previewSlug above); a stale
    // id from the previous page must not survive the switch, or "scroll to
    // section" silently no-ops against a section that isn't on the new page.
    useUIStore.getState().setActiveSectionId("some-old-section-id");
    vi.mocked(fetchPage).mockResolvedValue(createTestPage());
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPageById("page-b");
    });

    expect(useUIStore.getState().activeSectionId).toBeNull();
  });

  it("sets isLoading to true during fetch and false after", async () => {
    let resolve: (p: ReturnType<typeof createTestPage>) => void;
    vi.mocked(fetchPage).mockReturnValue(
      new Promise<ReturnType<typeof createTestPage>>((r) => { resolve = r; }),
    );
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    act(() => {
      void result.current.loadPageById("slow-page");
    });

    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolve!(createTestPage());
    });

    expect(result.current.isLoading).toBe(false);
  });
});

describe("usePageCrud.loadPage (no owned pages)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().reset();
  });

  it("does NOT auto-create and surfaces an empty-state error for non-admins", async () => {
    mockSupabaseWithPages([]);
    useAuthStore.getState().setAdmin(false);
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPage();
    });

    expect(createPage).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/don't have any pages yet/i);
  });

  // Regression: an editor collaborator owns 0 pages but is accepted on a shared
  // page. loadPage must fall back to the RLS-scoped (owner OR accepted
  // collaborator) lookup and land them on it, instead of the "no pages" screen.
  it("loads an accepted collaborator page for non-admins with no owned pages", async () => {
    mockSupabaseWithPages([], [{ id: "shared-page" }]);
    useAuthStore.getState().setAdmin(false);
    vi.mocked(fetchPage).mockResolvedValue(createTestPage());
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPage();
    });

    expect(createPage).not.toHaveBeenCalled();
    expect(fetchPage).toHaveBeenCalledWith("shared-page");
    expect(store.getState().page).not.toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("loads a random existing page for admins with no owned pages", async () => {
    mockSupabaseWithPages([], [{ id: "p1" }, { id: "p2" }, { id: "p3" }]);
    useAuthStore.getState().setAdmin(true);
    vi.mocked(fetchPage).mockResolvedValue(createTestPage());
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPage();
    });

    expect(createPage).not.toHaveBeenCalled();
    expect(fetchPage).toHaveBeenCalledTimes(1);
    const [firstCall] = vi.mocked(fetchPage).mock.calls;
    expect(["p1", "p2", "p3"]).toContain(firstCall?.[0]);
    expect(store.getState().page).not.toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("shows an empty state for admins when no pages exist anywhere", async () => {
    mockSupabaseWithPages([], []);
    useAuthStore.getState().setAdmin(true);
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPage();
    });

    expect(createPage).not.toHaveBeenCalled();
    expect(fetchPage).not.toHaveBeenCalled();
    expect(store.getState().page).toBeNull();
    expect(result.current.error).toMatch(/no pages yet/i);
  });
});

describe("usePageCrud request ordering", () => {
  beforeEach(() => { vi.clearAllMocks(); useAuthStore.getState().reset(); });

  it("does not acknowledge edits made while saving, and releases the save lock", async () => {
    const request = deferred<boolean>();
    mockSavePageQuery.mockReturnValueOnce(request.promise).mockResolvedValueOnce(true);
    const store = createEditorStore();
    store.getState().setPage(createTestPage());
    const { result } = renderHook(() => usePageCrud(store));
    let saving!: Promise<boolean>;
    act(() => { saving = result.current.savePage(); });
    const submitted = mockSavePageQuery.mock.calls[0]?.[0] as Page;
    act(() => { store.getState().updatePage({ title: "Edited during save" }); });
    await act(async () => {
      request.resolve(true);
      expect(await saving).toBe(false);
    });
    expect(submitted.title).toBe("Test Page");
    expect(store.getState().page?.title).toBe("Edited during save");
    expect(store.getState().saveStatus).toBe("dirty");
    await act(async () => { expect(await result.current.savePage()).toBe(true); });
    expect(store.getState().saveStatus).toBe("clean");
  });

  it("allows only one save RPC across two hook instances sharing a store", async () => {
    const request = deferred<boolean>();
    mockSavePageQuery.mockReturnValue(request.promise);
    const store = createEditorStore();
    store.getState().setPage(createTestPage());
    const { result } = renderHook(() => ({ first: usePageCrud(store), second: usePageCrud(store) }));
    let saving!: Promise<boolean>;
    act(() => { saving = result.current.first.savePage(); });
    let second!: Promise<boolean>;
    act(() => { second = result.current.second.savePage(); });
    expect(second).toBe(saving);
    expect(mockSavePageQuery).toHaveBeenCalledTimes(1);
    await act(async () => { request.resolve(true); await saving; });
  });

  it.each(["success", "failure", "rejection"] as const)(
    "ignores a previous page's save %s after navigation",
    async (outcome) => {
      const request = deferred<boolean>();
      mockSavePageQuery.mockReturnValue(request.promise);
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const { result } = renderHook(() => usePageCrud(store));
      let saving!: Promise<boolean>;
      act(() => { saving = result.current.savePage(); });
      act(() => { store.getState().setPage({ ...createTestPage(), id: "new-page" }); });
      await act(async () => {
        if (outcome === "rejection") request.reject(new Error("old failure"));
        else request.resolve(outcome === "success");
        expect(await saving).toBe(false);
      });
      expect(store.getState().page?.id).toBe("new-page");
      expect(store.getState().saveStatus).toBe("clean");
      expect(store.getState().lastSavedAt).toBeNull();
    },
  );

  it.each(["older first", "newer first"] as const)("loads the latest requested page when %s resolves", async (order) => {
    const older = deferred<Page | null>();
    const newer = deferred<Page | null>();
    vi.mocked(fetchPage).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => { first = result.current.loadPageById("B"); second = result.current.loadPageById("C"); });
    if (order === "older first") {
      await act(async () => { older.resolve({ ...createTestPage(), id: "B" }); await first; });
      expect(store.getState().page).toBeNull();
      expect(result.current.isLoading).toBe(true);
    }
    await act(async () => { newer.resolve({ ...createTestPage(), id: "C" }); await second; });
    if (order === "newer first") {
      await act(async () => { older.resolve({ ...createTestPage(), id: "B" }); await first; });
    }
    expect(store.getState().page?.id).toBe("C");
    expect(result.current.isLoading).toBe(false);
  });

  it("ignores an old load error while the latest request is pending", async () => {
    const older = deferred<Page | null>();
    const newer = deferred<Page | null>();
    vi.mocked(fetchPage).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => { first = result.current.loadPageById("B"); second = result.current.loadPageById("C"); });
    await act(async () => { older.reject(new Error("old request")); await first; });
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await act(async () => { newer.resolve({ ...createTestPage(), id: "C" }); await second; });
    expect(store.getState().page?.id).toBe("C");
  });

  it("lets explicit navigation supersede a pending default-page lookup", async () => {
    const older = deferred<Page | null>();
    mockSupabaseWithPages([{ id: "owned" }]);
    vi.mocked(fetchPage).mockReturnValueOnce(older.promise).mockResolvedValueOnce({ ...createTestPage(), id: "explicit" });
    const store = createEditorStore();
    const { result } = renderHook(() => usePageCrud(store));
    let first!: Promise<void>;
    await act(async () => { first = result.current.loadPage(); });
    expect(fetchPage).toHaveBeenCalledWith("owned");
    await act(async () => { await result.current.loadPageById("explicit"); });
    await act(async () => { older.resolve(createTestPage()); await first; });
    expect(store.getState().page?.id).toBe("explicit");
  });

  it("does not load a page after its hook unmounts", async () => {
    const request = deferred<Page | null>();
    vi.mocked(fetchPage).mockReturnValue(request.promise);
    const store = createEditorStore();
    const { result, unmount } = renderHook(() => usePageCrud(store));
    let loading!: Promise<void>;
    act(() => { loading = result.current.loadPageById("late"); });
    unmount();
    request.resolve(createTestPage());
    await loading;
    expect(store.getState().page).toBeNull();
  });
});
