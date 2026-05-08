import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase/externalClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { LogOut, Save, Globe, Menu, Undo2, Redo2, Loader2, Maximize2, X, Sparkles } from "lucide-react";
import { SDCLoader } from "@/components/ui/sdc-loader";
import { EditorSidebar } from "./EditorSidebar";
import { LivePreview } from "./LivePreview";
import { BackupIndicator } from "./BackupIndicator";
import { BackupRecoveryDialog } from "./BackupRecoveryDialog";
import { PageSelector } from "./PageSelector";
import { useAutoBackup, useBackupRecovery } from "@/hooks/editor/useAutoBackup";
import { useUndoRedo } from "@/hooks/editor/useUndoRedo";
import { usePageCRUD } from "@/hooks/editor/usePageCRUD";
import { useGitHubPublish } from "@/hooks/editor/useGitHubPublish";
import { useAdmin } from "@/contexts/AdminContext";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { Page, Section } from "@/types/page";

// Sidebar resizing constants
const SIDEBAR_WIDTH_KEY = "editorSidebarWidth";
const DEFAULT_SIDEBAR_SIZE = 25; // percentage
const MIN_SIDEBAR_SIZE = 15;    // ~260px minimum
const MAX_SIDEBAR_SIZE = 50;    // ~870px maximum for detailed editing

const getInitialSidebarSize = (): number => {
  try {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    if (saved) {
      const parsed = parseFloat(saved);
      if (!isNaN(parsed) && parsed >= MIN_SIDEBAR_SIZE && parsed <= MAX_SIDEBAR_SIZE) {
        return parsed;
      }
    }
  } catch {
    // localStorage unavailable
  }
  return DEFAULT_SIDEBAR_SIZE;
};

interface EditorLayoutProps {
  userId: string;
}

export const EditorLayout = ({ userId }: EditorLayoutProps) => {
  const navigate = useNavigate();
  const { isAdmin } = useAdmin();
  
  const [page, setPageInternal] = useState<Page | null>(null);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<number | null>(null);
  const [focusSectionId, setFocusSectionId] = useState<number | null>(null);
  const [sidebarSize] = useState<number>(getInitialSidebarSize);
  const [isFullScreenPreview, setIsFullScreenPreview] = useState(false);
  const [previewSlug, setPreviewSlug] = useState<string | null>(null);

  // Escape key handler for full-screen preview
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullScreenPreview) {
        setIsFullScreenPreview(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullScreenPreview]);

  /* v8 ignore start — onLayout callback from ResizablePanelGroup cannot be triggered in jsdom */
  const handleSidebarResize = (sizes: number[]) => {
    const newSize = sizes[0];
    if (newSize >= MIN_SIDEBAR_SIZE && newSize <= MAX_SIDEBAR_SIZE) {
      try {
        localStorage.setItem(SIDEBAR_WIDTH_KEY, String(newSize));
      } catch {
        // localStorage unavailable
      }
    }
  };
  /* v8 ignore end */
  
  const {
    setPage,
    setPageFromServer,
    undo,
    redo,
    canUndo,
    canRedo,
    historyIndex,
    hasUnsavedChanges,
    resetHistory,
  } = useUndoRedo(setPageInternal);

  // Auto-backup functionality
  const { lastBackupTime, isBackingUp, triggerBackup } = useAutoBackup(
    page?.sections as Section[] | undefined,
    page?.id,
    { enabled: !!page?.id }
  );

  // Backup recovery check
  const { hasRecoverableBackup, recoverableBackup, dismissRecovery } = useBackupRecovery(
    page?.id,
    page?.updated_at || null,
    page?.sections as Section[] | undefined
  );

  const {
    isLoading,
    isSaving,
    setIsSaving,
    savePage,
    loadPageById: loadPageByIdInternal,
    handleRestoreBackup,
    handleDiscardBackup,
  } = usePageCRUD({
    userId,
    setPage,
    setPageFromServer,
    page,
    recoverableBackup,
    dismissRecovery,
  });

  // Wrap loadPageById to reset all editor state when switching pages
  const loadPageById = async (pageId: string): Promise<boolean> => {
    resetHistory();
    setPreviewSlug(null);
    setActiveSectionId(null);
    setFocusSectionId(null);
    setIsFullScreenPreview(false);
    return loadPageByIdInternal(pageId);
  };

  const {
    isPublishingToGitHub,
    publishChanges,
  } = useGitHubPublish({
    page,
    setPage,
    setIsSaving,
  });

  // Handle section click from preview - focus in sidebar and navigate preview if needed
  const handlePreviewSectionClick = useCallback((sectionId: number) => {
    setFocusSectionId(sectionId);
    setActiveSectionId(sectionId);

    // If the section lives on a separate page, navigate the preview there
    const sections = page?.sections as Section[] | undefined;
    if (sections) {
      const section = sections.find(s => s.id === sectionId);
      if (section?.page_slug && (
        section.navigation_mode === "page" ||
        (section.navigation_mode === "hidden" && section.hidden_location === "page")
      )) {
        setPreviewSlug(section.page_slug);
      }
    }

    // Only open the sidebar sheet on mobile (< lg breakpoint)
    if (window.innerWidth < 1024) {
      setMobileEditorOpen(true);
    }
  }, [page?.sections]);

  const handleFocusHandled = useCallback(() => {
    setFocusSectionId(null);
  }, []);

  const handleLogout = () => {
    // Navigate immediately for instant feedback
    navigate("/sign-in");
    // Sign out in background - don't wait for it
    supabase.auth.signOut().catch(console.error);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <SDCLoader size="lg" showText />
      </div>
    );
  }

  const defaultLanguage = page?.default_language || "en";

  return (
    <EditorLanguageProvider defaultLanguage={defaultLanguage}>
      <div data-editor className="h-screen flex flex-col bg-background overflow-hidden">
        {/* Top Bar */}
        <header className="border-b bg-card px-3 sm:px-6 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            {/* Mobile Editor Toggle */}
            <Sheet open={mobileEditorOpen} onOpenChange={setMobileEditorOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="lg:hidden shrink-0">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-full sm:w-[400px] p-0">
                <EditorSidebar
                  page={page}
                  setPage={setPage}
                  onExpandedSectionChange={setActiveSectionId}
                  isAdmin={isAdmin}
                  focusSectionId={focusSectionId}
                  onFocusHandled={handleFocusHandled}
                  onNavigateToPage={setPreviewSlug}
                />
              </SheetContent>
            </Sheet>
            
            <div className="hidden sm:flex items-center gap-2">
              <img 
                src="/branding/sdc-symbol.png" 
                alt="Social Dance Central" 
                className="h-5 w-5 shrink-0"
              />
              <span className="font-heading font-bold tracking-tight text-foreground hidden md:inline">
                Social Dance Central
              </span>
            </div>
            <div className="hidden sm:block h-6 w-px bg-border shrink-0" />
            <PageSelector
              currentPageId={page?.id}
              currentPageTitle={page?.title || "Untitled"}
              userId={userId}
              onPageSelect={loadPageById}
              hasUnsavedChanges={hasUnsavedChanges}
            />
            {/* Role badge now handled by PageSelector */}
          </div>
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <div className="flex items-center gap-1">
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={undo} 
                disabled={!canUndo}
                title="Undo (Ctrl+Z)"
                className="h-8 sm:h-9 px-2"
              >
                <Undo2 className="h-4 w-4" />
              </Button>
              {historyIndex > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5 text-xs font-normal">
                  {historyIndex}
                </Badge>
              )}
            </div>
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={redo} 
              disabled={!canRedo}
              title="Redo (Ctrl+Shift+Z)"
              className="h-8 sm:h-9 px-2"
            >
              <Redo2 className="h-4 w-4" />
            </Button>
            <div className="hidden sm:block h-6 w-px bg-border shrink-0" />
            <BackupIndicator
              isBackingUp={isBackingUp}
              lastBackupTime={lastBackupTime}
              className="hidden md:flex"
            />
            <div className="hidden md:block h-6 w-px bg-border shrink-0" />
            <Button variant="outline" size="sm" onClick={() => { savePage().then(triggerBackup); }} disabled={isSaving} className="h-8 sm:h-9 px-2 sm:px-3">
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span className="ml-1 sm:ml-2 hidden sm:inline">Save</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsFullScreenPreview(true)}
              className="h-8 sm:h-9 px-2 sm:px-3"
              title="Full-screen preview (Esc to exit)"
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
            <Button variant="default" size="sm" onClick={publishChanges} disabled={isSaving || isPublishingToGitHub} className="h-8 sm:h-9 px-2 sm:px-3">
              {isPublishingToGitHub ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Globe className="h-4 w-4" />
              )}
              <span className="ml-1 sm:ml-2 hidden md:inline">Publish Changes</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open('https://aihelper.socialdancecentral.com/', '_blank', 'noopener,noreferrer')}
              className="h-8 sm:h-9 px-2 sm:px-3 gap-1 group"
            >
              <Sparkles className="h-4 w-4 group-hover:rotate-12 transition-transform" />
              <span className="hidden md:inline">AI Assistant</span>
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 sm:h-9 px-2">
                  <LogOut className="h-4 w-4" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Log out?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Make sure you've saved your changes before logging out.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleLogout}>Log out</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </header>

        {/* Main Content */}
        <div className="flex flex-1 overflow-hidden min-h-0">
          {/* Desktop: Resizable panels */}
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
                <EditorSidebar
                  page={page}
                  setPage={setPage}
                  onExpandedSectionChange={setActiveSectionId}
                  isAdmin={isAdmin}
                  focusSectionId={focusSectionId}
                  onFocusHandled={handleFocusHandled}
                  onNavigateToPage={setPreviewSlug}
                />
              </ResizablePanel>
              
              <ResizableHandle withHandle />
              
              <ResizablePanel 
                defaultSize={100 - sidebarSize}
                className="h-full min-w-0 overflow-hidden"
              >
                <ErrorBoundary fallbackMessage="Preview failed to load">
                  <LivePreview
                    key={page?.id}
                    page={page}
                    activeSectionId={activeSectionId}
                    onSectionClick={handlePreviewSectionClick}
                    previewSlug={previewSlug}
                    onPreviewSlugChange={setPreviewSlug}
                  />
                </ErrorBoundary>
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>

          {/* Mobile: Preview only (sidebar in Sheet) */}
          <div className="lg:hidden flex-1 h-full">
            <ErrorBoundary fallbackMessage="Preview failed to load">
              <LivePreview
                key={page?.id}
                page={page}
                activeSectionId={activeSectionId}
                onSectionClick={handlePreviewSectionClick}
                previewSlug={previewSlug}
                onPreviewSlugChange={setPreviewSlug}
              />
            </ErrorBoundary>
          </div>
        </div>

        {/* Backup Recovery Dialog */}
        <BackupRecoveryDialog
          open={hasRecoverableBackup}
          backup={recoverableBackup}
          currentSections={page?.sections as Section[] | undefined}
          onRestore={handleRestoreBackup}
          onDiscard={handleDiscardBackup}
        />

        {/* Full-screen preview overlay */}
        {isFullScreenPreview && (
          <div className="fixed inset-0 z-50 bg-background animate-in fade-in duration-200">
            <div className="fixed top-4 right-4 z-[9999]">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setIsFullScreenPreview(false)}
                className="shadow-lg hover:shadow-xl bg-white/90 backdrop-blur"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <ErrorBoundary fallbackMessage="Preview failed to load">
              <LivePreview key={page?.id} page={page} activeSectionId={null} isFullScreen />
            </ErrorBoundary>
          </div>
        )}
      </div>
    </EditorLanguageProvider>
  );
};
