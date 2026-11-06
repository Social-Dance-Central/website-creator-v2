import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useBackupRecovery } from "@/hooks/editor/use-backup-recovery";
import { createLocalEditorStore as createEditorStore } from "@/test/local-editor-store";
import { saveBackup } from "@/lib/backup";
import { appPageToDbWrites } from "@/lib/supabase/adapters";
import type { Page, Section } from "@/types";
import type { BackupEntry } from "@/lib/backup";
import type * as BackupModule from "@/lib/backup";

// FLAG-OFF (Immer) suite: startup backup-recovery only runs off the collab path.
// Pin the flag off so `createEditorStore` is the Immer store under either test
// run; the collab no-op is covered by use-backup-recovery.collab.test.ts. (C4c)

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
    const store = createEditorStore();
    store.getState().setPage(page);
    // A newer backup with identical content has nothing to restore. Back up the page as the
    // store holds it: the Y.Doc normalizes a loaded page, so the raw fixture differs.
    mockGetLatestBackup.mockReturnValue(makeBackup(store.getState().page ?? page, "2026-06-01T11:00:00.000Z"));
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

describe("useBackupRecovery — restore preserves the freshly-loaded version (regression E-H1)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not resurrect a stale version, so the recovered page can still be saved", () => {
    // Reproduces the data-recovery bug: a page loads at v0, an edit autosaves
    // (markSaved bumps persistedPage to v1 but never touches the live
    // page.version), a crash backup captures that stale live page, and then a
    // later session reloads the true DB row at v1. Restoring the backup must
    // keep v1 -- resurrecting v0 would make every subsequent save submit an
    // outdated p_expected_version and fail forever with a save conflict.
    const store = createEditorStore();
    const loadedV0 = makePage("page-1", [makeSection("s1")], "2026-06-01T10:00:00.000Z");
    loadedV0.version = 0;
    store.getState().setPage(loadedV0);

    // Autosave completes: persistedPage moves to v1, live page.version stays frozen.
    store.getState().markSaved({ ...loadedV0 }, 1);
    expect(store.getState().page?.version).toBe(0);
    expect(store.getState().persistedPage?.version).toBe(1);

    // A crash backup is written from the (stale-version) live page.
    const staleBackup = saveBackup("page-1", store.getState().page!);
    expect(staleBackup).not.toBeNull();
    // Defense in depth: saveBackup must strip version/updated_at so a stale
    // value can never travel in a backup at all.
    expect(staleBackup?.page.version).toBeUndefined();
    expect(staleBackup?.page.updated_at).toBeUndefined();

    // A fresh reload of the page returns the true DB version (v1).
    const reloadedV1 = makePage("page-1", [makeSection("s1")], "2026-06-01T10:05:00.000Z");
    reloadedV1.version = 1;
    mockGetLatestBackup.mockReturnValue(staleBackup);
    store.getState().setPage(reloadedV1);

    const { result } = renderHook(() => useBackupRecovery(store));
    expect(result.current.showRecovery).toBe(true);

    act(() => { result.current.handleRestore(); });

    expect(store.getState().page?.version).toBe(1);
    expect(store.getState().page?.updated_at).toBe(reloadedV1.updated_at);
  });
});

describe("useBackupRecovery — restore must not erase the save's deletion baseline (regression E-C1)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps persistedPage as the pre-restore DB row so a restore that drops a section still tombstones it on save", () => {
    // DB page (the freshly-loaded baseline) has two sections.
    const dbPage = makePage("page-1", [makeSection("s1"), makeSection("s2")], "2026-06-01T10:00:00.000Z");
    dbPage.version = 3;
    const store = createEditorStore();
    store.getState().setPage(dbPage);
    expect(store.getState().persistedPage?.sections?.map((s) => s.id)).toEqual(["s1", "s2"]);

    // A backup captured before s2 existed only has s1. Restoring it must not
    // silently drop s2 from the save's tombstone diff.
    const backupPage = makePage("page-1", [makeSection("s1")], "2026-06-01T09:00:00.000Z");
    const backup = makeBackup(backupPage, "2026-06-01T11:00:00.000Z");
    mockGetLatestBackup.mockReturnValue(backup);

    const { result } = renderHook(() => useBackupRecovery(store));
    expect(result.current.showRecovery).toBe(true);

    act(() => { result.current.handleRestore(); });

    // The restored live page only has s1 (the backup's content).
    expect(store.getState().page?.sections?.map((s) => s.id)).toEqual(["s1"]);

    // Critical: persistedPage must still be the pre-restore DB row (still has
    // s2). If restore used setPage instead of replacePage, this baseline would
    // get overwritten to the restored (s2-less) snapshot, the deletion diff
    // below would compute empty, and s2 would silently resurrect on the next
    // save + reload instead of being tombstoned.
    expect(store.getState().persistedPage?.sections?.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(store.getState().saveStatus).toBe("dirty");

    // Reproduce the save RPC's own p_deletions.sections diff (queries.ts
    // savePage): baseline (persistedPage) sections absent from the live page.
    const { page, persistedPage } = store.getState();
    const previous = appPageToDbWrites(persistedPage!);
    const next = appPageToDbWrites(page!);
    const deletedSectionIds = previous.sections
      .filter((s) => !next.sections.some((n) => n.id === s.id))
      .map((s) => s.id);
    expect(deletedSectionIds).toContain("s2");
  });
});
