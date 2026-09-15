/**
 * @file use-auto-backup.collab.test.ts
 * @description FLAG-ON collab mode (C4c). With `VITE_YJS_EDITOR` mocked on and a
 * Y.Doc-backed store, the server persists continuously, so the local
 * localStorage auto-backup is OBSOLETE — `useAutoBackup` must never write a
 * backup (on load, on edit, or via the manual `triggerBackup`) and reports no
 * `lastBackupTime`. The flag-off Immer backup behaviour is covered by
 * use-auto-backup.test.ts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

// Flag ON for this suite only.
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: true }));

// The Y.Doc store imports the provider transitively; mock it so no socket opens.
vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    synced = false;
    destroy = vi.fn();
  }
  return { HocuspocusProvider };
});

const { mockSaveBackup, mockGetLatestBackup } = vi.hoisted(() => ({
  mockSaveBackup: vi.fn(),
  mockGetLatestBackup: vi.fn(),
}));
vi.mock("@/lib/backup", () => ({
  saveBackup: mockSaveBackup,
  getLatestBackup: mockGetLatestBackup,
}));

import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { useAutoBackup } from "../use-auto-backup";

afterEach(() => { vi.clearAllMocks(); });

describe("useAutoBackup — collab mode", () => {
  it("never reads or writes a local backup and reports no lastBackupTime", () => {
    vi.useFakeTimers();
    try {
      const store = createYjsEditorStore();
      store.getState().setPage({ id: "page", owner_id: "owner", version: 0, sections: [] });

      const { result } = renderHook(() => useAutoBackup(store, 10));

      act(() => { store.getState().updatePage({ title: "edited" }); });
      act(() => { vi.advanceTimersByTime(1000); });
      // Manual flush is a no-op too.
      act(() => { result.current.triggerBackup(); });

      expect(mockSaveBackup).not.toHaveBeenCalled();
      expect(mockGetLatestBackup).not.toHaveBeenCalled();
      expect(result.current.lastBackupTime).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
