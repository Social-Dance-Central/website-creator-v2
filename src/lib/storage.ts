import type { z } from "zod";

/**
 * The slice of `Storage` the app uses. Every helper below swallows storage errors (Safari
 * private mode, quota, a blocked/absent `localStorage`): reads answer "nothing stored",
 * writes report `false`, removes do nothing. Export-safe (no editor imports).
 */
export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** `localStorage`, or null when it does not exist or merely touching it throws. */
export function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** `sessionStorage` (per tab), or null when it does not exist or merely touching it throws. */
export function browserSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/**
 * A read that tells "nothing stored" (`ok: true`, `value: null`) apart from "storage unusable"
 * (`ok: false`: absent, blocked or the read threw) for callers that must pick a side on failure
 * (a tutorial that must not nag: treat as seen; a reload guard that must not loop: fail closed).
 */
export function readStorageResult(
  key: string,
  storage: StorageLike | null = browserStorage(),
): { ok: true; value: string | null } | { ok: false } {
  try {
    return storage ? { ok: true, value: storage.getItem(key) } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** The raw string stored under `key`; null when missing, unavailable or the read throws. */
export function readStorageString(key: string, storage: StorageLike | null = browserStorage()): string | null {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

/** Store a raw string; false when storage is unavailable or the write throws. */
export function writeStorageString(key: string, value: string, storage: StorageLike | null = browserStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Remove `key` (raw or JSON alike); a failure (Safari private mode) is ignored. */
export function removeStorageItem(key: string, storage: StorageLike | null = browserStorage()): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Safari private mode
  }
}

/** A storage whose keys can be listed (`localStorage`). */
export type EnumerableStorage = Pick<Storage, "key" | "length" | "removeItem">;

/**
 * Remove every key that starts with `prefix` and return the removed keys. Keys are collected first
 * (removing while indexing would skip entries). Any storage error (blocked or absent `localStorage`)
 * ends the sweep quietly with what was removed so far.
 */
export function removeStorageItemsWithPrefix(prefix: string, storage?: EnumerableStorage | null): string[] {
  const removed: string[] = [];
  try {
    const target = storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : storage;
    if (!target || !prefix) return removed;
    const keys: string[] = [];
    for (let i = 0; i < target.length; i += 1) {
      const key = target.key(i);
      if (key !== null && key.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) {
      target.removeItem(key);
      removed.push(key);
    }
  } catch {
    // Safari private mode / blocked storage: nothing (more) to remove
  }
  return removed;
}

export function getStorageItem<T>(key: string, schema: z.ZodType<T>): T | null {
  try {
    const raw = readStorageString(key);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    const result = schema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function setStorageItem(key: string, value: unknown): boolean {
  try {
    return writeStorageString(key, JSON.stringify(value));
  } catch {
    return false;
  }
}
