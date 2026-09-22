/**
 * @file EditorStatusBar.tsx
 * @description Slim status bar at the bottom of the editor shell. The left
 * cluster is the save/rollback status strip (§2.2, turn 17b): it ALWAYS states a
 * number — "3 unsaved changes" / "Saving 3 changes…" / "Couldn't save 3 changes"
 * / "All changes saved · History · N" — so a user always knows how much is in
 * flight before acting. The right cluster is the genuine keyboard shortcuts.
 * Chrome-only tokens; the strip is a single `aria-live` region (polite, escalating
 * to assertive on failure). It reads as plain inline text in the footer — no
 * surrounding box — except the failed state, which keeps a `--chrome-danger`
 * frame alongside its ⚠ glyph as a semantic alert. No fabricated build/connection chrome.
 */

import { Keyboard, AlertTriangle, Check, CloudOff, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CollabConnection, CollabStatus, SaveHealth } from "@/store/editor-store.shared";
import { syncStatusView } from "@/lib/editor/sync-status";

interface EditorStatusBarProps {
  saveStatus: "clean" | "dirty" | "saving" | "error";
  /** Unsaved changes since the last save (from history.unsavedCount). */
  unsavedCount: number;
  /** Total history depth (from history.historyCount) — the "History · N" count. */
  historyCount: number;
  /**
   * COLLAB MODE (C4c): when provided, the left status strip is SYNC-based (from
   * the collab `.collab` slice) instead of dirty/unsaved-based. `undefined` (the
   * default/flag-off path) keeps the four-state save strip byte-identical.
   */
  syncStatus?: CollabStatus;
  /**
   * COLLAB MODE server durability (C4e): `"error"` flips the sync strip to a
   * "Not saved — retrying" warning when the collab server's persist/projection
   * to Supabase is failing. `undefined`/`"ok"` shows the normal synced strip.
   */
  saveHealth?: SaveHealth;
  /** COLLAB MODE live socket state (C4f) — a drop after first sync flips the
   *  strip to "Offline — reconnecting". */
  connection?: CollabConnection;
  /** COLLAB MODE unsynced local-edit count (C4f) — >0 shows "Saving…". */
  pendingChanges?: number;
  onUndo: () => void;
  onSaveNow: () => void;
}

function plural(n: number, one: string, many: string): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

const SHORTCUTS = [
  { keys: "⌘S", label: "Save" },
  { keys: "⌘Z", label: "Undo" },
  { keys: "⌘⇧Z", label: "Redo" },
];

// A right-aligned accent text button (11.5px/600) per §2.2. Children are
// pre-translated by the caller — this component renders whatever text it's given.
function StripAction({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-chrome-sm text-[11.5px] font-semibold text-chrome-accent outline-none hover:text-chrome-accent-hover focus-visible:ring-3 focus-visible:ring-chrome-ring"
    >
      {children}
    </button>
  );
}

export function EditorStatusBar({
  saveStatus,
  unsavedCount,
  historyCount,
  syncStatus,
  saveHealth,
  connection,
  pendingChanges,
  onUndo,
  onSaveNow,
}: EditorStatusBarProps) {
  const { t } = useTranslation("editor");
  const sync =
    syncStatus !== undefined
      ? syncStatusView({ status: syncStatus, saveHealth, connection, pendingChanges })
      : null;
  const failed = saveStatus === "error";
  // The count each state reports. Saving/dirty/error state a number; the clean
  // state's number is the total history depth ("History · N").
  const n = unsavedCount;

  // COLLAB MODE (C4c): a passive, sync-based strip — the doc persists
  // continuously, so there is no dirty/unsaved count to report.
  if (sync) {
    return (
      <footer className="hidden lg:flex h-9 shrink-0 items-center justify-between border-t border-t-chrome-line bg-chrome-surface px-4 text-[11px] text-chrome-ink-3">
        <div
          role="status"
          aria-live="polite"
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

  return (
    <footer className="hidden lg:flex h-9 shrink-0 items-center justify-between border-t border-t-chrome-line bg-chrome-surface px-4 text-[11px] text-chrome-ink-3">
      {/* Status strip — the single source of truth for save/rollback state,
          announced to assistive tech (assertive only when a save failed). */}
      <div
        role="status"
        aria-live={failed ? "assertive" : "polite"}
        className={`flex h-[26px] items-center gap-2 text-[12.5px] ${
          failed
            ? "rounded-[7px] border border-chrome-danger px-[10px] text-chrome-danger"
            : "text-chrome-ink-2"
        }`}
      >
        {failed ? (
          <AlertTriangle aria-hidden className="size-3.5 shrink-0 text-chrome-danger" />
        ) : (
          <span
            aria-hidden
            className={`size-[7px] shrink-0 rounded-full ${
              saveStatus === "clean"
                ? "bg-chrome-confirm"
                : saveStatus === "dirty"
                  ? "bg-chrome-warn"
                  : "bg-chrome-ink-3"
            }`}
          />
        )}

        {saveStatus === "saving" ? (
          // TODO(i18n): plural — the plural() helper's "change"/"changes" word isn't localized
          <span>{t("Saving {{changes}}…", { changes: plural(n, "change", "changes") })}</span>
        ) : failed ? (
          <>
            {/* TODO(i18n): plural — the plural() helper's "change"/"changes" word isn't localized */}
            <span>{t("Couldn't save {{changes}} — check your connection", { changes: plural(n, "change", "changes") })}</span>
            <StripAction onClick={onSaveNow}>{t("Retry")}</StripAction>
          </>
        ) : saveStatus === "dirty" ? (
          <>
            {/* TODO(i18n): plural — plural() output ("N unsaved change(s)") not yet localized */}
            <span>{plural(n, "unsaved change", "unsaved changes")}</span>
            <span aria-hidden className="text-chrome-line-strong">·</span>
            <StripAction onClick={onUndo}>{t("Undo")}</StripAction>
            <StripAction onClick={onSaveNow}>{t("Save now")}</StripAction>
          </>
        ) : (
          <>
            <span>{t("All changes saved")}</span>
            {historyCount > 0 && (
              <>
                <span aria-hidden className="text-chrome-line-strong">·</span>
                <span className="text-chrome-ink-3">{t("History · {{count}}", { count: historyCount })}</span>
              </>
            )}
          </>
        )}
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
