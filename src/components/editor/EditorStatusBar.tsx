/**
 * @file EditorStatusBar.tsx
 * @description Slim status bar at the bottom of the editor shell. Shows only
 * real, truthful state — save status + last-saved time on the left, and the
 * genuine keyboard shortcuts (wired in use-keyboard-shortcuts) on the right.
 * No fabricated build/connection chrome.
 */

import { Keyboard } from "lucide-react";

interface EditorStatusBarProps {
  saveStatus: "clean" | "dirty" | "saving" | "error";
  lastSavedAt: Date | null;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const SHORTCUTS = [
  { keys: "⌘S", label: "Save" },
  { keys: "⌘Z", label: "Undo" },
  { keys: "⌘⇧Z", label: "Redo" },
];

export function EditorStatusBar({ saveStatus, lastSavedAt }: EditorStatusBarProps) {
  const dotClass =
    saveStatus === "error"
      ? "bg-chrome-danger"
      : saveStatus === "clean"
        ? "bg-chrome-success"
        : "bg-chrome-warning";

  const statusText =
    saveStatus === "saving"
      ? "Saving…"
      : saveStatus === "error"
        ? "Save failed"
        : saveStatus === "dirty"
          ? "Unsaved changes"
          : lastSavedAt
            ? `Saved ${formatTime(lastSavedAt)}`
            : "All changes saved";

  return (
    <footer className="hidden lg:flex h-7 shrink-0 items-center justify-between border-t bg-card px-4 text-[11px] text-muted-foreground">
      {/* Single source of truth for save state — announced to assistive tech. */}
      <div className="flex items-center gap-2" role="status" aria-live="polite">
        <span className={`h-2 w-2 rounded-full ${dotClass}`} />
        <span>{statusText}</span>
      </div>
      <div className="flex items-center gap-3">
        <Keyboard className="h-3.5 w-3.5" />
        {SHORTCUTS.map((s) => (
          <span key={s.label} className="flex items-center gap-1">
            <kbd className="rounded bg-muted px-1 font-mono text-[10px] text-foreground">
              {s.keys}
            </kbd>
            <span>{s.label}</span>
          </span>
        ))}
      </div>
    </footer>
  );
}
