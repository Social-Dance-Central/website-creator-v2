/**
 * @file EditorLayout.tsx
 * @description Root editor layout — toolbar, resizable sidebar/preview panels,
 * mobile sheet sidebar, fullscreen preview overlay, backup recovery dialog.
 */

import { useState, useEffect, useCallback, useMemo } from "react";
import { useStore } from "zustand";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUIStore, useChromeThemeStore } from "@/store";
import { useAutosave } from "@/hooks/editor/use-autosave";
import { SaveRecovery } from "./SaveRecovery";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { trackSaveMarker, unsavedCount } from "@/lib/editor/history";
import { useBackupRecovery } from "@/hooks/editor/use-backup-recovery";
import { useEditorPublish } from "@/hooks/editor/use-editor-publish";
import { useBeforeUnload } from "@/hooks/editor/use-before-unload";
import { useKeyboardShortcuts } from "@/hooks/editor/use-keyboard-shortcuts";
import { useAutoBackup } from "@/hooks/editor/use-auto-backup";
import { EditorToolbar } from "./EditorToolbar";
import { EditorSidebar } from "./EditorSidebar";
import { EditorErrorBoundary } from "./EditorErrorBoundary";
import { LivePreview } from "./LivePreview";
import { EditorStatusBar } from "./EditorStatusBar";
import { BackupRecoveryDialog } from "./BackupRecoveryDialog";
import { AddSectionDialog } from "./AddSectionDialog";
import { VersionHistoryDialog } from "./VersionHistoryDialog";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { getCollabStore, isCollabEditor } from "@/store/editor-store.shared";
import type { EditorStore, EditorStoreApi } from "@/store";
import type {
  CollabConnection,
  CollabStatus,
  PresenceUser,
  SaveHealth,
  StaleDraftRecovery,
} from "@/store/editor-store.shared";
import type { Section, SectionType } from "@/types";
import type { PageSummary } from "@/lib/supabase/queries";

// Sidebar sizing constants
const SIDEBAR_WIDTH_KEY = "editorSidebarWidth";
const DEFAULT_SIDEBAR_SIZE = 25;
const MIN_SIDEBAR_SIZE = 15;
const MAX_SIDEBAR_SIZE = 50;

// Module-level selectors: a selector must return a stable value for an unchanged
// store, so they can never be inline arrow functions that allocate.
/** Select the page currently being edited. */
const selectPage = (s: EditorStore) => s.page;
/** Select the save-lifecycle status driving the status strip's dot. */
const selectSaveStatus = (s: EditorStore) => s.saveStatus;
/** Select the timestamp of the last successful save. */
const selectLastSavedAt = (s: EditorStore) => s.lastSavedAt;
/** Count the zundo undo stack (drives `canUndo` + the unsaved-change counter). */
const selectPastCount = (t: { pastStates: unknown[] }) => t.pastStates.length;
/** Count the zundo redo stack (drives `canRedo`). */
const selectFutureCount = (t: { futureStates: unknown[] }) => t.futureStates.length;

function getInitialSidebarSize(): number {
  try {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    if (saved) {
      const parsed = parseFloat(saved);
      if (
        !isNaN(parsed) &&
        parsed >= MIN_SIDEBAR_SIZE &&
        parsed <= MAX_SIDEBAR_SIZE
      ) {
        return parsed;
      }
    }
  } catch {
    // localStorage unavailable
  }
  return DEFAULT_SIDEBAR_SIZE;
}

interface EditorLayoutProps {
  /** Zustand store instance passed in from the page (context pattern) */
  storeApi: EditorStoreApi;
  /** All pages the user can edit, for the page selector. */
  pages: PageSummary[];
  /** Navigate to another page by id. */
  onSelectPage: (id: string) => void;
  /** Create a new page and navigate to it. */
  onCreatePage: () => void;
  /** Startup recovery was already resolved in the surviving shell session. */
  skipBackupRecovery?: boolean;
  /** No candidate needs recovery, or the user has restored/discarded it. */
  onBackupRecoveryResolved?: () => void;
}

export function EditorLayout({ storeApi, pages, onSelectPage, onCreatePage, skipBackupRecovery = false, onBackupRecoveryResolved }: EditorLayoutProps) {
  const { isFullScreenPreview, toggleFullScreenPreview, setActiveSectionId, activeSectionId } =
    useUIStore();
  // Chrome light/dark theme (§3.4D). Read synchronously from the persisted store so
  // the first paint already carries `.dark` when saved — no flash. Scoped to the
  // `[data-editor]` root only; the preview iframe is a separate document and never
  // inverts. Never applied to <html>/<body>.
  const chromeTheme = useChromeThemeStore((s) => s.chromeTheme);
  // Dark chrome is available to every editor user — the toolbar toggle persists the
  // choice per user in the chrome-theme store. Chrome-only: it styles the builder UI
  // and never touches the previewed/exported customer site.
  const isDarkChrome = chromeTheme === "dark";

  // The chrome popovers (Select / DropdownMenu / Popover) portal to <body>, which
  // is OUTSIDE [data-editor], so the `.dark` class above never reaches them and
  // they render in the light site theme (a white sheet on the dark editor). Mirror
  // the dark state onto <html> as a marker class that chrome.css keys the portalled
  // content off (never a real `.dark` on <html> — that would switch the customer
  // site tokens on globally). Removed on unmount + whenever dark is off.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("editor-chrome-dark", isDarkChrome);
    return () => { root.classList.remove("editor-chrome-dark"); };
  }, [isDarkChrome]);

  const { savePage } = usePageCrud(storeApi);

  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [sidebarSize] = useState<number>(getInitialSidebarSize);
  const [focusSectionId, setFocusSectionId] = useState<string | null>(null);
  // Pending "+"-gap insertion: which section to insert after, plus any envelope
  // overrides (e.g. sub-page child linkage). null = picker dialog closed.
  const [addGap, setAddGap] = useState<{
    afterSectionId: string;
    overrides?: Partial<Section>;
  } | null>(null);

  const { handlePublish, isPublishing, handleCollabSave, isSavingDraft, handleCollabRollback, isRollingBack, handleCollabRestore, isRestoring, isMonitoringPaused, exportError, checkAgain } = useEditorPublish(storeApi, savePage);
  const { backup: recoverableBackup, handleRestore: handleRestoreBackup, handleDiscard: handleDiscardBackup } =
    useBackupRecovery(storeApi, {
      skipRecovery: skipBackupRecovery,
      onResolved: onBackupRecoveryResolved,
    });

  useAutosave(storeApi, savePage, recoverableBackup === null);

  // Auto-backup (replaces inline setInterval)
  const { lastBackupTime, triggerBackup } = useAutoBackup(storeApi);
  // A shell retry canceled the old hook's pending write. Flush the surviving
  // page on remount only after startup recovery has already been resolved.
  const [resumeBackupOnMount] = useState(skipBackupRecovery);
  useEffect(() => {
    if (resumeBackupOnMount) triggerBackup();
  }, [resumeBackupOnMount, triggerBackup]);

  // Subscribe to the editor store through zustand's useStore (useSyncExternalStore
  // under the hood), so React owns the subscription: no mount-vs-subscribe gap and
  // no extra render pass per state field.
  const page = useStore(storeApi, selectPage);
  const saveStatus = useStore(storeApi, selectSaveStatus);
  const lastSavedAt = useStore(storeApi, selectLastSavedAt);

  // COLLAB MODE (C4c): drive a passive sync indicator from the `.collab` slice
  // instead of the retired Save/dirty chrome. `collabStatus` stays `undefined` on
  // the default (flag-off / Immer) path, so the toolbar + status bar render the
  // byte-identical Save button and save-state strip there. The collab store is
  // stable per mount, so this subscription's presence never toggles across
  // renders (no conditional-hook hazard).
  const collabStore = getCollabStore(storeApi);
  const inCollab = isCollabEditor(storeApi);
  const [collabStatus, setCollabStatus] = useState<CollabStatus | undefined>(() =>
    inCollab && collabStore ? collabStore.getState().status : undefined,
  );
  // Server-side durability health (C4e): "error" when the collab server's last
  // persist/projection to Supabase failed, so the indicator warns instead of
  // showing a false "Synced". `undefined` on the flag-off path (no `.collab`).
  const [saveHealth, setSaveHealth] = useState<SaveHealth | undefined>(() =>
    inCollab && collabStore ? collabStore.getState().saveHealth : undefined,
  );
  // Live socket state + unsynced-edit count (C4f): drive the mid-session
  // "Offline — reconnecting" / "Saving…" cues. `undefined` on the flag-off path.
  const [connection, setConnection] = useState<CollabConnection | undefined>(() =>
    inCollab && collabStore ? collabStore.getState().connection : undefined,
  );
  const [pendingChanges, setPendingChanges] = useState<number | undefined>(() =>
    inCollab && collabStore ? collabStore.getState().pendingChanges : undefined,
  );
  // Unsaved-draft existence (Phase 1): drives the explicit Save button. `undefined`
  // on the flag-off path (no `.collab` slice), matching `collabStatus`.
  const [draftDirty, setDraftDirty] = useState<boolean | undefined>(() =>
    inCollab && collabStore ? collabStore.getState().draftDirty : undefined,
  );
  const [staleDraft, setStaleDraft] = useState<StaleDraftRecovery | null>(() =>
    inCollab && collabStore ? collabStore.getState().staleDraft : null,
  );
  useEffect(() => {
    if (!inCollab || !collabStore) return;
    const s0 = collabStore.getState();
    setCollabStatus(s0.status);
    setSaveHealth(s0.saveHealth);
    setConnection(s0.connection);
    setPendingChanges(s0.pendingChanges);
    setDraftDirty(s0.draftDirty);
    setStaleDraft(s0.staleDraft);
    return collabStore.subscribe((s) => {
      setCollabStatus(s.status);
      setSaveHealth(s.saveHealth);
      setConnection(s.connection);
      setPendingChanges(s.pendingChanges);
      setDraftDirty(s.draftDirty);
      setStaleDraft(s.staleDraft);
    });
  }, [inCollab, collabStore]);

  // Collaborator presence (C4d): the OTHER users on this page, driven by the
  // same `.collab` slice. `undefined` on the default (flag-off) path, matching
  // `collabStatus`'s optionality — the toolbar renders no presence UI there.
  const [presence, setPresence] = useState<PresenceUser[] | undefined>(() =>
    inCollab && collabStore ? collabStore.getState().presence : undefined,
  );
  useEffect(() => {
    if (!inCollab || !collabStore) return;
    setPresence(collabStore.getState().presence);
    return collabStore.subscribe((s) => { setPresence(s.presence); });
  }, [inCollab, collabStore]);

  // Reflect the page being edited in the browser tab title. Falls back to the
  // branded default when no page is loaded yet. Restores the default on unmount
  // (e.g. when navigating away from the editor).
  useEffect(() => {
    const pageTitle = page?.title?.trim();
    document.title = pageTitle
      ? `Editing: ${pageTitle} — Social Dance Central`
      : "Social Dance Central - Website Builder";
    return () => {
      document.title = "Social Dance Central - Website Builder";
    };
  }, [page?.title]);

  // Undo/redo from the zundo temporal store (a zustand store of its own).
  const historyCount = useStore(storeApi.temporal, selectPastCount);
  const futureCount = useStore(storeApi.temporal, selectFutureCount);
  const canUndo = historyCount > 0;
  const canRedo = futureCount > 0;

  // Unsaved-change count for the status strip (§2.2) — derived from the same
  // zundo temporal store, tracked against a save marker (history.ts).
  const [unsavedChanges, setUnsavedChanges] = useState(() => unsavedCount(storeApi));
  useEffect(() => {
    const untrack = trackSaveMarker(storeApi);
    const recompute = () => { setUnsavedChanges(unsavedCount(storeApi)); };
    recompute();
    const unsubStore = storeApi.subscribe(recompute);
    const unsubTemporal = storeApi.temporal.subscribe(recompute);
    return () => { untrack(); unsubStore(); unsubTemporal(); };
  }, [storeApi]);

  const handleUndo = useCallback(() => {
    storeApi.temporal.getState().undo();
  }, [storeApi]);

  const handleRedo = useCallback(() => {
    storeApi.temporal.getState().redo();
  }, [storeApi]);

  /* v8 ignore start */
  const handleSidebarResize = (sizes: number[]) => {
    const newSize = sizes[0];
    if (
      newSize !== undefined &&
      newSize >= MIN_SIDEBAR_SIZE &&
      newSize <= MAX_SIDEBAR_SIZE
    ) {
      try {
        localStorage.setItem(SIDEBAR_WIDTH_KEY, String(newSize));
      } catch {
        // localStorage unavailable
      }
    }
  };
  /* v8 ignore end */

  const handlePreviewSectionClick = useCallback((sectionId: string) => {
    setActiveSectionId(sectionId);
    setFocusSectionId(sectionId);
    if (window.innerWidth < 1024) {
      setMobileEditorOpen(true);
    }
  }, [setActiveSectionId]);

  const handleFocusHandled = useCallback(() => {
    setFocusSectionId(null);
  }, []);

  // Resize handle in the preview committed a new card span (1 or 2 slots).
  const handleCardSpanChange = useCallback(
    (sectionId: string, span: 1 | 2) => {
      storeApi.getState().updateSection(sectionId, { card_span: span });
    },
    [storeApi],
  );

  // Clicking a "+" gap in the preview opens the section-type picker, remembering
  // where (and with what overrides) the new section should be inserted.
  const handleAddSectionAfter = useCallback(
    (afterSectionId: string, overrides?: Partial<Section>) => {
      setAddGap({ afterSectionId, overrides });
    },
    [],
  );

  const handleGapAdd = useCallback(
    (type: SectionType) => {
      if (!addGap) return;
      const { afterSectionId, overrides } = addGap;
      storeApi.getState().addSection(type, afterSectionId, overrides);
      // Focus + expand the freshly inserted section in the sidebar. It now sits
      // immediately after the gap's anchor section.
      const sections = storeApi.getState().page?.sections ?? [];
      const anchorIdx = sections.findIndex((s) => s.id === afterSectionId);
      const newId = anchorIdx !== -1 ? sections[anchorIdx + 1]?.id : undefined;
      if (newId) {
        setActiveSectionId(newId);
        setFocusSectionId(newId);
      }
      setAddGap(null);
    },
    [addGap, storeApi, setActiveSectionId],
  );

  const runSave = useCallback(async () => {
    // COLLAB MODE (Phase 1): explicit Save commits the shared Y.Doc to the durable
    // draft (pages_v2) via /api/flush — the draft no longer updates continuously.
    // Never fires the client `savePage`/`SaveConflictError` path in collab mode.
    if (inCollab) {
      await handleCollabSave();
      return;
    }
    await savePage();
  }, [savePage, inCollab, handleCollabSave]);

  // Presence-gated confirm (Shared-doc safety): Save commits EVERYONE's synced
  // edits and Rollback discards EVERYONE's unsaved edits, so when other
  // collaborators are actively present we confirm first; editing alone acts
  // immediately. `null` = no dialog open. Only the collab path has presence.
  const [confirmAction, setConfirmAction] = useState<"save" | "rollback" | null>(null);
  const othersPresent = inCollab && (presence?.length ?? 0) > 0;

  // Version history / Restore (Phase 3): a dialog reachable from the toolbar,
  // available to any page editor in collab mode. Restore is presence-gated inside
  // the dialog itself (same AlertDialog pattern).
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);

  const requestSave = useCallback(() => {
    if (othersPresent) { setConfirmAction("save"); return; }
    void runSave();
  }, [othersPresent, runSave]);

  const requestRollback = useCallback(() => {
    // Rollback exists only in collab mode; guard defensively regardless.
    if (!inCollab) return;
    if (othersPresent) { setConfirmAction("rollback"); return; }
    void handleCollabRollback();
  }, [inCollab, othersPresent, handleCollabRollback]);

  const confirmPending = useCallback(() => {
    const action = confirmAction;
    setConfirmAction(null);
    if (action === "save") void runSave();
    else if (action === "rollback") void handleCollabRollback();
  }, [confirmAction, runSave, handleCollabRollback]);

  const presenceCount = presence?.length ?? 0;

  // Prevent tab close when there are unsaved changes
  useBeforeUnload(storeApi);

  // Keyboard shortcuts: Ctrl+S save, Ctrl+Z undo, Ctrl+Shift+Z redo, Escape exit
  // fullscreen. The options object is memoized: useKeyboardShortcuts depends on
  // `onSave`, so a fresh inline callback would re-register the window keydown
  // listener on every render of the whole editor.
  const shortcutOptions = useMemo(
    () => ({ onSave: requestSave }),
    [requestSave],
  );
  useKeyboardShortcuts(storeApi, shortcutOptions);

  const sidebarProps = {
    page,
    storeApi,
    focusSectionId,
    onFocusHandled: handleFocusHandled,
  };

  return (
    <EditorLanguageProvider
      key={page?.id ?? "new"}
      defaultLanguage={page?.default_language ?? "en"}
    >
      <div
        data-editor
        // The editor chrome is a tool UI with no i18n — browser auto-translate
        // (Chrome "Translate this page") mangles it: the brand becomes "Centro de
        // baile social", Save → "Ahorrar" (save money, not "Guardar"), Owner →
        // "DUEÑO". Mark the whole shell notranslate so the real English strings
        // stand. The preview iframe is a separate document and is unaffected.
        translate="no"
        className={cn(
          "h-screen flex flex-col bg-background overflow-hidden",
          isDarkChrome && "dark",
        )}
      >
      {isMonitoringPaused && (
        <div role="status" className="flex items-center gap-3 border-b bg-muted px-4 py-2 text-sm">
          <span>{exportError ?? "Publish monitoring paused."}</span>
          <Button variant="outline" size="sm" onClick={checkAgain}>Check again</Button>
        </div>
      )}
      {staleDraft && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-chrome-warn bg-chrome-surface-2 px-4 py-2 text-sm text-chrome-ink-2">
          <span>An offline draft from an older editing session is available for recovery.</span>
          <Button variant="outline" size="sm" onClick={staleDraft.download}>
            Download draft
          </Button>
          <Button variant="ghost" size="sm" onClick={staleDraft.discard}>
            Dismiss
          </Button>
        </div>
      )}
      <SaveRecovery store={storeApi} />
      <EditorToolbar
        pageTitle={page?.title ?? ""}
        currentPageId={page?.id}
        pages={pages}
        onSelectPage={onSelectPage}
        onCreatePage={onCreatePage}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        lastBackupTime={lastBackupTime}
        collabStatus={collabStatus}
        saveHealth={saveHealth}
        connection={connection}
        pendingChanges={pendingChanges}
        draftDirty={draftDirty}
        collabSaving={isSavingDraft}
        onRollback={inCollab ? requestRollback : undefined}
        collabRollingBack={isRollingBack}
        onOpenVersionHistory={inCollab ? () => { setVersionHistoryOpen(true); } : undefined}
        presence={presence}
        isPublishing={isPublishing}
        canUndo={canUndo}
        canRedo={canRedo}
        historyCount={historyCount}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={requestSave}
        onPublish={() => { void handlePublish(); }}
      />

      {/* Mobile sidebar trigger */}
      <div className="lg:hidden px-3 py-2 border-b border-chrome-line bg-chrome-surface flex items-center gap-2 shrink-0">
        <Sheet open={mobileEditorOpen} onOpenChange={setMobileEditorOpen}>
          <SheetTrigger render={<Button variant="outline" size="icon" className="shrink-0" />}>
            <Menu className="h-5 w-5" />
          </SheetTrigger>
          <SheetContent side="left" className="w-full sm:w-[400px] p-0">
            <EditorSidebar {...sidebarProps} />
          </SheetContent>
        </Sheet>
        <span className="text-sm text-chrome-ink-3 truncate">
          {page?.title ?? "Loading..."}
        </span>
      </div>

      {/* Main content area */}
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Desktop: resizable panels */}
        <div className="hidden lg:flex h-full w-full">
          <ResizablePanelGroup
            direction="horizontal"
            onLayout={handleSidebarResize}
          >
            <ResizablePanel
              defaultSize={sidebarSize}
              minSize={MIN_SIDEBAR_SIZE}
              maxSize={MAX_SIDEBAR_SIZE}
              className="h-full min-w-0 overflow-hidden"
            >
              <EditorSidebar {...sidebarProps} />
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel
              defaultSize={100 - sidebarSize}
              className="h-full min-w-0 overflow-hidden"
            >
              <EditorErrorBoundary storeApi={storeApi} variant="region" label="preview">
                <LivePreview
                  key={page?.id}
                  page={page}
                  activeSectionId={activeSectionId}
                  onSectionClick={handlePreviewSectionClick}
                  onAddSectionAfter={handleAddSectionAfter}
                  onCardSpanChange={handleCardSpanChange}
                />
              </EditorErrorBoundary>
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>

        {/* Mobile: preview only (sidebar is in Sheet above) */}
        <div className="lg:hidden flex-1 h-full">
          <EditorErrorBoundary storeApi={storeApi} variant="region" label="preview">
            <LivePreview
              key={page?.id}
              page={page}
              activeSectionId={activeSectionId}
              onSectionClick={handlePreviewSectionClick}
              onAddSectionAfter={handleAddSectionAfter}
              onCardSpanChange={handleCardSpanChange}
            />
          </EditorErrorBoundary>
        </div>
      </div>

      {/* Bottom status bar (desktop) */}
      <EditorStatusBar
        saveStatus={saveStatus}
        unsavedCount={unsavedChanges}
        historyCount={historyCount}
        syncStatus={collabStatus}
        saveHealth={saveHealth}
        connection={connection}
        pendingChanges={pendingChanges}
        onUndo={handleUndo}
        onSaveNow={() => { void savePage(); }}
      />

      {/* Section-type picker for the preview "+" gaps */}
      <AddSectionDialog
        open={addGap !== null}
        onOpenChange={(v) => { if (!v) setAddGap(null); }}
        onAdd={handleGapAdd}
      />

      {/* Backup recovery dialog */}
      <BackupRecoveryDialog
        open={recoverableBackup != null}
        backup={recoverableBackup}
        currentSections={page?.sections}
        onRestore={handleRestoreBackup}
        onDiscard={handleDiscardBackup}
      />

      {/* Presence-gated confirm (Shared-doc safety): shown only when other
          collaborators are actively present. Save commits everyone's synced edits;
          Rollback discards everyone's unsaved edits. Solo editing skips this. */}
      <AlertDialog open={confirmAction !== null} onOpenChange={(open) => { if (!open) setConfirmAction(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction === "rollback" ? "Discard unsaved changes?" : "Save for everyone?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction === "rollback"
                ? `${String(presenceCount)} other ${presenceCount === 1 ? "collaborator is" : "collaborators are"} editing this page. Discarding reverts the shared page to the last saved version for everyone, dropping all unsaved changes.`
                : `${String(presenceCount)} other ${presenceCount === 1 ? "collaborator is" : "collaborators are"} editing this page. Saving commits everyone's current edits as the shared draft.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmPending}>
              {confirmAction === "rollback" ? "Discard changes" : "Save"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Version history / Restore (Phase 3) — collab mode only; any editor. */}
      {inCollab && (
        <VersionHistoryDialog
          open={versionHistoryOpen}
          onOpenChange={setVersionHistoryOpen}
          pageId={page?.id}
          presenceCount={presenceCount}
          onRestore={handleCollabRestore}
          isRestoring={isRestoring}
        />
      )}

      {/* Fullscreen preview overlay */}
      {isFullScreenPreview && (
        <div className="fixed inset-0 z-50 bg-chrome-bg animate-in fade-in duration-200">
          <div className="fixed top-4 right-4 z-[9999]">
            <Button
              variant="outline"
              size="icon"
              onClick={toggleFullScreenPreview}
              aria-label="Exit full-screen preview"
              className="bg-chrome-surface shadow-chrome-2 hover:shadow-chrome-2"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <EditorErrorBoundary storeApi={storeApi} variant="region" label="preview">
            <LivePreview key={page?.id} page={page} activeSectionId={null} isFullScreen />
          </EditorErrorBoundary>
        </div>
      )}
      </div>
    </EditorLanguageProvider>
  );
}
