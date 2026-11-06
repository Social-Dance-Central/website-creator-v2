/**
 * @file EditorStatusBar.tsx
 * @description Slim status bar at the bottom of the editor shell. The left
 * cluster is the passive collab sync strip (the doc persists continuously, so there
 * is no dirty/unsaved count to report): "Autosaved" / "Saving…" / "Offline —
 * reconnecting" / "Not saved — retrying", from the shared `syncStatusView`. The
 * right cluster is the genuine keyboard shortcuts (undo/redo; ⌘S does nothing, it
 * only swallows the browser's save dialog, so it is not advertised). Chrome-only
 * tokens. The strip is NOT a live region: the toolbar's sync indicator (shown at
 * every width) is the one polite `role="status"`, so a screen reader hears each
 * change once, not once per copy.
 */

import { Keyboard, AlertTriangle, Check, CloudOff, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CollabConnection, CollabStatus, SaveHealth } from "@/store/editor-store.shared";
import { syncStatusView } from "@/lib/editor/sync-status";

interface EditorStatusBarProps {
  /** Collab sync lifecycle (C4c) — drives the left status strip. */
  syncStatus: CollabStatus;
  /**
   * Server durability (C4e): `"error"` flips the strip to a "Not saved — retrying"
   * warning when the collab server's persist/projection to Supabase is failing.
   * `undefined`/`"ok"` shows the normal synced strip.
   */
  saveHealth?: SaveHealth;
  /** Live socket state (C4f) — a drop after first sync flips the strip to
   *  "Offline — reconnecting". */
  connection?: CollabConnection;
  /** Unsynced local-edit count (C4f) — >0 shows "Saving…". */
  pendingChanges?: number;
}

const SHORTCUTS = [
  { keys: "⌘Z", label: "Undo" },
  { keys: "⌘⇧Z", label: "Redo" },
];

export function EditorStatusBar({
  syncStatus,
  saveHealth,
  connection,
  pendingChanges,
}: EditorStatusBarProps) {
  const { t } = useTranslation("editor");
  const sync = syncStatusView({ status: syncStatus, saveHealth, connection, pendingChanges });

  return (
    <footer className="hidden lg:flex h-9 shrink-0 items-center justify-between border-t border-t-chrome-line bg-chrome-surface px-4 text-[11px] text-chrome-ink-3">
      <div
        data-editor-sync-strip
        className="flex h-[26px] items-center gap-2 text-[12.5px] text-chrome-ink-2"
      >
        {sync.tone === "syncing" ? (
          <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-chrome-ink-3" />
        ) : sync.tone === "offline" ? (
          <CloudOff aria-hidden className="size-3.5 shrink-0 text-chrome-danger" />
        ) : sync.tone === "error" ? (
          <AlertTriangle aria-hidden className="size-3.5 shrink-0 text-chrome-danger" />
        ) : (
          <Check aria-hidden className="size-3.5 shrink-0 text-chrome-confirm" />
        )}
        <span className={sync.tone === "error" ? "text-chrome-danger" : undefined}>
          {sync.label}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <Keyboard className="h-3.5 w-3.5" />
        {SHORTCUTS.map((s) => (
          <span key={s.label} className="flex items-center gap-1">
            <kbd className="rounded bg-chrome-surface-3 px-1 font-mono text-[10px] text-chrome-ink-2">
              {s.keys}
            </kbd>
            <span>{t(s.label)}</span>
          </span>
        ))}
      </div>
    </footer>
  );
}
