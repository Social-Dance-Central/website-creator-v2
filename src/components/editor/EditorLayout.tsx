/**
 * @file EditorLayout.tsx
 * @description Root editor layout — toolbar, resizable sidebar/preview panels,
 * mobile sheet sidebar, fullscreen preview overlay, backup recovery dialog.
 */

import { useState, useEffect, useCallback } from "react";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUIStore, useChromeThemeStore } from "@/store";
import { useAutosave } from "@/hooks/editor/use-autosave";
import { SaveRecovery } from "./SaveRecovery";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { trackSaveMarker, unsavedCount } from "@/lib/editor/history";
import { getLatestBackup, isBackupNewer, clearBackups } from "@/lib/backup";
import { useExport } from "@/hooks/editor/use-export";
import { toast } from "sonner";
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
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { EditorStoreApi } from "@/store";
import type { BackupEntry } from "@/lib/backup";
import type { Page, Section, SectionType } from "@/types";
import type { PageSummary } from "@/lib/supabase/queries";

// Sidebar sizing constants
const SIDEBAR_WIDTH_KEY = "editorSidebarWidth";
const DEFAULT_SIDEBAR_SIZE = 25;
const MIN_SIDEBAR_SIZE = 15;
const MAX_SIDEBAR_SIZE = 50;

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
  const [isPublishing, setIsPublishing] = useState(false);
  const [recoverableBackup, setRecoverableBackup] = useState<BackupEntry | null>(null);
  // Pending "+"-gap insertion: which section to insert after, plus any envelope
  // overrides (e.g. sub-page child linkage). null = picker dialog closed.
  const [addGap, setAddGap] = useState<{
    afterSectionId: string;
    overrides?: Partial<Section>;
  } | null>(null);

  useAutosave(storeApi, savePage, recoverableBackup === null);

  // Export / publish
  const { startExport, isExporting, status: exportStatus, result: exportResult, error: exportError, isMonitoringPaused, checkAgain } = useExport();

  // Auto-backup (replaces inline setInterval)
  const { lastBackupTime, triggerBackup } = useAutoBackup(storeApi);
  // A shell retry canceled the old hook's pending write. Flush the surviving
  // page on remount only after startup recovery has already been resolved.
  const [resumeBackupOnMount] = useState(skipBackupRecovery);
  useEffect(() => {
    if (resumeBackupOnMount) triggerBackup();
  }, [resumeBackupOnMount, triggerBackup]);

  // Subscribe to editor store directly
  const [page, setPageState] = useState<Page | null>(
    () => storeApi.getState().page,
  );
  const [saveStatus, setSaveStatus] = useState(
    () => storeApi.getState().saveStatus,
  );
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(
    () => storeApi.getState().lastSavedAt,
  );

  useEffect(() => {
    const unsub = storeApi.subscribe((state) => {
      setPageState(state.page);
      setSaveStatus(state.saveStatus);
      setLastSavedAt(state.lastSavedAt);
    });
    return unsub;
  }, [storeApi]);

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

  // Undo/redo from zundo temporal store
  const temporalStore = storeApi.temporal.getState();
  const [canUndo, setCanUndo] = useState(() => temporalStore.pastStates.length > 0);
  const [canRedo, setCanRedo] = useState(() => temporalStore.futureStates.length > 0);
  const [historyCount, setHistoryCount] = useState(() => temporalStore.pastStates.length);

  useEffect(() => {
    const unsub = storeApi.temporal.subscribe((state) => {
      setCanUndo(state.pastStates.length > 0);
      setCanRedo(state.futureStates.length > 0);
      setHistoryCount(state.pastStates.length);
    });
    return unsub;
  }, [storeApi]);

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

  // Backup recovery: check once when page loads
  useEffect(() => {
    if (!page?.id) return;
    // A retry must still offer any unresolved previous-session backup.
    if (skipBackupRecovery) return;
    const backup = getLatestBackup(page.id);
    if (!backup || !isBackupNewer(backup, page.updated_at ?? null)) {
      onBackupRecoveryResolved?.();
      return;
    }
    // Skip when the backup's content matches the saved version — there are no
    // real changes to recover, so showing the dialog would just be noise. Full
    // backups compare the whole page (palette/hero/SEO + sections); normalized
    // legacy backups carry only sections (no id), so compare just those.
    const isLegacy = (backup.page as Partial<Page>).id === undefined;
    const matchesSaved = isLegacy
      ? JSON.stringify(backup.page.sections ?? []) === JSON.stringify(page.sections ?? [])
      : JSON.stringify(backup.page) === JSON.stringify(page);
    if (matchesSaved) {
      onBackupRecoveryResolved?.();
      return;
    }
    setRecoverableBackup(backup);
  }, [page?.id, skipBackupRecovery]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const handleSave = useCallback(async () => {
    await savePage();
  }, [savePage]);

  // Prevent tab close when there are unsaved changes
  useBeforeUnload(storeApi);

  // Keyboard shortcuts: Ctrl+S save, Ctrl+Z undo, Ctrl+Shift+Z redo, Escape exit fullscreen
  useKeyboardShortcuts(storeApi, { onSave: () => { void handleSave(); } });

  const handlePublish = useCallback(async () => {
    if (!page?.id) return;
    setIsPublishing(true);
    try {
      // Persist current in-memory edits before exporting — the export worker
      // reads the last-saved DB state, so without this unsaved changes would
      // be silently excluded from the published output.
      const saved = await savePage();
      if (!saved) {
        toast.error("Publish failed", {
          description: "Couldn't save your latest changes. Please try again.",
        });
        return;
      }
      await startExport(page.id, page.github_repo_name ?? undefined);
    } finally {
      setIsPublishing(false);
    }
  }, [page?.id, page?.github_repo_name, savePage, startExport]);

  // Surface the export outcome once polling resolves to a terminal state.
  // Deliberately generic: never expose GitHub URLs or raw push/repo errors to
  // users (the repos are private/internal). Real errors go to the console.
  useEffect(() => {
    if (exportStatus === "done") {
      const downloadUrl = exportResult?.downloadUrl;
      toast.success("Published successfully", {
        // 3px brand mark-v left edge (§3.4B, placement 4/4). Only this toast.
        className: "chrome-publish-toast",
        description: "May take up to 2 min to go live.",
        // Surface the downloadable backup ZIP when the worker produced one
        // (only when R2 is configured — see generate-export.ts).
        ...(downloadUrl
          ? {
              action: {
                label: "Download .zip",
                onClick: () => { window.open(downloadUrl, "_blank", "noopener,noreferrer"); },
              },
            }
          : {}),
      });
    } else if (exportStatus === "failed") {
      toast.error("Publish failed", {
        description: "Something went wrong while publishing. Please try again.",
      });
    }
  }, [exportStatus, exportResult]);

  const handleRestoreBackup = useCallback(() => {
    if (!recoverableBackup) return;
    // Merge the backup snapshot onto the current page. A full backup overrides
    // palette/hero/SEO/styles + sections; a normalized legacy backup carries only
    // sections, so the merge restores just those (as it did before).
    storeApi.getState().setPage({
      ...(page ?? ({} as Page)),
      ...recoverableBackup.page,
    });
    onBackupRecoveryResolved?.();
    setRecoverableBackup(null);
  }, [recoverableBackup, page, storeApi, onBackupRecoveryResolved]);

  const handleDiscardBackup = useCallback(() => {
    if (page?.id) clearBackups(page.id);
    onBackupRecoveryResolved?.();
    setRecoverableBackup(null);
  }, [page?.id, onBackupRecoveryResolved]);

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
        isPublishing={isPublishing || isExporting}
        canUndo={canUndo}
        canRedo={canRedo}
        historyCount={historyCount}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={() => { void handleSave(); }}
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
