import "@testing-library/jest-dom/vitest";
// Initialise the editor i18next instance so react-i18next's `useTranslation`
// resolves to it in component tests that render editor chrome without mounting
// EditorI18nProvider. English is bundled, so strings render as their source text.
import "@/i18n/i18n";

// Web Storage polyfill for DOM tests. jsdom normally supplies window.localStorage,
// but on Node 22+ a broken experimental `localStorage` global (unusable without
// `--localstorage-file`) shadows it, leaving `localStorage`/`window.localStorage`
// undefined — every test touching storage then throws "Cannot read properties of
// undefined". The project targets Node 20 (where jsdom's storage works), so this
// only activates on newer local Node versions and is a no-op in CI. Guarded on a
// DOM environment (window present) so // @vitest-environment node tests skip it.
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
