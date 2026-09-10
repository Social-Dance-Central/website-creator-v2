import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { createEditorStore } from "@/store/editor-store";
import { createPage, fetchPage } from "@/lib/supabase/queries";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuthStore, useUIStore } from "@/store";
import type { Page } from "@/types";

// ── Mocks ───────────────────────────────────────────────────────────────────

const { mockSavePageQuery } = vi.hoisted(() => ({
  mockSavePageQuery: vi.fn(),
}));

vi.mock("@/lib/supabase/queries", () => ({
  savePage: mockSavePageQuery,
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
 *   2. any page:     from(...).select("id").limit(100)   (admin random fallback)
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

  it("returns false and marks error when the query fails", async () => {
    mockSavePageQuery.mockRejectedValue(new Error("Save failed"));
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
