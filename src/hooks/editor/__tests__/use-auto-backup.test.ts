import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAutoBackup } from "@/hooks/editor/use-auto-backup";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";

// FLAG-OFF (Immer) suite: local auto-backup only runs off the collab path. Pin
// the flag off so `createEditorStore` is the Immer store under either test run;
// the collab no-op is covered by use-auto-backup.collab.test.ts. (C4c)
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: false }));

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

  // P1: the subscription runs on every store write. It used to JSON.stringify the
  // whole page there, BEFORE the debounce; serialization now happens only inside
  // the debounced write, and change detection is a page-identity compare.
  describe("serialization", () => {
    it("does not serialize the page in the subscription", () => {
      const store = createEditorStore();
      renderHook(() => useAutoBackup(store));
      act(() => {
        store.getState().setPage(makePage("page-1", [makeSection("s1")]));
      });

      const spy = vi.spyOn(JSON, "stringify");
      try {
        // An edit: the hook must arm the debounce without serializing anything.
        act(() => {
          store.getState().updateSectionContent("s1", { bio: "Typed" });
        });
        expect(spy).not.toHaveBeenCalled();

        // Save-status churn leaves `page` identical — still nothing to do.
        act(() => {
          store.getState().markSaving();
          store.getState().markSaved();
        });
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }

      // The debounced write still lands.
      act(() => {
        vi.advanceTimersByTime(DEBOUNCE_MS + 100);
      });
      expect(mockSaveBackup).toHaveBeenCalled();
    });
  });
});
