import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAutoBackup } from "@/hooks/editor/use-auto-backup";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";

// ── Mocks ───────────────────────────────────────────────────────────────────

const { mockSaveBackup, mockGetLatestBackup } = vi.hoisted(() => ({
  mockSaveBackup: vi.fn(),
  mockGetLatestBackup: vi.fn(),
}));

vi.mock("@/lib/backup", () => ({
  saveBackup: mockSaveBackup,
  getLatestBackup: mockGetLatestBackup,
}));

function makeSection(id: string): Section {
  return {
    id,
    type: "about",
    label: "About",
    show: true,
    sort_order: 0,
    layout: "card",
    content: { bio: "", image: "", image_alt: "" },
  } as unknown as Section;
}

function makePage(id: string, sections: Section[]): Page {
  return {
    id,
    owner_id: "owner",
    title: "Test",
    sections,
  } as unknown as Page;
}

const DEBOUNCE_MS = 2000;

// ── Tests ─────────────────────────────────────────────────────────────────

describe("useAutoBackup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetLatestBackup.mockReturnValue(null);
    mockSaveBackup.mockImplementation((pageId: string, page: Page) => ({
      id: "backup_1",
      pageId,
      timestamp: "2026-06-02T00:00:00.000Z",
      sectionCount: page.sections?.length ?? 0,
      page,
    }));
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does NOT write a backup when a page is first loaded (load is not an edit)", () => {
    const store = createEditorStore();
    renderHook(() => useAutoBackup(store));

    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });
    act(() => {
      vi.advanceTimersByTime(DEBOUNCE_MS + 100);
    });

    expect(mockSaveBackup).not.toHaveBeenCalled();
  });

  it("writes a backup after a real section change on the loaded page", () => {
    const store = createEditorStore();
    renderHook(() => useAutoBackup(store));

    // Initial load — establishes baseline, no backup.
    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });

    // A genuine edit to the same page.
    act(() => {
      store.getState().addSection("about");
    });
    act(() => {
      vi.advanceTimersByTime(DEBOUNCE_MS + 100);
    });

    expect(mockSaveBackup).toHaveBeenCalledTimes(1);
    expect(mockSaveBackup).toHaveBeenCalledWith(
      "page-1",
      expect.objectContaining({ id: "page-1" }),
    );
  });

  it("writes a backup after a palette change (not just section edits)", () => {
    const store = createEditorStore();
    renderHook(() => useAutoBackup(store));

    // Initial load — establishes baseline, no backup.
    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });

    // A non-section edit: changing the palette must still trigger a backup, so
    // palette/hero/SEO work is not lost on tab close.
    act(() => {
      store.getState().updatePage({ color_primary: "#123456" });
    });
    act(() => {
      vi.advanceTimersByTime(DEBOUNCE_MS + 100);
    });

    expect(mockSaveBackup).toHaveBeenCalledTimes(1);
    expect(mockSaveBackup).toHaveBeenCalledWith(
      "page-1",
      expect.objectContaining({ color_primary: "#123456" }),
    );
  });

  it("does NOT write a backup when switching to a different page", () => {
    const store = createEditorStore();
    renderHook(() => useAutoBackup(store));

    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });
    act(() => {
      vi.advanceTimersByTime(DEBOUNCE_MS + 100);
    });
    mockSaveBackup.mockClear();

    // Switching pages is a load, not an edit — no backup for the new page.
    act(() => {
      store.getState().setPage(makePage("page-2", [makeSection("s2")]));
    });
    act(() => {
      vi.advanceTimersByTime(DEBOUNCE_MS + 100);
    });

    expect(mockSaveBackup).not.toHaveBeenCalled();
  });
});
