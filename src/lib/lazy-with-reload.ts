/**
 * @file lazy-with-reload.ts
 * @description Recovery for stale dynamic-import chunks. After a deploy, Vite emits
 * new content-hashed chunk files and removes the previous build's, so a browser tab
 * opened before the deploy requests an old hash that now 404s. The dynamic `import()`
 * then rejects — and React caches that rejection on the `lazy()` component for the
 * life of the page, so retrying re-throws the same error forever. Left unhandled it
 * has escalated (under Suspense error recovery + store re-render churn) to React's
 * fatal `Should not already be working.` re-entrancy invariant, white-screening the
 * editor (Sentry WEBSITECREATOR-WWW-2).
 *
 * The fix: on the FIRST chunk-load failure, reload the page once. The reload fetches
 * the fresh `index` document with the new chunk hashes, so the import succeeds. A
 * short sessionStorage cooldown prevents a reload loop if a chunk is genuinely missing
 * (not merely stale) — after the cooldown the error is rethrown so the caller's error
 * boundary can present a recoverable UI instead of looping.
 *
 * This module is intentionally dependency-free (no store/backup imports) so it is safe
 * in BOTH the editor and the published-site bundle. In the editor, `useAutoBackup`
 * already snapshots the page to localStorage every couple of seconds and the backup
 * recovery dialog offers it back on load, so a one-shot reload does not lose work.
 */

import { lazy } from "react";
import { browserSessionStorage, readStorageResult, writeStorageString } from "@/lib/storage";

/**
 * Matches the browser messages emitted when a dynamically imported module fails to
 * load (stale/404 chunk, or a network failure fetching it). Firefox: "error loading
 * dynamically imported module"; Chromium: "Failed to fetch dynamically imported
 * module"; Safari: "Importing a module script failed".
 */
const CHUNK_LOAD_ERROR = /error loading dynamically imported module|Failed to fetch dynamically imported module|Importing a module script failed/i;

export function isChunkLoadError(error: unknown): boolean {
  return error instanceof Error && CHUNK_LOAD_ERROR.test(error.message);
}

const RELOAD_GUARD_KEY = "sdc_chunk_reload_at";
/** At most one automatic reload per window — bounds any reload loop from a truly missing chunk. */
const RELOAD_COOLDOWN_MS = 10_000;

function reloadedWithinCooldown(): boolean {
  const stored = readStorageResult(RELOAD_GUARD_KEY, browserSessionStorage());
  // Private-mode / disabled storage: fail closed (treat as "already reloaded")
  // so we never risk a reload loop when we cannot record the guard.
  if (!stored.ok) return true;
  if (!stored.value) return false;
  const at = Number(stored.value);
  return Number.isFinite(at) && Date.now() - at < RELOAD_COOLDOWN_MS;
}

/** Reload once to pick up the fresh chunk hashes, guarded against looping. Returns
 *  true if a reload was triggered, false if suppressed by the cooldown. */
export function reloadForFreshChunks(): boolean {
  if (typeof window === "undefined" || reloadedWithinCooldown()) return false;
  // Best-effort guard: a failed write is ignored (an unreadable guard already fails closed above).
  writeStorageString(RELOAD_GUARD_KEY, String(Date.now()), browserSessionStorage());
  window.location.reload();
  return true;
}

/**
 * Wrap a dynamic-import factory so a chunk-load failure triggers a one-shot reload.
 * On a chunk error within the cooldown window the rejection is rethrown so the
 * caller's Suspense error boundary handles it; otherwise it reloads and keeps the
 * returned promise pending so Suspense stays in its fallback until navigation.
 */
export function withChunkReload<T>(factory: () => Promise<T>): () => Promise<T> {
  return async () => {
    try {
      return await factory();
    } catch (error) {
      if (isChunkLoadError(error) && reloadForFreshChunks()) {
        // Hang until the reload navigates away — never resolve/reject, so Suspense
        // shows its fallback rather than the (still-broken) module or an error flash.
        return new Promise<T>(() => {});
      }
      throw error;
    }
  };
}

/**
 * `React.lazy` with stale-chunk reload recovery. Drop-in for `lazy(factory)` — it
 * borrows `lazy`'s exact generic signature so the resolved component type (and its
 * props) is preserved at every call site.
 */
export const lazyWithReload: typeof lazy = (factory) => lazy(withChunkReload(factory));

/**
 * Belt-and-suspenders: Vite fires `vite:preloadError` when a `<link rel=modulepreload>`
 * or the preload helper fails to fetch a chunk — covering lazy routes/chunks that are
 * not section components. Reload once (same cooldown) instead of surfacing an
 * unhandled rejection. Call once at app startup.
 */
export function installChunkReloadListener(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", (event) => {
    // Prevent Vite from throwing the error (which would surface as unhandled).
    event.preventDefault();
    reloadForFreshChunks();
  });
}
