/**
 * @file use-backup-recovery.collab.test.ts
 * @description FLAG-ON collab mode (C4c). With `VITE_YJS_EDITOR` mocked on and a
 * Y.Doc-backed store, the server persists continuously, so the startup
 * backup-recovery flow is OBSOLETE — `useBackupRecovery` must never surface a
 * recovery candidate (even when a newer differing backup exists) and must mark
 * startup recovery resolved. The flag-off Immer recovery behaviour is covered by
 * use-backup-recovery.test.ts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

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

const { mockGetLatestBackup, mockIsBackupNewer, mockClearBackups } = vi.hoisted(() => ({
  mockGetLatestBackup: vi.fn(),
  mockIsBackupNewer: vi.fn(),
  mockClearBackups: vi.fn(),
}));
vi.mock("@/lib/backup", () => ({
  getLatestBackup: mockGetLatestBackup,
  isBackupNewer: mockIsBackupNewer,
  clearBackups: mockClearBackups,
}));

import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { useBackupRecovery } from "../use-backup-recovery";

afterEach(() => { vi.clearAllMocks(); });

describe("useBackupRecovery — collab mode", () => {
  it("never offers a candidate and marks startup recovery resolved", () => {
    // Even with a newer differing backup available, collab mode ignores it.
    mockGetLatestBackup.mockReturnValue({
      pageId: "page",
      timestamp: Date.now(),
      page: { id: "page", title: "backup" },
    });
    mockIsBackupNewer.mockReturnValue(true);

    const store = createYjsEditorStore();
    store.getState().setPage({ id: "page", owner_id: "owner", version: 0, sections: [] });
    const onResolved = vi.fn();

    const { result } = renderHook(() => useBackupRecovery(store, { onResolved }));

    expect(result.current.showRecovery).toBe(false);
    expect(result.current.backup).toBeNull();
    expect(mockGetLatestBackup).not.toHaveBeenCalled();
    expect(onResolved).toHaveBeenCalled();
  });
});
