/**
 * @file EditorLayout.tsx
 * @description Root editor layout — toolbar, resizable sidebar/preview panels
 * (desktop) or preview + docked bottom-sheet sidebar (below lg), fullscreen
 * preview overlay, discard-unsynced dialog.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { useStore } from "zustand";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useUIStore, useChromeThemeStore } from "@/store";
import { SaveRecovery } from "./SaveRecovery";
import { useEditorPublish } from "@/hooks/editor/use-editor-publish";
import { useBeforeUnload } from "@/hooks/editor/use-before-unload";
import { useKeyboardShortcuts } from "@/hooks/editor/use-keyboard-shortcuts";
import { EditorToolbar } from "./EditorToolbar";
import { EditorSidebar } from "./EditorSidebar";
import { EditorErrorBoundary } from "./EditorErrorBoundary";
import { LivePreview } from "./LivePreview";
import { EditorStatusBar } from "./EditorStatusBar";
import { DiscardChangesDialog } from "./DiscardChangesDialog";
import { useDiscardEscapeHatch } from "./useDiscardEscapeHatch";
import { AddSectionDialog } from "./AddSectionDialog";
import { MobileEditorSheet } from "./MobileEditorSheet";
import { useMediaQuery, EDITOR_DESKTOP_QUERY, EDITOR_PHONE_QUERY } from "@/hooks/editor/use-media-query";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { EditorI18nProvider } from "@/i18n/EditorI18nProvider";
import type { EditorStore, EditorStoreApi } from "@/store";
import type {
  CollabConnection,
  CollabStatus,
  PresenceUser,
  SaveHealth,
  StaleDraftRecovery,
} from "@/store/editor-store.shared";
import { enabledPlugins } from "@shared/app-plugins";
import type { Section, SectionType } from "@/types";
import type { PageSummary } from "@/lib/supabase/queries";
import { readStorageString, writeStorageString } from "@/lib/storage";

// Sidebar sizing constants
const SIDEBAR_WIDTH_KEY = "editorSidebarWidth";
const DEFAULT_SIDEBAR_SIZE = 25;
const MIN_SIDEBAR_SIZE = 15;
const MAX_SIDEBAR_SIZE = 50;

// Module-level selectors: a selector must return a stable value for an unchanged
// store, so they can never be inline arrow functions that allocate.
/** Select the page currently being edited. */
const selectPage = (s: EditorStore) => s.page;
/** Count the undo stack (drives `canUndo` and the history badge). */
const selectPastCount = (t: { pastStates: unknown[] }) => t.pastStates.length;
/** Count the redo stack (drives `canRedo`). */
const selectFutureCount = (t: { futureStates: unknown[] }) => t.futureStates.length;

function getInitialSidebarSize(): number {
  const saved = readStorageString(SIDEBAR_WIDTH_KEY);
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
  /**
   * A page switch is in flight (a page has already loaded once). Keeps the chrome
   * mounted and overlays the content area with a loading state instead of the
   * full-screen loader — so switching pages feels instant rather than a reload.
   */
  isSwitchingPage?: boolean;
}

export function EditorLayout({ storeApi, pages, onSelectPage, onCreatePage, isSwitchingPage = false }: EditorLayoutProps) {
  const { t } = useTranslation("editor");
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

  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  // One layout at a time: below lg the desktop panels used to stay mounted (just
  // CSS-hidden), doubling the sidebar and the preview iframe on phones. jsdom has
  // no matchMedia, so tests get the desktop layout (fallback true).
  const isDesktop = useMediaQuery(EDITOR_DESKTOP_QUERY, true);
  const isPhone = useMediaQuery(EDITOR_PHONE_QUERY, false);
  const mobileAreaRef = useRef<HTMLDivElement>(null);
  const [sheetDragging, setSheetDragging] = useState(false);
  const [sidebarSize] = useState<number>(getInitialSidebarSize);
  const [focusSectionId, setFocusSectionId] = useState<string | null>(null);
  // Pending "+"-gap insertion: which section to insert after, plus any envelope
  // overrides (e.g. sub-page child linkage). null = picker dialog closed.
  const [addGap, setAddGap] = useState<{
    afterSectionId: string;
    overrides?: Partial<Section>;
  } | null>(null);

  const { handlePublish, isPublishing, isMonitoringPaused, exportError, checkAgain } = useEditorPublish(storeApi);

  // Subscribe to the editor store through zustand's useStore (useSyncExternalStore
  // under the hood), so React owns the subscription: no mount-vs-subscribe gap and
  // no extra render pass per state field.
  const page = useStore(storeApi, selectPage);

  // Drive the passive sync indicator from the store's `.collab` slice (the doc syncs
  // continuously; nothing to save by hand). The collab store is stable per mount.
  const collabStore = storeApi.collab;
  const [collabStatus, setCollabStatus] = useState<CollabStatus>(() => collabStore.getState().status);
  // Server-side durability health (C4e): "error" when the collab server's last
  // persist/projection to Supabase failed, so the indicator warns instead of
  // showing a false "Synced".
  const [saveHealth, setSaveHealth] = useState<SaveHealth>(() => collabStore.getState().saveHealth);
  // Live socket state + unsynced-edit count (C4f): drive the mid-session
  // "Offline — reconnecting" / "Saving…" cues.
  const [connection, setConnection] = useState<CollabConnection>(() => collabStore.getState().connection);
  const [pendingChanges, setPendingChanges] = useState<number>(() => collabStore.getState().pendingChanges);
  const [staleDraft, setStaleDraft] = useState<StaleDraftRecovery | null>(() => collabStore.getState().staleDraft);
  useEffect(() => {
    const s0 = collabStore.getState();
    setCollabStatus(s0.status);
    setSaveHealth(s0.saveHealth);
    setConnection(s0.connection);
    setPendingChanges(s0.pendingChanges);
    setStaleDraft(s0.staleDraft);
    return collabStore.subscribe((s) => {
      setCollabStatus(s.status);
      setSaveHealth(s.saveHealth);
      setConnection(s.connection);
      setPendingChanges(s.pendingChanges);
      setStaleDraft(s.staleDraft);
    });
  }, [collabStore]);

  // Collaborator presence (C4d): the OTHER users on this page, driven by the
  // same `.collab` slice.
  const [presence, setPresence] = useState<PresenceUser[]>(() => collabStore.getState().presence);
  useEffect(() => {
    setPresence(collabStore.getState().presence);
    return collabStore.subscribe((s) => { setPresence(s.presence); });
  }, [collabStore]);

  // Escape hatch for a wedged save (C4e): when the server has been failing to
  // persist for >60s the bad local edits are trapped in the offline cache with
  // no way out, so offer a discard-and-reload banner (gated by a confirmation).
  const showDiscardEscapeHatch = useDiscardEscapeHatch(saveHealth);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  // Reflect the page being edited in the browser tab title. Falls back to the
  // branded default when no page is loaded yet. Restores the default on unmount
  // (e.g. when navigating away from the editor).
  useEffect(() => {
    const pageTitle = page?.title?.trim();
    document.title = pageTitle
      ? t("Editing: {{pageTitle}} — Social Dance Central", { pageTitle })
      : t("Social Dance Central - Website Builder");
    return () => {
      document.title = t("Social Dance Central - Website Builder");
    };
  }, [page?.title, t]);

  // Undo/redo counts from the store's `.temporal` façade (a zustand store of its own
  // mirroring the Y.UndoManager stacks).
  const historyCount = useStore(storeApi.temporal, selectPastCount);
  const futureCount = useStore(storeApi.temporal, selectFutureCount);
  const canUndo = historyCount > 0;
  const canRedo = futureCount > 0;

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
      writeStorageString(SIDEBAR_WIDTH_KEY, String(newSize));
    }
  };
  /* v8 ignore end */

  const handlePreviewSectionClick = useCallback((sectionId: string) => {
    setActiveSectionId(sectionId);
    setFocusSectionId(sectionId);
    if (!isDesktop) {
      setMobileEditorOpen(true);
    }
  }, [setActiveSectionId, isDesktop]);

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

  // Prevent tab close while local edits have not synced to the collab server yet
  useBeforeUnload(storeApi);

  // Keyboard shortcuts: Ctrl+Z undo, Ctrl+Shift+Z redo, Escape exit fullscreen, and
  // Ctrl+S swallowed (the doc syncs continuously, so there is nothing to save).
  useKeyboardShortcuts(storeApi);

  const sidebarProps = {
    page,
    storeApi,
    focusSectionId,
    onFocusHandled: handleFocusHandled,
    onPublish: () => { void handlePublish(); },
    isPublishing,
  };

  return (
    <EditorLanguageProvider
      key={page?.id ?? "new"}
      defaultLanguage={page?.default_language ?? "en"}
    >
      <EditorI18nProvider>
      <div
        data-editor
        // The editor chrome is translated by our own i18n layer (react-i18next, see
        // src/i18n) — the user picks the language explicitly. `translate="no"`
        // stays to block BROWSER auto-translate (Chrome "Translate this page"),
        // which mangles the tool: the brand becomes "Centro de baile social",
        // Save → "Ahorrar" (save money, not "Guardar"), Owner → "DUEÑO". Our
        // runtime string swap is unaffected by it. The preview iframe is a
        // separate document and is unaffected either way.
        translate="no"
        className={cn(
          "h-screen flex flex-col bg-background overflow-hidden",
          isDarkChrome && "dark",
        )}
      >
      {isMonitoringPaused && (
        <div role="status" className="flex items-center gap-3 border-b bg-muted px-4 py-2 text-sm">
          <span>{exportError ?? t("Publish monitoring paused.")}</span>
          <Button variant="outline" size="sm" onClick={checkAgain}>{t("Check again")}</Button>
        </div>
      )}
      {staleDraft && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-chrome-warn bg-chrome-surface-2 px-4 py-2 text-sm text-chrome-ink-2">
          <span>{t("An offline draft from an older editing session is available for recovery.")}</span>
          <Button variant="outline" size="sm" onClick={staleDraft.download}>
            {t("Download draft")}
          </Button>
          <Button variant="ghost" size="sm" onClick={staleDraft.discard}>
            {t("Dismiss")}
          </Button>
        </div>
      )}
      {showDiscardEscapeHatch && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-chrome-danger bg-chrome-surface-2 px-4 py-2 text-sm text-chrome-danger">
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          <span>{t("Your recent changes couldn't be saved after repeated attempts.")}</span>
          <Button variant="destructive" size="sm" onClick={() => { setDiscardDialogOpen(true); }}>
            {t("Discard changes & reload")}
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
        collabStatus={collabStatus}
        saveHealth={saveHealth}
        connection={connection}
        pendingChanges={pendingChanges}
        presence={presence}
        isPublishing={isPublishing}
        canUndo={canUndo}
        canRedo={canRedo}
        historyCount={historyCount}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onPublish={() => { void handlePublish(); }}
        {...(!isDesktop && {
          editorPanelOpen: mobileEditorOpen,
          onToggleEditorPanel: () => { setMobileEditorOpen((o) => !o); },
        })}
      />

      {/* Main content area */}
      <div className="relative flex flex-1 overflow-hidden min-h-0">
        {isSwitchingPage && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-40 flex items-center justify-center bg-background/70 backdrop-blur-sm"
          >
            <div className="flex items-center gap-3 text-sm text-chrome-ink-3">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>{t("Loading page…")}</span>
            </div>
          </div>
        )}
        {isDesktop ? (
          /* Desktop: resizable panels */
          <div className="flex h-full w-full">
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
                <EditorErrorBoundary variant="region" label="preview">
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
        ) : (
          /* Below lg: the preview on top and, when open, the sidebar in a bottom
             sheet docked under it (toggled by the toolbar's panel button), so the
             live preview stays visible while you edit. */
          <div ref={mobileAreaRef} className="flex h-full min-h-0 w-full flex-col">
            <div className="relative min-h-0 flex-1">
              <EditorErrorBoundary variant="region" label="preview">
                <LivePreview
                  key={page?.id}
                  page={page}
                  compact={isPhone}
                  activeSectionId={activeSectionId}
                  onSectionClick={handlePreviewSectionClick}
                  onAddSectionAfter={handleAddSectionAfter}
                  onCardSpanChange={handleCardSpanChange}
                />
              </EditorErrorBoundary>
              {/* While the sheet is dragged, shield the iframe so it can't swallow
                  the pointer stream. */}
              {sheetDragging && <div aria-hidden className="absolute inset-0 z-20 cursor-row-resize" />}
            </div>
            {mobileEditorOpen && (
              <MobileEditorSheet
                containerRef={mobileAreaRef}
                onClose={() => { setMobileEditorOpen(false); }}
                onDraggingChange={setSheetDragging}
              >
                <EditorSidebar
                  {...sidebarProps}
                  tabRowEnd={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="mx-1 h-11 w-11 shrink-0"
                      aria-label={t("Close editor panel")}
                      onClick={() => { setMobileEditorOpen(false); }}
                    >
                      <X className="h-5 w-5" />
                    </Button>
                  }
                />
              </MobileEditorSheet>
            )}
          </div>
        )}
      </div>

      {/* Bottom status bar (desktop) */}
      <EditorStatusBar
        syncStatus={collabStatus}
        saveHealth={saveHealth}
        connection={connection}
        pendingChanges={pendingChanges}
      />

      {/* Section-type picker for the preview "+" gaps */}
      <AddSectionDialog
        open={addGap !== null}
        onOpenChange={(v) => { if (!v) setAddGap(null); }}
        onAdd={handleGapAdd}
        appMode={page?.app_mode === true}
        plugins={page ? enabledPlugins(page) : undefined}
      />

      {/* Discard-unsynced-changes escape hatch (confirmation for the banner) */}
      <DiscardChangesDialog
        open={discardDialogOpen}
        onOpenChange={setDiscardDialogOpen}
        onConfirm={() => { void collabStore.getState().discardUnsyncedChanges(); }}
      />

      {/* Fullscreen preview overlay */}
      {isFullScreenPreview && (
        <div className="fixed inset-0 z-50 bg-chrome-bg animate-in fade-in duration-200">
          <div className="fixed top-4 right-4 z-[9999]">
            <Button
              variant="outline"
              size="icon"
              onClick={toggleFullScreenPreview}
              aria-label={t("Exit full-screen preview")}
              className="bg-chrome-surface shadow-chrome-2 hover:shadow-chrome-2"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <EditorErrorBoundary variant="region" label="preview">
            <LivePreview key={page?.id} page={page} activeSectionId={null} isFullScreen />
          </EditorErrorBoundary>
        </div>
      )}
      </div>
      </EditorI18nProvider>
    </EditorLanguageProvider>
  );
}
