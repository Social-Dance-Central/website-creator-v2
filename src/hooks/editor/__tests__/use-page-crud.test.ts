import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { createEditorStore } from "@/store/editor-store";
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
