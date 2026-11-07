import { installChunkReloadListener, isChunkLoadError, reloadForFreshChunks, withChunkReload } from "@/lib/lazy-with-reload";

/** Resolves to "pending" if `p` has not settled within a tick — used to assert
 *  the reload path returns a promise that intentionally never settles. */
function isPending<T>(p: Promise<T>): Promise<"pending" | "settled"> {
  return Promise.race([
    p.then(() => "settled" as const, () => "settled" as const),
    new Promise<"pending">((resolve) => setTimeout(() => { resolve("pending"); }, 10)),
  ]);
}

describe("isChunkLoadError", () => {
  it("matches the browser chunk-load messages", () => {
    expect(isChunkLoadError(new Error("error loading dynamically imported module: https://x/HeroBlockSection-abc.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/y.js"))).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Unable to preload CSS for https://x/assets/Hero-abc.css"))).toBe(true);
  });

  it("ignores unrelated errors and non-Error values", () => {
    expect(isChunkLoadError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkLoadError("error loading dynamically imported module")).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});

describe("reloadForFreshChunks / withChunkReload", () => {
  let reload: ReturnType<typeof vi.fn>;

  /** A real reload starts a fresh page: only the sessionStorage cooldown survives it. */
  function newPage(): void {
    Reflect.deleteProperty(window, "__sdcChunkReloadAt");
  }

  beforeEach(() => {
    sessionStorage.clear();
    newPage();
    reload = vi.fn();
    vi.stubGlobal("location", { reload } as unknown as Location);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns the module and does not reload on success", async () => {
    const mod = { default: () => null };
    const wrapped = withChunkReload(() => Promise.resolve(mod));
    await expect(wrapped()).resolves.toBe(mod);
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads once on a chunk-load error and keeps the promise pending", async () => {
    const wrapped = withChunkReload(() =>
      Promise.reject(new Error("error loading dynamically imported module: /assets/HeroBlockSection-abc.js")),
    );
    const result = wrapped();
    expect(await isPending(result)).toBe("pending");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("stops reloading within the cooldown window and rethrows so a boundary can catch", async () => {
    const factory = () =>
      Promise.reject(new Error("Failed to fetch dynamically imported module: /assets/x.js"));

    // First failure triggers the one-shot reload. The reload path returns a
    // never-settling promise, so let the rejection microtask flush via isPending.
    const first = withChunkReload(factory)();
    expect(await isPending(first)).toBe("pending");
    expect(reload).toHaveBeenCalledTimes(1);

    // After the reload, a second failure while the cooldown guard is set must NOT
    // reload again; it rethrows so React's error boundary shows a recoverable UI.
    newPage();
    await expect(withChunkReload(factory)()).rejects.toThrow(/Failed to fetch dynamically imported module/);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("rethrows non-chunk errors immediately without reloading", async () => {
    const wrapped = withChunkReload(() => Promise.reject(new Error("boom")));
    await expect(wrapped()).rejects.toThrow("boom");
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloadForFreshChunks reports whether it triggered a reload", () => {
    expect(reloadForFreshChunks()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    // Same page: the reload is still under way, so report it without reloading again.
    expect(reloadForFreshChunks()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    // Next page: guard set → suppressed within cooldown.
    newPage();
    expect(reloadForFreshChunks()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("keeps a lazy import pending when the preload listener already started the reload", async () => {
    // Vite's preload helper dispatches vite:preloadError synchronously, THEN rejects the
    // import(): the listener reloads first, and the wrapper must not read the cooldown it
    // just set as "suppressed" and throw the chunk error into the error boundary.
    const error = new Error("error loading dynamically imported module: /assets/HeroBlockSection-abc.js");
    const wrapped = withChunkReload(() => {
      reloadForFreshChunks();
      return Promise.reject(error);
    });
    expect(await isPending(wrapped())).toBe("pending");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("fails closed (no reload) when sessionStorage is unavailable", () => {
    // Spy on the prototype of the storage object the code actually uses — NOT the global
    // `Storage`: on Node >= 25 that global is Node's own Web Storage class, not jsdom's, so
    // spying on it would silently not affect window.sessionStorage and the failure path would not run.
    vi.spyOn(Object.getPrototypeOf(window.sessionStorage) as Storage, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    expect(reloadForFreshChunks()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("installChunkReloadListener", () => {
  it("reloads on vite:preloadError but never cancels it, so the failed import() still rejects", () => {
    // Cancelling the event makes Vite resolve the import() with undefined, which crashed
    // React.lazy with "can't access property \"default\", e._result is undefined".
    sessionStorage.clear();
    Reflect.deleteProperty(window, "__sdcChunkReloadAt");
    const reload = vi.fn();
    vi.stubGlobal("location", { reload } as unknown as Location);
    try {
      installChunkReloadListener();
      const event = new Event("vite:preloadError", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
