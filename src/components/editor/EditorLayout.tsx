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
import { useUIStore } from "@/store";
import { getLatestBackup, isBackupNewer, saveBackup } from "@/lib/backup";
import { EditorToolbar } from "./EditorToolbar";
import { EditorSidebar } from "./EditorSidebar";
import { LivePreview } from "./LivePreview";
import { BackupRecoveryDialog } from "./BackupRecoveryDialog";
import type { EditorStoreApi } from "@/store";
import type { BackupEntry } from "@/lib/backup";
import type { Page } from "@/types";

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
}

export function EditorLayout({ storeApi }: EditorLayoutProps) {
  const { isFullScreenPreview, toggleFullScreenPreview, setActiveSectionId, activeSectionId } =
    useUIStore();

  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [sidebarSize] = useState<number>(getInitialSidebarSize);
  const [focusSectionId, setFocusSectionId] = useState<string | null>(null);
  const [editorLanguage, setEditorLanguage] = useState<string>("en");
  const [isPublishing, setIsPublishing] = useState(false);
  const [lastBackupTime, setLastBackupTime] = useState<Date | null>(null);
  const [recoverableBackup, setRecoverableBackup] = useState<BackupEntry | null>(null);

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

  const handleUndo = useCallback(() => {
    storeApi.temporal.getState().undo();
  }, [storeApi]);

  const handleRedo = useCallback(() => {
    storeApi.temporal.getState().redo();
  }, [storeApi]);

  // Escape exits fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullScreenPreview) {
        toggleFullScreenPreview();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => { window.removeEventListener("keydown", handleKeyDown); };
  }, [isFullScreenPreview, toggleFullScreenPreview]);

  // Backup recovery: check once when page loads
  useEffect(() => {
    if (!page?.id) return;
    const backup = getLatestBackup(page.id);
    if (backup && isBackupNewer(backup, page.updated_at ?? null)) {
      setRecoverableBackup(backup);
    }
  }, [page?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-backup every 60 s when dirty
  useEffect(() => {
    if (!page?.id || !page.sections) return;
    const interval = setInterval(() => {
      if (storeApi.getState().saveStatus === "dirty") {
        const result = saveBackup(page.id, page.sections ?? []);
        if (result) setLastBackupTime(new Date(result.timestamp));
      }
    }, 60_000);
    return () => { clearInterval(interval); };
  }, [page?.id, page?.sections, storeApi]);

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

  const handleSave = useCallback(async () => {
    storeApi.getState().markSaving();
    try {
      // Actual persistence logic will be wired by the page component (Phase 7).
      // For now, optimistically mark saved.
      await Promise.resolve();
      storeApi.getState().markSaved();
    } catch {
      storeApi.getState().markError();
    }
  }, [storeApi]);

  const handlePublish = useCallback(async () => {
    setIsPublishing(true);
    try {
      // GitHub publish logic wired in Phase 7.
      await Promise.resolve();
    } finally {
      setIsPublishing(false);
    }
  }, []);

  const handleRestoreBackup = useCallback(() => {
    if (!recoverableBackup) return;
    storeApi.getState().setPage({
      ...(page ?? ({} as Page)),
      sections: recoverableBackup.sections,
    });
    setRecoverableBackup(null);
  }, [recoverableBackup, page, storeApi]);

  const handleDiscardBackup = useCallback(() => {
    setRecoverableBackup(null);
  }, []);

  const sidebarProps = {
    page,
    storeApi,
    focusSectionId,
    onFocusHandled: handleFocusHandled,
    editorLanguage,
  };

  return (
    <div data-editor className="h-screen flex flex-col bg-background overflow-hidden">
      <EditorToolbar
        pageTitle={page?.title ?? ""}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        lastBackupTime={lastBackupTime}
        isPublishing={isPublishing}
        canUndo={canUndo}
        canRedo={canRedo}
        historyCount={historyCount}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={() => { void handleSave(); }}
        onPublish={() => { void handlePublish(); }}
      />

      {/* Mobile sidebar trigger */}
      <div className="lg:hidden px-3 py-2 border-b bg-card flex items-center gap-2 shrink-0">
        <Sheet open={mobileEditorOpen} onOpenChange={setMobileEditorOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon" className="shrink-0">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-full sm:w-[400px] p-0">
            <EditorSidebar {...sidebarProps} />
          </SheetContent>
        </Sheet>
        <span className="text-sm text-muted-foreground truncate">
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
              <LivePreview
                key={page?.id}
                page={page}
                activeSectionId={activeSectionId}
                onSectionClick={handlePreviewSectionClick}
              />
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>

        {/* Mobile: preview only (sidebar is in Sheet above) */}
        <div className="lg:hidden flex-1 h-full">
          <LivePreview
            key={page?.id}
            page={page}
            activeSectionId={activeSectionId}
            onSectionClick={handlePreviewSectionClick}
          />
        </div>
      </div>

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
        <div className="fixed inset-0 z-50 bg-background animate-in fade-in duration-200">
          <div className="fixed top-4 right-4 z-[9999]">
            <Button
              variant="outline"
              size="icon"
              onClick={toggleFullScreenPreview}
              className="shadow-lg hover:shadow-xl bg-white/90 backdrop-blur"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <LivePreview key={page?.id} page={page} activeSectionId={null} isFullScreen />
        </div>
      )}

      {/* Language switcher placeholder — Phase 9 will wire this */}
      <input
        type="hidden"
        aria-hidden="true"
        value={editorLanguage}
        onChange={(e) => { setEditorLanguage(e.target.value); }}
      />
    </div>
  );
}
