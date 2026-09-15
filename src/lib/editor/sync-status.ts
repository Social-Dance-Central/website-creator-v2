/**
 * @file sync-status.ts
 * @description Maps the collab (`.collab`) sync lifecycle status to the passive
 * sync-status indicator shown in COLLAB MODE (C4c), where the doc syncs
 * continuously to the server and the old explicit Save button is retired. Shared
 * by `EditorToolbar` (the indicator that replaces Save) and `EditorStatusBar`
 * (the sync-based status strip) so both read one source of truth.
 */

import type { CollabStatus, SaveHealth } from "@/store/editor-store.shared";

/** The visible sync states the indicator collapses the collab state into. */
export type SyncTone = "synced" | "syncing" | "offline" | "error";

export interface SyncStatusView {
  /** User-facing label. */
  label: string;
  /** Visual tone for the icon/dot. */
  tone: SyncTone;
}

/**
 * Collapse the collab lifecycle into the passive indicator's view:
 * - `synced` + healthy     → "Synced"
 * - `synced` + `saveHealth:"error"` → "Not saved — retrying" (the Y.Doc is
 *   synced client↔server, but the server's persist/projection to Supabase is
 *   FAILING, so the database rows publish reads are stale — surface it instead
 *   of a false "Synced").
 * - `idle` | `connecting`  → "Saving…" (a provider is opening / awaiting sync)
 * - `error`                → "Offline — reconnecting"
 *
 * Connection state dominates: while offline/connecting there is nothing to save,
 * so a stale `saveHealth` is not shown — it only surfaces once `synced`.
 */
export function syncStatusView(
  status: CollabStatus,
  saveHealth: SaveHealth = "ok",
): SyncStatusView {
  switch (status) {
    case "synced":
      return saveHealth === "error"
        ? { label: "Not saved — retrying", tone: "error" }
        : { label: "Synced", tone: "synced" };
    case "error":
      return { label: "Offline — reconnecting", tone: "offline" };
    default:
      return { label: "Saving…", tone: "syncing" };
  }
}
