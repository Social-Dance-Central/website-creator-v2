import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useBackupRecovery } from "@/hooks/editor/use-backup-recovery";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";
import type { BackupEntry } from "@/lib/backup";
import type * as BackupModule from "@/lib/backup";

// ── Mocks ───────────────────────────────────────────────────────────────────

const { mockGetLatestBackup, mockClearBackups } = vi.hoisted(() => ({
  mockGetLatestBackup: vi.fn<() => BackupEntry | null>(),
  mockClearBackups: vi.fn(),
}));

vi.mock("@/lib/backup", async (importOriginal) => ({
  ...await importOriginal<typeof BackupModule>(),
  getLatestBackup: mockGetLatestBackup,
  clearBackups: mockClearBackups,
}));

// ── Fixtures ──────────────────────────────────────────────────────────────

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

function makePage(id: string, sections: Section[], updatedAt?: string): Page {
  return {
    id,
    owner_id: "owner",
    title: "Test",
    sections,
    updated_at: updatedAt,
  } as unknown as Page;
}

function makeBackup(page: Page, timestamp: string): BackupEntry {
  return {
    id: "backup_1",
    pageId: page.id,
    timestamp,
    sectionCount: page.sections?.length ?? 0,
    page,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("useBackupRecovery — no page loaded", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetLatestBackup.mockReturnValue(null);
  });

  it("shows no recovery banner when the store has no page", () => {
    const store = createEditorStore();
    const { result } = renderHook(() => useBackupRecovery(store));
    expect(result.current.showRecovery).toBe(false);
    expect(result.current.backup).toBeNull();
  });
});

describe("useBackupRecovery — no backup available", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetLatestBackup.mockReturnValue(null);
  });

  it("shows no recovery banner when there is no stored backup", () => {
    const store = createEditorStore();
    store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    const { result } = renderHook(() => useBackupRecovery(store));
    expect(result.current.showRecovery).toBe(false);
    expect(result.current.backup).toBeNull();
  });
});

describe("useBackupRecovery — backup is stale (not newer than DB)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("hides recovery when backup timestamp is not newer than updated_at", () => {
    const dbTime = "2026-06-01T10:00:00.000Z";
    const backupTime = "2026-06-01T09:59:00.000Z"; // older
    const page = makePage("page-1", [makeSection("s1")], dbTime);
    mockGetLatestBackup.mockReturnValue(makeBackup(page, backupTime));

    const store = createEditorStore();
    store.getState().setPage(page);
    const { result } = renderHook(() => useBackupRecovery(store));
    expect(result.current.showRecovery).toBe(false);
  });
});

describe("useBackupRecovery — backup matches saved content", () => {
  beforeEach(() => vi.clearAllMocks());

  it("hides recovery when backup content matches current page content", () => {
    const page = makePage("page-1", [makeSection("s1")], "2026-06-01T10:00:00.000Z");
    // A newer backup with identical content has nothing to restore.
    const backup = makeBackup(page, "2026-06-01T11:00:00.000Z");
    mockGetLatestBackup.mockReturnValue(backup);

    const store = createEditorStore();
    store.getState().setPage(page);
    const { result } = renderHook(() => useBackupRecovery(store));
    expect(result.current.showRecovery).toBe(false);
  });
});

describe("useBackupRecovery — valid recoverable backup", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows recovery banner when backup is newer and content differs", () => {
    const savedPage = makePage("page-1", [makeSection("s1")], "2026-06-01T10:00:00.000Z");
    const backupPage = makePage("page-1", [makeSection("s1"), makeSection("s2")]);
    const backup = makeBackup(backupPage, "2026-06-01T11:00:00.000Z");
    mockGetLatestBackup.mockReturnValue(backup);

    const store = createEditorStore();
    store.getState().setPage(savedPage);
    const { result } = renderHook(() => useBackupRecovery(store));

    expect(result.current.showRecovery).toBe(true);
    expect(result.current.backup).not.toBeNull();
    expect(result.current.backup?.sectionCount).toBe(2);
  });

  it("handleRestore merges the backup page onto the current page", () => {
    const savedPage = makePage("page-1", [makeSection("s1")], "2026-06-01T10:00:00.000Z");
    const backupPage = makePage("page-1", [makeSection("s1"), makeSection("s2")]);
    const backup = makeBackup(backupPage, "2026-06-01T11:00:00.000Z");
    mockGetLatestBackup.mockReturnValue(backup);

    const store = createEditorStore();
    store.getState().setPage(savedPage);
    const { result } = renderHook(() => useBackupRecovery(store));

    act(() => {
      result.current.handleRestore();
    });

    expect(store.getState().page?.sections).toHaveLength(2);
    expect(store.getState().saveStatus).toBe("dirty");
    expect(result.current.showRecovery).toBe(false);
    expect(result.current.backup).toBeNull();
  });

  it("handleDiscard clears backups and hides the banner", () => {
    const savedPage = makePage("page-1", [makeSection("s1")], "2026-06-01T10:00:00.000Z");
    const backupPage = makePage("page-1", [makeSection("s1"), makeSection("s2")]);
    const backup = makeBackup(backupPage, "2026-06-01T11:00:00.000Z");
    mockGetLatestBackup.mockReturnValue(backup);

    const store = createEditorStore();
    store.getState().setPage(savedPage);
    const { result } = renderHook(() => useBackupRecovery(store));

    act(() => {
      result.current.handleDiscard();
    });

    expect(mockClearBackups).toHaveBeenCalledWith("page-1");
    expect(result.current.showRecovery).toBe(false);
    expect(result.current.backup).toBeNull();
  });

  it("handleRestore does nothing when backup is null", () => {
    mockGetLatestBackup.mockReturnValue(null);
    const store = createEditorStore();
    store.getState().setPage(makePage("page-1", [makeSection("s1")]));
    const { result } = renderHook(() => useBackupRecovery(store));

    act(() => {
      result.current.handleRestore();
    });

    // No crash, no change to page.
    expect(store.getState().page?.sections).toHaveLength(1);
  });
});

describe("useBackupRecovery — legacy backup (sections only, no page.id)", () => {
  afterEach(() => vi.clearAllMocks());

  it("compares only sections for legacy backups and shows recovery when sections differ", () => {
    const savedPage = makePage("page-1", [makeSection("s1")], "2026-06-01T10:00:00.000Z");
    // Legacy backup: page object has no id field.
    const legacyPage = { sections: [makeSection("s1"), makeSection("s2")] } as unknown as Page;
    const backup: BackupEntry = {
      id: "backup_legacy",
      pageId: "page-1",
      timestamp: "2026-06-01T11:00:00.000Z",
      sectionCount: 2,
      page: legacyPage,
    };
    mockGetLatestBackup.mockReturnValue(backup);

    const store = createEditorStore();
    store.getState().setPage(savedPage);
    const { result } = renderHook(() => useBackupRecovery(store));

    expect(result.current.showRecovery).toBe(true);
  });
});

describe("useBackupRecovery — editor shell lifecycle", () => {
  beforeEach(() => vi.clearAllMocks());

  it("offers a differing backup even one second after the saved version", () => {
    const page = makePage("p", [], "2026-06-01T10:00:00.000Z");
    mockGetLatestBackup.mockReturnValue(makeBackup({ ...page, title: "Recovered" }, "2026-06-01T10:00:01.000Z"));
    const store = createEditorStore();
    store.getState().setPage(page);
    const { result } = renderHook(() => useBackupRecovery(store));
    expect(result.current.showRecovery).toBe(true);
  });

  it("resolves once when no candidate exists, including after callback rerenders", () => {
    mockGetLatestBackup.mockReturnValue(null);
    const store = createEditorStore();
    store.getState().setPage(makePage("p", []));
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ onResolved }) => useBackupRecovery(store, { onResolved }), {
      initialProps: { onResolved: first },
    });
    rerender({ onResolved: second });
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    expect(mockGetLatestBackup).toHaveBeenCalledOnce();
  });

  it("skips resolved startup recovery on a shell retry", () => {
    const page = makePage("p", []);
    mockGetLatestBackup.mockReturnValue(makeBackup({ ...page, title: "Older session" }, "2026-06-01T11:00:00.000Z"));
    const store = createEditorStore();
    store.getState().setPage(page);
    const { result } = renderHook(() => useBackupRecovery(store, { skipRecovery: true }));
    expect(result.current.showRecovery).toBe(false);
    expect(mockGetLatestBackup).not.toHaveBeenCalled();
  });

  it("restores a legacy snapshot without replacing current page fields and resolves recovery", () => {
    const page = makePage("p", [], "2026-06-01T10:00:00.000Z");
    const backup = makeBackup(page, "2026-06-01T11:00:00.000Z");
    backup.page = { sections: [makeSection("restored")] } as Page;
    mockGetLatestBackup.mockReturnValue(backup);
    const store = createEditorStore();
    store.getState().setPage(page);
    const onResolved = vi.fn();
    const { result } = renderHook(() => useBackupRecovery(store, { onResolved }));
    act(() => { result.current.handleRestore(); });
    expect(store.getState().page?.id).toBe("p");
    expect(store.getState().page?.title).toBe(page.title);
    expect(store.getState().page?.sections?.[0]?.id).toBe("restored");
    expect(store.getState().saveStatus).toBe("dirty");
    expect(onResolved).toHaveBeenCalledOnce();
    expect(result.current.showRecovery).toBe(false);
  });

  it("checks late-loaded pages and prevents an old restore callback changing the next page", () => {
    const store = createEditorStore();
    const first = makePage("first", []);
    mockGetLatestBackup.mockReturnValue(makeBackup({ ...first, title: "Recovered" }, "2026-06-01T11:00:00.000Z"));
    const { result } = renderHook(() => useBackupRecovery(store));
    act(() => { store.getState().setPage(first); });
    expect(result.current.showRecovery).toBe(true);
    const oldRestore = result.current.handleRestore;
    mockGetLatestBackup.mockReturnValue(null);
    act(() => { store.getState().setPage(makePage("second", [])); });
    act(() => { oldRestore(); });
    expect(store.getState().page?.id).toBe("second");
    expect(store.getState().saveStatus).toBe("clean");
    expect(result.current.showRecovery).toBe(false);
  });
});
