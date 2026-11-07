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
 * in BOTH the editor and the published-site bundle. In the editor the page lives in the
 * collab Y.Doc (synced to the server, with an IndexedDB offline draft), so a one-shot
 * reload does not lose work.
 */

import { lazy } from "react";
import { browserSessionStorage, readStorageResult, writeStorageString } from "@/lib/storage";

/**
 * Matches the browser messages emitted when a dynamically imported module fails to
 * load (stale/404 chunk, or a network failure fetching it). Firefox: "error loading
 * dynamically imported module"; Chromium: "Failed to fetch dynamically imported
 * module"; Safari: "Importing a module script failed". Vite's preload helper rejects
 * with "Unable to preload CSS" when a chunk's stylesheet is gone, which a stale deploy
 * causes as often as a missing script.
 */
const CHUNK_LOAD_ERROR = /error loading dynamically imported module|Failed to fetch dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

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

/**
 * When THIS page last asked for a chunk reload. One failed deploy breaks several imports
 * at once (the `vite:preloadError` listener and each lazy wrapper see the same failure),
 * and only the first call reloads; the rest must know a reload is already coming instead
 * of reading the sessionStorage cooldown as "suppressed" and surfacing the error. Kept on
 * `window` so the exported site's own copy of the guard (STALE_CHUNK_RECOVERY in
 * server/worker/templates/scaffold.ts) shares it. It expires with the cooldown because a
 * `beforeunload` prompt can cancel the reload.
 */
const RELOAD_PENDING_KEY = "__sdcChunkReloadAt";

type ReloadPendingWindow = Window & { [RELOAD_PENDING_KEY]?: number };

function reloadPending(): boolean {
  const at = (window as ReloadPendingWindow)[RELOAD_PENDING_KEY];
  return typeof at === "number" && Date.now() - at < RELOAD_COOLDOWN_MS;
}

/** Reload once to pick up the fresh chunk hashes, guarded against looping. Returns
 *  true if a reload is under way (triggered now or moments ago by this page), false
 *  if suppressed by the cooldown. */
export function reloadForFreshChunks(): boolean {
  if (typeof window === "undefined") return false;
  if (reloadPending()) return true;
  if (reloadedWithinCooldown()) return false;
  // Best-effort guard: a failed write is ignored (an unreadable guard already fails closed above).
  writeStorageString(RELOAD_GUARD_KEY, String(Date.now()), browserSessionStorage());
  (window as ReloadPendingWindow)[RELOAD_PENDING_KEY] = Date.now();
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
 * or the preload helper fails to fetch a chunk — covering dynamic imports that are not
 * wrapped by `lazyWithReload`. Reload once (same cooldown). Call once at app startup.
 *
 * Never `preventDefault()` the event: Vite then swallows the failure and the `import()`
 * RESOLVES with `undefined`, so `React.lazy` crashes on `undefined.default` and callers
 * destructuring the module crash too, instead of `withChunkReload` seeing the real error.
 */
export function installChunkReloadListener(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", () => {
    reloadForFreshChunks();
  });
}
