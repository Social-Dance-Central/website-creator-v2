/**
 * @file safe-storage.ts
 * @description Graceful localStorage factory for persisted zustand stores.
 * Falls back to an in-memory Storage when localStorage is unavailable (test
 * envs, privacy modes, opaque origins). Shared by the editor-chrome stores
 * (chrome-theme, editor-locale) so persistence behaves identically. The
 * availability probe goes through the shared guarded helper (`@/lib/storage`).
 */
import { browserStorage, removeStorageItem, writeStorageString } from "@/lib/storage";

const PROBE_KEY = "__sdc_test__";

/** Returns real localStorage, or an in-memory shim when it's unavailable. */
export function makeSafeStorage(): Storage {
  const real = browserStorage();
  if (real && writeStorageString(PROBE_KEY, PROBE_KEY, real)) {
    removeStorageItem(PROBE_KEY, real);
    return real;
  }
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
    clear: () => { map.clear(); },
    key: (index) => [...map.keys()][index] ?? null,
    get length() { return map.size; },
  };
}
