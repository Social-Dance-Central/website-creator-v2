import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { createEditorStore } from "@/store/editor-store";
import { createPage, fetchPage } from "@/lib/supabase/queries";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuthStore } from "@/store";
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
 * Build a minimal supabase client mock whose pages_v2 owner query resolves to
 * `ownedRows`. Mirrors the chain used in loadPage:
 *   from(...).select(...).eq(...).order(...).limit(...)
 */
function mockSupabaseWithOwnedPages(ownedRows: { id: string }[]) {
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: ownedRows, error: null }),
  };
  vi.mocked(getSupabaseClient).mockReturnValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } } }) },
    from: vi.fn().mockReturnValue(builder),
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
    mockSavePageQuery.mockResolvedValue(true);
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
    mockSavePageQuery.mockResolvedValue(false);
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

describe("usePageCrud.loadPage (no owned pages)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().reset();
  });

  it("does NOT auto-create and surfaces an empty-state error for non-admins", async () => {
    mockSupabaseWithOwnedPages([]);
    useAuthStore.getState().setAdmin(false);
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPage();
    });

    expect(createPage).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/don't have any pages yet/i);
  });

  it("auto-creates the default page for admins", async () => {
    mockSupabaseWithOwnedPages([]);
    useAuthStore.getState().setAdmin(true);
    vi.mocked(createPage).mockResolvedValue("new-page-id");
    vi.mocked(fetchPage).mockResolvedValue(createTestPage());
    const store = createEditorStore();

    const { result } = renderHook(() => usePageCrud(store));

    await act(async () => {
      await result.current.loadPage();
    });

    expect(createPage).toHaveBeenCalledWith({ title: "My Website", slug: "my-site" });
    expect(result.current.error).toBeNull();
  });
});
