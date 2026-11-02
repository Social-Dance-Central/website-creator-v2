import { appendFileSync } from "node:fs";
import "@testing-library/jest-dom/vitest";
// Initialise the editor i18next instance so react-i18next's `useTranslation`
// resolves to it in component tests that render editor chrome without mounting
// EditorI18nProvider. English is bundled, so strings render as their source text.
import "@/i18n/i18n";

// Web Storage polyfill for DOM tests. jsdom normally supplies window.localStorage,
// but on Node 22+ a broken experimental `localStorage` global (unusable without
// `--localstorage-file`) shadows it, leaving `localStorage`/`window.localStorage`
// undefined — every test touching storage then throws "Cannot read properties of
// undefined". The project requires Node >= 24 (package.json engines, .node-version,
// CI), so this path is live on every supported Node, locally and in CI (the Node
// warning "localStorage is not available because --localstorage-file was not
// provided" in test output is the same cause). Guarded on a DOM environment (window
// present) so // @vitest-environment node tests skip it.
if (typeof globalThis.window !== "undefined" && typeof globalThis.localStorage === "undefined") {
  class MemoryStorage implements Storage {
    private store = new Map<string, string>();
    get length(): number {
      return this.store.size;
    }
    clear(): void {
      this.store.clear();
    }
    getItem(key: string): string | null {
      return this.store.has(key) ? (this.store.get(key) as string) : null;
    }
    key(index: number): string | null {
      return Array.from(this.store.keys())[index] ?? null;
    }
    removeItem(key: string): void {
      this.store.delete(key);
    }
    setItem(key: string, value: string): void {
      this.store.set(key, value);
    }
  }
  for (const name of ["localStorage", "sessionStorage"] as const) {
    const storage = new MemoryStorage();
    Object.defineProperty(globalThis, name, { value: storage, configurable: true, writable: true });
    Object.defineProperty(globalThis.window, name, { value: storage, configurable: true, writable: true });
  }
}

// base-ui Switch (and other pointer-aware components) call `new PointerEvent()`
// internally when handling clicks. jsdom doesn't provide PointerEvent, so we
// shim it so Switch tests don't throw "PointerEvent is not defined".
// Guard on MouseEvent too: node-environment tests (// @vitest-environment node)
// run this setup file but have no DOM globals — skip the shim there.
if (typeof globalThis.MouseEvent !== "undefined" && typeof globalThis.PointerEvent === "undefined") {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).PointerEvent = class PointerEvent extends MouseEvent {
    public pointerId: number;
    public pointerType: string;
    constructor(type: string, init?: PointerEventInit) {
      super(type, init);
      this.pointerId = init?.pointerId ?? 0;
      this.pointerType = init?.pointerType ?? "mouse";
    }
  };
}

// Web Storage is shared by every test in a file (jsdom keeps one window per file), so
// state a test persists — the editor's open PanelGroup (`editor:panel:<scope>:open`),
// dismissed banners, … — leaks into the next test and makes it order-dependent: the
// next "click the group header to open it" then CLOSES it. Start each test clean. Tests
// that need seeded storage set it inside the test (or their own beforeEach, which runs
// after this one).
if (typeof globalThis.localStorage !== "undefined") {
  beforeEach(() => {
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
  });
}

// vitest.config.ts keeps `retry: 2` to absorb CPU-starvation blips, which also hides
// real flakes. Make every test that only passed on a retry visible: a `[flaky]` line
// on the test output and, in GitHub Actions, a bullet in the job summary. It never
// fails the run — it is a prompt to fix the test, not a gate.
beforeEach((context) => {
  context.onTestFinished(({ task }) => {
    const retries = task.result?.retryCount ?? 0;
    if (task.result?.state !== "pass" || retries === 0) return;
    const name = `${task.file.name} > ${task.name}`;
    process.stderr.write(`[flaky] ${name} passed after ${String(retries)} ${retries === 1 ? "retry" : "retries"}\n`);
    const summary = process.env.GITHUB_STEP_SUMMARY;
    if (summary) {
      try {
        appendFileSync(summary, `- [flaky] \`${name}\` passed after ${String(retries)} ${retries === 1 ? "retry" : "retries"}\n`);
      } catch {
        /* the summary is best effort; never fail a test over it */
      }
    }
  });
});

// jsdom does not implement scrolling or navigation and reports each call as a console.error
// "Not implemented" stack. These are not failures (the code under test is fine) but they
// bury real output and the `[flaky]` lines above. Stub scrolling; tests that assert on it
// replace this with their own spy. Navigation cannot be stubbed (window.location is
// unforgeable), so drop only jsdom's own "Not implemented: navigation" report.
if (typeof globalThis.window !== "undefined") {
  Object.defineProperty(globalThis.window, "scrollTo", { value: () => undefined, configurable: true, writable: true });
  const consoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === "string" && first.startsWith("Error: Not implemented: navigation")) return;
    consoleError(...args);
  };
}
