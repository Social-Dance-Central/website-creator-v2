import { z } from "zod";
import { getStorageItem, setStorageItem, removeStorageItem } from "@/lib/storage";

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
