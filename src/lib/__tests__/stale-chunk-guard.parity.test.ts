// @vitest-environment node
/**
 * Two stale-chunk reload guards ship in a published site: the editor's `reloadForFreshChunks`
 * (src/lib/lazy-with-reload.ts, used by lazy sections) and the exported `vite:preloadError`
 * handler (`STALE_CHUNK_RECOVERY` in server/worker/templates/scaffold.ts, inlined in main.tsx /
 * App.tsx). They must agree: the same sessionStorage key and 10 s cooldown, and
 * FAIL CLOSED (no reload) when storage cannot be read, because the page script runs again after
 * every reload and an unguarded reload loops for as long as the chunk stays unfetchable.
 */
import { transformSync } from "esbuild";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STALE_CHUNK_RECOVERY } from "../../../server/worker/templates/scaffold.ts";
import { reloadForFreshChunks } from "../lazy-with-reload.ts";

type Guard = () => boolean;

/** The exported snippet, compiled from its TypeScript text and run against the stubbed globals. */
function exportedGuard(): Guard {
  const js = transformSync(STALE_CHUNK_RECOVERY, { loader: "ts" }).code;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates the generated template under test
  return new Function(`${js}\nreturn recoverFromStaleChunk;`)() as Guard;
}

const GUARDS: Array<[string, () => Guard]> = [
  ["editor reloadForFreshChunks", () => reloadForFreshChunks],
  ["exported STALE_CHUNK_RECOVERY", exportedGuard],
];

let reload: ReturnType<typeof vi.fn>;

/** A real reload starts a fresh `window`: the in-page "reload pending" marker is gone,
 *  only the sessionStorage cooldown survives. */
function newPage(): void {
  vi.stubGlobal("window", { location: { reload } });
}

function memoryStorage(overrides: Partial<Storage> = {}): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => { data.clear(); },
    key: () => null,
    get length() { return data.size; },
    ...overrides,
  } as Storage;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-06T10:00:00Z"));
  reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe.each(GUARDS)("%s", (_name, makeGuard) => {
  it("does not reload when sessionStorage cannot be read (fail closed, no loop)", () => {
    vi.stubGlobal("sessionStorage", memoryStorage({ getItem: () => { throw new Error("SecurityError"); } }));
    const guard = makeGuard();
    expect(guard()).toBe(false);
    expect(guard()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload when touching sessionStorage itself throws", () => {
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      get() { throw new Error("SecurityError"); },
    });
    try {
      expect(makeGuard()()).toBe(false);
      expect(reload).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(globalThis, "sessionStorage");
    }
  });

  it("reloads once, then not again within 10 s, then again after", () => {
    vi.stubGlobal("sessionStorage", memoryStorage());
    const guard = makeGuard();
    expect(guard()).toBe(true);
    newPage();
    vi.advanceTimersByTime(9_999);
    expect(guard()).toBe(false);
    vi.advanceTimersByTime(2);
    expect(guard()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("reports a reload already under way on the same page without reloading again", () => {
    vi.stubGlobal("sessionStorage", memoryStorage());
    const guard = makeGuard();
    expect(guard()).toBe(true);
    expect(guard()).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    // A beforeunload prompt can cancel the reload: the marker expires with the cooldown.
    vi.advanceTimersByTime(10_001);
    expect(guard()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("still reloads when only the write fails (the read proved storage works)", () => {
    vi.stubGlobal("sessionStorage", memoryStorage({ setItem: () => { throw new Error("QuotaExceededError"); } }));
    expect(makeGuard()()).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe("one guard for both", () => {
  it("shares the key: a reload by one suppresses the other inside the cooldown", () => {
    vi.stubGlobal("sessionStorage", memoryStorage());
    expect(exportedGuard()()).toBe(true);
    newPage();
    expect(reloadForFreshChunks()).toBe(false);
    vi.advanceTimersByTime(10_001);
    expect(reloadForFreshChunks()).toBe(true);
    newPage();
    expect(exportedGuard()()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("shares the pending marker: on the same page the other one knows a reload is coming", () => {
    vi.stubGlobal("sessionStorage", memoryStorage());
    expect(exportedGuard()()).toBe(true);
    expect(reloadForFreshChunks()).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});
