/**
 * @file EditorToolbar.tsx
 * @description Top toolbar for the editor — branding, page title + role badge,
 * undo/redo, backup indicator, save, publish, fullscreen, AI assistant, logout.
 */

import type { ComponentProps, ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  AlertTriangle,
  Check,
  CloudOff,
  Globe,
  History,
  Loader2,
  LogOut,
  Maximize2,
  Moon,
  Redo2,
  RotateCcw,
  Save,
  Sun,
  Undo2,
} from "lucide-react";
import { useUIStore, useAuthStore, useChromeThemeStore } from "@/store";
import { getSupabaseClient } from "@/lib/supabase/client";
import { BackupIndicator } from "./BackupIndicator";
import { PageSelector } from "./PageSelector";
import { PresenceStack } from "./PresenceStack";
import { RoleBadge } from "@/components/editor/shared/RoleBadge";
import type { PageSummary } from "@/lib/supabase/queries";
import type {
  CollabConnection,
  CollabStatus,
  PresenceUser,
  SaveHealth,
} from "@/store/editor-store.shared";
import { syncStatusView } from "@/lib/editor/sync-status";

interface EditorToolbarProps {
  pageTitle: string;
  currentPageId: string | undefined;
  pages: PageSummary[];
  onSelectPage: (id: string) => void;
  onCreatePage: () => void;
  saveStatus: "clean" | "dirty" | "saving" | "error";
  lastSavedAt: Date | null;
  lastBackupTime: Date | null;
  /**
   * COLLAB MODE (C4c): when provided, the explicit Save button + backup
   * indicator are retired in favour of a passive sync-status indicator driven by
   * the collab `.collab` slice. `undefined` (the default/flag-off path) keeps the
   * Save button + backup indicator byte-identical.
   */
  collabStatus?: CollabStatus;
  /**
   * COLLAB MODE server durability (C4e): `"error"` when the collab server's last
   * persist/projection to Supabase failed, turning the indicator into a "Not
   * saved — retrying" warning instead of "Synced". `undefined`/`"ok"` shows the
   * normal synced state; `undefined` on the flag-off path.
   */
  saveHealth?: SaveHealth;
  /** COLLAB MODE live socket state (C4f): a drop after first sync → "Offline —
   *  reconnecting". `undefined` on the flag-off path. */
  connection?: CollabConnection;
  /** COLLAB MODE unsynced local-edit count (C4f): >0 → transient "Syncing…". */
  pendingChanges?: number;
  /**
   * COLLAB MODE (Phase 1): `true` when the shared Y.Doc has edits not yet
   * committed to the durable draft (`pages_v2`). Enables the explicit Save
   * button. `undefined` on the flag-off path.
   */
  draftDirty?: boolean;
  /** COLLAB MODE (Phase 1): a flush triggered by the explicit Save is in flight. */
  collabSaving?: boolean;
  /**
   * COLLAB MODE (Phase 2): discard unsaved changes — reverts the shared doc to
   * the last saved draft. `undefined` on the flag-off path (no Rollback control).
   */
  onRollback?: () => void;
  /** COLLAB MODE (Phase 2): a rollback (discard) is in flight. */
  collabRollingBack?: boolean;
  /**
   * COLLAB MODE (Phase 3): open the version-history / restore dialog. `undefined`
   * on the flag-off path (no published-version restore there) — hides the control.
   */
  onOpenVersionHistory?: () => void;
  /**
   * COLLAB MODE presence (C4d): the OTHER collaborators currently on this page
   * (self excluded). `undefined` on the default (flag-off) path — same
   * optionality convention as `collabStatus` — renders no presence UI there.
   */
  presence?: PresenceUser[];
  isPublishing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  historyCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onPublish: () => void;
}

async function handleLogout() {
  try {
    await getSupabaseClient().auth.signOut();
  } catch {
    // ignore — proceed to clear local state and redirect regardless
  }
  useAuthStore.getState().reset();
  window.location.href = "/sign-in";
}

/**
 * Icon button with an accessible label + a Tooltip carrying the keyboard shortcut.
 * Replaces the previous `title=` attributes (which screen readers don't reliably
 * announce and which can't show a shortcut alongside the name).
 */
function TipButton({
  label,
  shortcut,
  children,
  ...props
}: { label: string; shortcut?: string; children: ReactNode } & ComponentProps<
  typeof Button
>) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button aria-label={label} {...props} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {shortcut ? `${label} · ${shortcut}` : label}
      </TooltipContent>
    </Tooltip>
  );
}

export function EditorToolbar({
  pageTitle,
  currentPageId,
  pages,
  onSelectPage,
  onCreatePage,
  saveStatus,
  lastBackupTime,
  collabStatus,
  saveHealth,
  connection,
  pendingChanges,
  draftDirty,
  collabSaving,
  onRollback,
  collabRollingBack,
  onOpenVersionHistory,
  presence,
  isPublishing,
  canUndo,
  canRedo,
  historyCount,
  onUndo,
  onRedo,
  onSave,
  onPublish,
}: EditorToolbarProps) {
  const { toggleFullScreenPreview } = useUIStore();
  const { isAdmin } = useAuthStore();
  const chromeTheme = useChromeThemeStore((s) => s.chromeTheme);
  const toggleChromeTheme = useChromeThemeStore((s) => s.toggleChromeTheme);
  const isDarkChrome = chromeTheme === "dark";
  const isSaving = saveStatus === "saving";
  // COLLAB MODE (C4c): the doc syncs continuously, so the passive sync indicator
  // replaces Save + the dirty-based cues. `undefined` ⇒ default (flag-off) chrome.
  const isCollab = collabStatus !== undefined;
  const sync =
    collabStatus !== undefined
      ? syncStatusView({ status: collabStatus, saveHealth, connection, pendingChanges })
      : null;

  // Reflect the selected page's role; fall back to global admin/owner status
  // when no current page is resolved (e.g. during the initial load).
  const currentRole =
    pages.find((p) => p.id === currentPageId)?.userRole ?? (isAdmin ? "admin" : "owner");

  return (
    <header className="relative border-t border-t-chrome-raise-highlight border-b border-chrome-line bg-chrome-surface px-3 sm:px-6 h-14 flex items-center justify-between gap-2 shrink-0">
      {/* Brand mark — 2px gradient hairline at the toolbar's top edge (§3.4B, 1/4).
          A position marker only; in dark it doubles as the raised-edge cue (§3.4E). */}
      <span aria-hidden className="chrome-mark absolute inset-x-0 top-0 h-0.5" />
      {/* Left: branding + title + status. flex-1 + min-w-0 so a long page title
          truncates to the space left of the actions instead of overflowing into
          them (the resize/overlap bug). */}
      <div className="flex flex-1 items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <img
            src="/branding/sdc-symbol.png"
            alt="Social Dance Central"
            width={238}
            height={256}
            className="h-5 w-5 shrink-0"
          />
          {/* Brand name — never translate it (belt-and-suspenders with the
              notranslate shell); it is the product name, not UI copy. */}
          <span translate="no" className="font-heading font-bold tracking-tight text-chrome-ink hidden md:inline">
            Social Dance Central
          </span>
        </div>
        <div className="h-6 w-px bg-chrome-line shrink-0" />
        {/* Single-line: the save-state readout lives only in the status bar now
            (plus the Save button's own spinner) — no longer duplicated here. */}
        <div className="flex items-center gap-2 min-w-0">
          <PageSelector
            pages={pages}
            currentPageId={currentPageId}
            currentTitle={pageTitle}
            onSelectPage={onSelectPage}
            onCreatePage={onCreatePage}
            hasUnsavedChanges={isCollab ? false : saveStatus !== "clean"}
            canCreatePage={isAdmin}
          />
          <RoleBadge role={currentRole} isSelf />
        </div>
      </div>

      {/* Right: actions */}
      <TooltipProvider>
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {/* Undo */}
        <div className="flex items-center gap-1">
          <TipButton
            label="Undo"
            shortcut="⌘Z"
            variant="ghost"
            size="sm"
            onClick={onUndo}
            disabled={!canUndo}
            className="h-8 sm:h-9 px-2"
          >
            <Undo2 className="h-4 w-4" />
          </TipButton>
          {historyCount > 0 && (
            <Badge
              variant="secondary"
              className="h-5 px-1.5 text-xs font-normal"
            >
              {historyCount}
            </Badge>
          )}
        </div>

        {/* Redo */}
        <TipButton
          label="Redo"
          shortcut="⌘⇧Z"
          variant="ghost"
          size="sm"
          onClick={onRedo}
          disabled={!canRedo}
          className="h-8 sm:h-9 px-2"
        >
          <Redo2 className="h-4 w-4" />
        </TipButton>

        <div className="hidden sm:block h-6 w-px bg-chrome-line shrink-0" />

        {/* Backup status — retired in collab mode (the server persists continuously). */}
        {!isCollab && (
          <>
            <BackupIndicator lastBackupTime={lastBackupTime} className="hidden md:flex" />
            <div className="hidden md:block h-6 w-px bg-chrome-line shrink-0" />
          </>
        )}

        {/* Collaborator presence (C4d) — collab mode only; solo renders nothing. */}
        {isCollab && presence && presence.length > 0 && (
          <>
            <PresenceStack users={presence} />
            <div className="hidden sm:block h-6 w-px bg-chrome-line shrink-0" />
          </>
        )}

        {sync ? (
          /* COLLAB MODE (Phase 1): a passive "Synced" indicator (real-time CRDT
             durability) sits ALONGSIDE an explicit Save button that commits the
             draft to pages_v2. The words "Save"/"Saved" belong to the button;
             the indicator speaks only of "Synced". */
          <>
            <div
              role="status"
              aria-live="polite"
              aria-label={`Sync status: ${sync.label}`}
              className="flex h-8 sm:h-9 items-center gap-1.5 px-2 sm:px-3 text-sm text-chrome-ink-2"
            >
              {sync.tone === "syncing" ? (
                <Loader2 className="h-4 w-4 animate-spin text-chrome-ink-3" />
              ) : sync.tone === "offline" ? (
                <CloudOff className="h-4 w-4 text-chrome-danger" />
              ) : sync.tone === "error" ? (
                <AlertTriangle className="h-4 w-4 text-chrome-danger" />
              ) : (
                <Check className="h-4 w-4 text-chrome-confirm" />
              )}
              <span
                className={
                  sync.tone === "error"
                    ? "hidden sm:inline text-chrome-danger"
                    : "hidden sm:inline"
                }
              >
                {sync.label}
              </span>
            </div>
            {/* Rollback / "Discard unsaved changes" (Phase 2): reverts the shared
                doc to the last saved draft. Same enable predicate as Save — there
                must be an unsaved draft to discard AND the client must be fully
                synced so its view of the shared doc is current. */}
            {onRollback && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onRollback}
                disabled={collabRollingBack || !(draftDirty && sync.tone === "synced")}
                aria-label="Discard unsaved changes"
                className="h-8 sm:h-9 px-2 sm:px-3 text-chrome-ink-3 hover:text-chrome-danger"
              >
                {collabRollingBack ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                <span className="ml-1 sm:ml-2 hidden md:inline">Discard</span>
              </Button>
            )}
            {/* Explicit Save (Phase 1): enabled only when an unsaved draft exists
                AND the doc is fully synced (tone "synced" ⇒ connected + no pending
                edits + CRDT-durable), so the flush projects a complete document. */}
            <Button
              variant="secondary"
              size="sm"
              onClick={onSave}
              disabled={collabSaving || !(draftDirty && sync.tone === "synced")}
              aria-label="Save"
              className="h-8 sm:h-9 px-2 sm:px-3 border border-chrome-secondary-line"
            >
              {collabSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : draftDirty ? (
                <Save className="h-4 w-4" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span className="ml-1 sm:ml-2 hidden sm:inline">
                {collabSaving ? "Saving" : draftDirty ? "Save" : "Saved"}
              </span>
            </Button>
          </>
        ) : (
          /* Save — secondary: Clarity ½ on a warm line, never grey (rule 01). */
          <Button
            variant="secondary"
            size="sm"
            onClick={onSave}
            disabled={isSaving}
            aria-label="Save"
            className="h-8 sm:h-9 px-2 sm:px-3 border border-chrome-secondary-line"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span className="ml-1 sm:ml-2 hidden sm:inline">Save</span>
          </Button>
        )}

        {/* Version history / Restore (Phase 3) — collab mode only; any editor. */}
        {onOpenVersionHistory && (
          <TipButton
            label="Version history"
            variant="ghost"
            size="sm"
            onClick={onOpenVersionHistory}
            className="h-8 sm:h-9 px-2"
          >
            <History className="h-4 w-4" />
          </TipButton>
        )}

        {/* Fullscreen preview */}
        <TipButton
          label="Full-screen preview"
          shortcut="Esc"
          variant="secondary"
          size="sm"
          onClick={toggleFullScreenPreview}
          className="h-8 sm:h-9 px-2 sm:px-3 border border-chrome-secondary-line"
        >
          <Maximize2 className="h-4 w-4" />
        </TipButton>

        {/* Publish */}
        <Button
          variant="default"
          size="sm"
          onClick={onPublish}
          disabled={isSaving || isPublishing}
          aria-label="Publish changes"
          className="h-8 sm:h-9 px-2 sm:px-3"
        >
          {isPublishing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Globe className="h-4 w-4" />
          )}
          <span className="ml-1 sm:ml-2 hidden md:inline">Publish Changes</span>
        </Button>

        <div className="hidden sm:block h-6 w-px bg-chrome-line shrink-0" />

        {/* Chrome light/dark toggle (§3.4D). Available to every editor user; the
            choice persists per user in localStorage (sdc-chrome-theme), light by
            default. Chrome-only — never affects the previewed/exported customer site. */}
        <TipButton
          label={isDarkChrome ? "Switch to light mode" : "Switch to dark mode"}
          variant="ghost"
          size="sm"
          onClick={toggleChromeTheme}
          className="h-8 sm:h-9 px-2"
        >
          {isDarkChrome ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </TipButton>

        {/* Logout */}
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                aria-label="Log out"
                className="h-8 sm:h-9 px-2 text-chrome-ink-3 hover:text-chrome-danger"
              />
            }
          >
            <LogOut className="h-4 w-4" />
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Log out?</AlertDialogTitle>
              <AlertDialogDescription>
                You&apos;ll need to sign in again to edit your site.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => { void handleLogout(); }}>
                Log out
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      </TooltipProvider>
    </header>
  );
}
