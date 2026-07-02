import { saveBackup, getLatestBackup, getAllBackups, clearBackups, isBackupNewer } from "@/lib/backup";
import { MAX_BACKUPS_PER_PAGE } from "@/constants/limits";
import type { Page, Section } from "@/types";

function makeLocalStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => { store.clear(); },
    get length() { return store.size; },
    key: (index: number) => [...store.keys()][index] ?? null,
  };
}

function makeSection(id: string): Section {
  return {
    id,
    type: "about" as const,
    label: "About",
    show: true,
    sort_order: 0,
    layout: "card" as const,
    content: { bio: "", image: "", image_alt: "" },
  } as unknown as Section;
}

function makePage(id: string, sections: Section[]): Page {
  return { id, owner_id: "owner", title: "Test", sections } as unknown as Page;
}

beforeEach(() => {
  vi.spyOn(window, "localStorage", "get").mockReturnValue(makeLocalStorageMock());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("saveBackup", () => {
  it("creates a backup entry with correct shape", () => {
    const result = saveBackup("page1", makePage("page1", [makeSection("s1")]));
    expect(result).not.toBeNull();
    expect(result?.pageId).toBe("page1");
    expect(result?.sectionCount).toBe(1);
    expect(result?.page.sections).toHaveLength(1);
    expect(result?.id).toMatch(/^backup_/);
  });

  it("stores the full page (palette/SEO survive, not just sections)", () => {
    const page = makePage("page1", [makeSection("s1")]);
    (page as Record<string, unknown>).color_primary = "#abcdef";
    (page as Record<string, unknown>).seo_title = "My SEO";
    const result = saveBackup("page1", page);
    expect((result?.page as Record<string, unknown>).color_primary).toBe("#abcdef");
    expect((result?.page as Record<string, unknown>).seo_title).toBe("My SEO");
  });
});

describe("getLatestBackup", () => {
  it("returns the most recently saved backup", () => {
    saveBackup("page1", makePage("page1", [makeSection("s1")]));
    saveBackup("page1", makePage("page1", [makeSection("s2"), makeSection("s3")]));
    const latest = getLatestBackup("page1");
    expect(latest?.sectionCount).toBe(2);
    expect(latest?.page.sections).toHaveLength(2);
  });

  it("returns null when no backup exists", () => {
    expect(getLatestBackup("nonexistent")).toBeNull();
  });

  it("normalizes a legacy section-only backup into page.sections", () => {
    // Write a pre-migration entry (sections only, no `page`) directly.
    const legacy = {
      id: "backup_legacy",
      pageId: "page1",
      timestamp: new Date().toISOString(),
      sectionCount: 1,
      sections: [makeSection("legacy-1")],
    };
    localStorage.setItem("sdc_backup_page1_0", JSON.stringify(legacy));
    localStorage.setItem("sdc_backup_index_page1", "0");

    const latest = getLatestBackup("page1");
    expect(latest?.page.sections).toHaveLength(1);
    expect(latest?.page.sections?.[0]?.id).toBe("legacy-1");
  });
});

describe("rolling slots", () => {
  it("keeps only MAX_BACKUPS_PER_PAGE backups after saving more", () => {
    for (let i = 0; i < MAX_BACKUPS_PER_PAGE + 1; i++) {
      saveBackup("page1", makePage("page1", [makeSection(`s${String(i)}`)]));
    }
    const all = getAllBackups("page1");
    expect(all.length).toBeLessThanOrEqual(MAX_BACKUPS_PER_PAGE);
  });
});

describe("clearBackups", () => {
  it("removes all backups for the page", () => {
    saveBackup("page1", makePage("page1", [makeSection("s1")]));
    clearBackups("page1");
    expect(getLatestBackup("page1")).toBeNull();
    expect(getAllBackups("page1")).toHaveLength(0);
  });
});

describe("isBackupNewer", () => {
  it("returns true when compareTime is null", () => {
    const backup = saveBackup("page1", makePage("page1", [makeSection("s1")]))!;
    expect(isBackupNewer(backup, null)).toBe(true);
  });

  it("returns true when backup is newer than compareTime", () => {
    const old = new Date(Date.now() - 10_000).toISOString();
    const backup = saveBackup("page1", makePage("page1", [makeSection("s1")]))!;
    expect(isBackupNewer(backup, old)).toBe(true);
  });

  it("returns false when backup is older than compareTime", () => {
    const backup = saveBackup("page1", makePage("page1", [makeSection("s1")]))!;
    const future = new Date(Date.now() + 10_000).toISOString();
    expect(isBackupNewer(backup, future)).toBe(false);
  });
});
