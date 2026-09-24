/**
 * @file sync-status.ts
 * @description Maps the collab (`.collab`) sync lifecycle status to the passive
 * sync-status indicator shown in COLLAB MODE (C4c), where the doc syncs
 * continuously to the server and the old explicit Save button is retired. Shared
 * by `EditorToolbar` (the indicator that replaces Save) and `EditorStatusBar`
 * (the sync-based status strip) so both read one source of truth.
 */

import type {
  CollabConnection,
  CollabStatus,
  SaveHealth,
} from "@/store/editor-store.shared";
import { i18nextEditor } from "@/i18n/i18n";

/** The visible sync states the indicator collapses the collab state into. */
export type SyncTone = "synced" | "syncing" | "offline" | "error";

export interface SyncStatusView {
  /** User-facing label. */
  label: string;
  /** Visual tone for the icon/dot. */
  tone: SyncTone;
}

/** The collab signals the indicator derives its view from. */
export interface SyncStatusInput {
  /** Collab lifecycle (see {@link CollabStatus}). */
  status: CollabStatus;
  /** Server-side persist/projection health. Default `"ok"`. */
  saveHealth?: SaveHealth;
  /** Live socket state. Default `"connected"` (the common resting case). */
  connection?: CollabConnection;
  /** Count of local edits not yet acknowledged by the server. Default `0`. */
  pendingChanges?: number;
}

/**
 * Collapse the collab signals into the passive indicator's view. Once the doc
 * has synced (`status === "synced"`, editor mounted) the PRIORITY is:
 * 1. `saveHealth:"error"` → "Not saved — retrying" — the Y.Doc is synced
 *    client↔server but the server's persist/projection to Supabase is FAILING,
 *    so the DB rows publish reads are stale (surfaced instead of a false save).
 * 2. socket not `"connected"` → "Offline — reconnecting" — a drop AFTER the
 *    first sync; edits stay in the local Y.Doc and re-sync on reconnect.
 * 3. `pendingChanges > 0` → "Saving…" — local edits are flushing to the server.
 * 4. otherwise → "Autosaved" — everything is synced + persisted.
 *
 * Before the first sync (`idle`/`connecting`) the app shows a full-screen
 * "Loading editor…", so those map to "Saving…" only as a fallback; `error`
 * (auth/authorization rejected) maps to "Offline — reconnecting".
 */
export function syncStatusView(input: SyncStatusInput): SyncStatusView {
  const { status, saveHealth = "ok", connection = "connected", pendingChanges = 0 } = input;

  if (status === "synced") {
    if (saveHealth === "error") return { label: i18nextEditor.t("Not saved — retrying"), tone: "error" };
    if (connection !== "connected") return { label: i18nextEditor.t("Offline — reconnecting"), tone: "offline" };
    if (pendingChanges > 0) return { label: i18nextEditor.t("Saving…"), tone: "syncing" };
    return { label: i18nextEditor.t("Autosaved"), tone: "synced" };
  }
  if (status === "error") return { label: i18nextEditor.t("Offline — reconnecting"), tone: "offline" };
  return { label: i18nextEditor.t("Saving…"), tone: "syncing" };
}
