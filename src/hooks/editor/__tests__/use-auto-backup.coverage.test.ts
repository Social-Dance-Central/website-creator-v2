/**
 * use-auto-backup coverage gaps — triggerBackup, isBackingUp state, mount-time
 * backup restoration, debounce timer cancelled on unmount, no page on store.
 * Complements use-auto-backup.test.ts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAutoBackup } from "@/hooks/editor/use-auto-backup";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";

// FLAG-OFF (Immer) suite — see use-auto-backup.test.ts. Pin the flag off so
// `createEditorStore` is the Immer store under either test run. (C4c)
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: false }));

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
  return { id, owner_id: "owner", title: "Test", sections } as unknown as Page;
}

const DEBOUNCE_MS = 2000;

beforeEach(() => {
  vi.clearAllMocks();
  mockGetLatestBackup.mockReturnValue(null);
  mockSaveBackup.mockImplementation((pageId: string, page: Page) => ({
    id: "backup_1",
    pageId,
    timestamp: "2026-07-01T00:00:00.000Z",
    sectionCount: page.sections?.length ?? 0,
    page,
  }));
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// triggerBackup — immediate backup without debounce
// ---------------------------------------------------------------------------
describe("useAutoBackup — triggerBackup", () => {
  it("calls saveBackup immediately when triggerBackup is invoked", () => {
    const store = createEditorStore();
    const { result } = renderHook(() => useAutoBackup(store));

    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });

    act(() => {
      result.current.triggerBackup();
    });

    expect(mockSaveBackup).toHaveBeenCalledTimes(1);
  });

  it("updates lastBackupTime after triggerBackup succeeds", () => {
    const store = createEditorStore();
    const { result } = renderHook(() => useAutoBackup(store));

    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });

    act(() => {
      result.current.triggerBackup();
    });

    expect(result.current.lastBackupTime).not.toBeNull();
  });

  it("does NOT call saveBackup when triggerBackup is invoked with no page loaded", () => {
    const store = createEditorStore();
    const { result } = renderHook(() => useAutoBackup(store));

    act(() => {
      result.current.triggerBackup();
    });

    expect(mockSaveBackup).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// isBackingUp state
// ---------------------------------------------------------------------------
describe("useAutoBackup — isBackingUp", () => {
  it("sets isBackingUp to true while the debounce timer is pending", () => {
    const store = createEditorStore();
    const { result } = renderHook(() => useAutoBackup(store));

    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });

    // Edit triggers debounce
    act(() => {
      store.getState().addSection("about");
    });

    // Before the debounce fires, isBackingUp should be true
    expect(result.current.isBackingUp).toBe(true);
  });

  it("sets isBackingUp back to false after the debounce timer fires", () => {
    const store = createEditorStore();
    const { result } = renderHook(() => useAutoBackup(store));

    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });

    act(() => {
      store.getState().addSection("about");
    });

    act(() => {
      vi.advanceTimersByTime(DEBOUNCE_MS + 100);
    });

    expect(result.current.isBackingUp).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Mount-time backup timestamp restoration
// ---------------------------------------------------------------------------
describe("useAutoBackup — existing backup on mount", () => {
  it("restores lastBackupTime from storage when a backup exists for the page", () => {
    const existingBackup = {
      id: "old_backup",
      pageId: "page-1",
      timestamp: "2026-07-01T10:00:00.000Z",
      sectionCount: 1,
      page: makePage("page-1", []),
    };
    mockGetLatestBackup.mockReturnValue(existingBackup);

    const store = createEditorStore();
    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });

    const { result } = renderHook(() => useAutoBackup(store));

    expect(result.current.lastBackupTime).not.toBeNull();
    expect(result.current.lastBackupTime?.toISOString()).toBe("2026-07-01T10:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// No state changes when page is cleared
// ---------------------------------------------------------------------------
describe("useAutoBackup — page becomes null", () => {
  it("does NOT write a backup when the page is cleared from the store", () => {
    const store = createEditorStore();
    renderHook(() => useAutoBackup(store));

    act(() => {
      store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    });

    // Clear the page
    act(() => {
      store.setState({ page: null });
    });

    act(() => {
      vi.advanceTimersByTime(DEBOUNCE_MS + 100);
    });

    expect(mockSaveBackup).not.toHaveBeenCalled();
  });
});
