import { saveBackup, getLatestBackup, getAllBackups, clearBackups, isBackupNewer } from "@/lib/backup";
import { MAX_BACKUPS_PER_PAGE } from "@/constants/limits";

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

function makeSection(id: string) {
  return {
    id,
    type: "about" as const,
    order: 0,
    visible: true,
    title: "",
    subtitle: "",
    body: "",
    layout: "default" as const,
    background_type: "color" as const,
    background_color: "",
    background_image: "",
    background_video: "",
    background_gradient_start: "",
    background_gradient_end: "",
    background_gradient_direction: "to-b" as const,
    text_color: "",
    content: { bio: "", image: "", image_alt: "" },
  };
}

beforeEach(() => {
  vi.spyOn(window, "localStorage", "get").mockReturnValue(makeLocalStorageMock());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("saveBackup", () => {
  it("creates a backup entry with correct shape", () => {
    const sections = [makeSection("s1")];
    const result = saveBackup("page1", sections);
    expect(result).not.toBeNull();
    expect(result?.pageId).toBe("page1");
    expect(result?.sectionCount).toBe(1);
    expect(result?.sections).toHaveLength(1);
    expect(result?.id).toMatch(/^backup_/);
  });
});

describe("getLatestBackup", () => {
  it("returns the most recently saved backup", () => {
    saveBackup("page1", [makeSection("s1")]);
    saveBackup("page1", [makeSection("s2"), makeSection("s3")]);
    const latest = getLatestBackup("page1");
    expect(latest?.sectionCount).toBe(2);
  });

  it("returns null when no backup exists", () => {
    expect(getLatestBackup("nonexistent")).toBeNull();
  });
});

describe("rolling slots", () => {
  it("keeps only MAX_BACKUPS_PER_PAGE backups after saving more", () => {
    for (let i = 0; i < MAX_BACKUPS_PER_PAGE + 1; i++) {
      saveBackup("page1", [makeSection(`s${String(i)}`)]);
    }
    const all = getAllBackups("page1");
    expect(all.length).toBeLessThanOrEqual(MAX_BACKUPS_PER_PAGE);
  });
});

describe("clearBackups", () => {
  it("removes all backups for the page", () => {
    saveBackup("page1", [makeSection("s1")]);
    clearBackups("page1");
    expect(getLatestBackup("page1")).toBeNull();
    expect(getAllBackups("page1")).toHaveLength(0);
  });
});

describe("isBackupNewer", () => {
  it("returns true when compareTime is null", () => {
    const backup = saveBackup("page1", [makeSection("s1")])!;
    expect(isBackupNewer(backup, null)).toBe(true);
  });

  it("returns true when backup is newer than compareTime", () => {
    const old = new Date(Date.now() - 10_000).toISOString();
    const backup = saveBackup("page1", [makeSection("s1")])!;
    expect(isBackupNewer(backup, old)).toBe(true);
  });

  it("returns false when backup is older than compareTime", () => {
    const backup = saveBackup("page1", [makeSection("s1")])!;
    const future = new Date(Date.now() + 10_000).toISOString();
    expect(isBackupNewer(backup, future)).toBe(false);
  });
});
