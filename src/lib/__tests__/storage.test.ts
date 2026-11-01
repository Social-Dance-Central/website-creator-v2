import { z } from "zod";
import { browserStorage, getStorageItem, readStorageString, removeStorageItem, removeStorageItemsWithPrefix, setStorageItem, writeStorageString, type StorageLike } from "@/lib/storage";

const schema = z.object({ name: z.string(), count: z.number() });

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

describe("getStorageItem", () => {
  let mock: Storage;

  beforeEach(() => {
    mock = makeLocalStorageMock();
    vi.spyOn(window, "localStorage", "get").mockReturnValue(mock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns null when key does not exist", () => {
    expect(getStorageItem("missing", schema)).toBeNull();
  });

  it("returns parsed value for valid JSON matching schema", () => {
    mock.setItem("test", JSON.stringify({ name: "foo", count: 1 }));
    expect(getStorageItem("test", schema)).toEqual({ name: "foo", count: 1 });
  });

  it("returns null for invalid JSON", () => {
    mock.setItem("bad", "not-json{{{");
    expect(getStorageItem("bad", schema)).toBeNull();
  });

  it("returns null when value does not match schema", () => {
    mock.setItem("wrong", JSON.stringify({ name: 123, count: "oops" }));
    expect(getStorageItem("wrong", schema)).toBeNull();
  });
});

describe("setStorageItem", () => {
  let mock: Storage;

  beforeEach(() => {
    mock = makeLocalStorageMock();
    vi.spyOn(window, "localStorage", "get").mockReturnValue(mock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stores a value and returns true", () => {
    const ok = setStorageItem("key", { a: 1 });
    expect(ok).toBe(true);
    expect(mock.getItem("key")).toBe('{"a":1}');
  });
});

describe("removeStorageItem", () => {
  let mock: Storage;

  beforeEach(() => {
    mock = makeLocalStorageMock();
    vi.spyOn(window, "localStorage", "get").mockReturnValue(mock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("removes an existing item", () => {
    mock.setItem("toRemove", "value");
    removeStorageItem("toRemove");
    expect(mock.getItem("toRemove")).toBeNull();
  });

  it("does not throw when key is absent", () => {
    expect(() => { removeStorageItem("nonexistent"); }).not.toThrow();
  });
});

describe("raw-string helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("round-trips a raw string and removes it", () => {
    const mock = makeLocalStorageMock();
    vi.spyOn(window, "localStorage", "get").mockReturnValue(mock);
    expect(readStorageString("k")).toBeNull();
    expect(writeStorageString("k", "plain, not JSON")).toBe(true);
    expect(mock.getItem("k")).toBe("plain, not JSON");
    expect(readStorageString("k")).toBe("plain, not JSON");
    removeStorageItem("k");
    expect(readStorageString("k")).toBeNull();
  });

  it("swallows storage errors like the hand-rolled guards did", () => {
    const boom = () => { throw new Error("SecurityError"); };
    const broken: StorageLike = { getItem: boom, setItem: boom, removeItem: boom };
    expect(readStorageString("k", broken)).toBeNull();
    expect(writeStorageString("k", "v", broken)).toBe(false);
    expect(() => { removeStorageItem("k", broken); }).not.toThrow();
  });

  it("treats a throwing localStorage as unavailable", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
    expect(browserStorage()).toBeNull();
    expect(readStorageString("k")).toBeNull();
    expect(writeStorageString("k", "v")).toBe(false);
    expect(() => { removeStorageItem("k"); }).not.toThrow();
  });

  it("an explicit null storage is unavailable storage", () => {
    expect(readStorageString("k", null)).toBeNull();
    expect(writeStorageString("k", "v", null)).toBe(false);
  });
});

describe("removeStorageItemsWithPrefix", () => {
  it("removes every key with the prefix (collected first, so none is skipped) and returns them", () => {
    const storage = makeLocalStorageMock();
    for (const key of ["p:a", "other", "p:b", "p:c", "xp:d"]) storage.setItem(key, "1");
    expect(removeStorageItemsWithPrefix("p:", storage)).toEqual(["p:a", "p:b", "p:c"]);
    expect([0, 1].map((i) => storage.key(i))).toEqual(["other", "xp:d"]);
    expect(storage.length).toBe(2);
  });

  it("never throws: unavailable storage, an empty prefix or a storage that throws remove nothing", () => {
    expect(removeStorageItemsWithPrefix("p:", null)).toEqual([]);
    const storage = makeLocalStorageMock();
    storage.setItem("p:a", "1");
    expect(removeStorageItemsWithPrefix("", storage)).toEqual([]);
    const broken = { get length(): number { throw new Error("SecurityError"); }, key: () => null, removeItem: () => undefined };
    expect(removeStorageItemsWithPrefix("p:", broken)).toEqual([]);
  });
});
