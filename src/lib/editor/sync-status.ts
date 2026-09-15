/**
 * @file sync-status.ts
 * @description Maps the collab (`.collab`) sync lifecycle status to the passive
 * sync-status indicator shown in COLLAB MODE (C4c), where the doc syncs
 * continuously to the server and the old explicit Save button is retired. Shared
 * by `EditorToolbar` (the indicator that replaces Save) and `EditorStatusBar`
 * (the sync-based status strip) so both read one source of truth.
 */

import type { CollabStatus } from "@/store/editor-store.shared";

/** The three visible sync states the indicator collapses `CollabStatus` into. */
export type SyncTone = "synced" | "syncing" | "offline";

export interface SyncStatusView {
  /** User-facing label. */
  label: string;
  /** Visual tone for the icon/dot. */
  tone: SyncTone;
}

/**
 * Collapse the four-state `CollabStatus` into the passive indicator's view:
 * - `synced`               → "Synced"
 * - `idle` | `connecting`  → "Saving…" (a provider is opening / awaiting sync)
 * - `error`                → "Offline — reconnecting"
 */
export function syncStatusView(status: CollabStatus): SyncStatusView {
  switch (status) {
    case "synced":
      return { label: "Synced", tone: "synced" };
    case "error":
      return { label: "Offline — reconnecting", tone: "offline" };
    default:
      return { label: "Saving…", tone: "syncing" };
  }
}
