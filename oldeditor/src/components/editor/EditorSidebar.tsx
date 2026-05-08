import { useState, useRef, useLayoutEffect, useCallback, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { ContentEditor } from "./panels/ContentEditor";
import { SectionsEditor } from "./panels/sections";
import { SettingsEditor } from "./panels/SettingsEditor";
import { AdvancedSettingsEditor } from "./panels/AdvancedSettingsEditor";
import { DesignPanel } from "./panels/DesignPanel";
import { BlogEditor } from "./panels/BlogEditor";
import { SEOSettingsPanel } from "./panels/seo/SEOSettingsPanel";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { Badge } from "@/components/ui/badge";

import type { Page } from "@/types/page";

interface EditorSidebarProps {
  page: Page;
  setPage: (pageOrUpdater: Page | ((prev: Page) => Page)) => void;
  onExpandedSectionChange?: (sectionId: number | null) => void;
  isAdmin?: boolean;
  /** When set, switches to Sections tab, expands this section, and scrolls to it */
  focusSectionId?: number | null;
  /** Callback after focus has been handled */
  onFocusHandled?: () => void;
  /** Navigate the live preview to a specific page slug */
  onNavigateToPage?: (slug: string) => void;
}

export const EditorSidebar = ({ page, setPage, onExpandedSectionChange, isAdmin, focusSectionId, onFocusHandled, onNavigateToPage }: EditorSidebarProps) => {
  const [activeTab, setActiveTab] = useState("content");
  const { currentLanguage, isDefaultLanguage } = useEditorLanguage();
  const currentLang = getLanguageByCode(currentLanguage);
  const enabledLanguages = page?.enabled_languages || ["en"];
  const _hasMultipleLanguages = enabledLanguages.length > 1;
  void _hasMultipleLanguages;

  // Scroll preservation refs (scoped to Sections panel)
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollPositionRef = useRef<number>(0);
  const shouldRestoreScrollRef = useRef<boolean>(false);
  const updateCounterRef = useRef<number>(0);
  const [updateCounter, setUpdateCounter] = useState(0);
  
  // Wrapped setPage for Sections panel only - supports functional updates
  const setPageWithScrollPreservation = useCallback(
    (pageOrUpdater: Page | ((prev: Page) => Page)) => {
      const viewport = viewportRef.current;
      if (viewport) {
        scrollPositionRef.current = viewport.scrollTop;
        shouldRestoreScrollRef.current = true;
      }
      updateCounterRef.current += 1;
      setUpdateCounter(updateCounterRef.current);

      // Use React's functional setter pattern for fresh state
      if (typeof pageOrUpdater === "function") {
        setPage(prev => pageOrUpdater(prev));
      } else {
        setPage(pageOrUpdater);
      }
    },
    [setPage]
  );

  // Restore scroll position after render with double-rAF and clamping
  useLayoutEffect(() => {
    if (shouldRestoreScrollRef.current && viewportRef.current) {
      const saved = scrollPositionRef.current;

      // Double rAF ensures Radix/React finish layout before we restore
      /* v8 ignore start — nested rAF callbacks are not executed in jsdom */
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // Use fresh viewport reference inside rAF
          const vp = viewportRef.current;
          if (!vp) return; // Guard against unmount

          // Clamp to valid scroll range (max clamped to non-negative)
          const max = Math.max(0, vp.scrollHeight - vp.clientHeight);
          vp.scrollTop = Math.max(0, Math.min(saved, max));

          // Force browser repaint to prevent blank screen
          void vp.offsetHeight;

          // Chrome GPU repaint safeguard
          vp.style.transform = "translateZ(0)";
          requestAnimationFrame(() => {
            if (viewportRef.current) viewportRef.current.style.transform = "";
          });

          // Only reset flag after restoration is complete
      shouldRestoreScrollRef.current = false;
        });
      });
      /* v8 ignore end */
    }
  }, [updateCounter]);

  // Handle focus request from preview click - SCROLL ONLY, no expansion changes
  useEffect(() => {
    if (focusSectionId != null) {
      // 1. Switch to sections tab
      setActiveTab("sections");
      
      // 2. Scroll to the section card after render (no expansion change)
      /* v8 ignore start — nested rAF callbacks are not executed in jsdom */
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const card = viewportRef.current?.querySelector(
            `[data-section-id="${focusSectionId}"]`
          );
          if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          // 3. Clear the focus request
          onFocusHandled?.();
        });
      });
      /* v8 ignore end */
    }
  }, [focusSectionId, onFocusHandled]);

  return (
    <div className="w-full h-full border-r bg-card flex flex-col min-w-0 max-w-full overflow-x-hidden">
      {/* Language indicator bar - shows when editing non-default language */}
      {!isDefaultLanguage && (
        <div className="shrink-0 px-4 py-2 bg-primary/10 border-b flex items-center justify-between">
          <span className="text-sm flex items-center gap-2">
            <LanguageFlag language={currentLang} className="text-lg" />
            <span>Editing in <strong>{currentLang?.nativeName}</strong></span>
          </span>
          <Badge variant="outline" className="text-xs">Translation</Badge>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
        <div className="shrink-0 border-b">
          <div className="w-full overflow-x-auto overflow-y-hidden">
            <TabsList className="w-max min-w-full justify-start rounded-none bg-transparent p-0">
              <TabsTrigger value="content" className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm">
                Content
              </TabsTrigger>
              <TabsTrigger value="sections" className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm">
                Sections
              </TabsTrigger>
              <TabsTrigger value="blog" className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm">
                Blog
              </TabsTrigger>
              <TabsTrigger value="design" className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm">
                Design
              </TabsTrigger>
              <TabsTrigger value="analytics" className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm">
                Analytics
              </TabsTrigger>
              <TabsTrigger value="settings" className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm">
                Settings
              </TabsTrigger>
              {isAdmin && (
                <TabsTrigger value="advanced" className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm">
                  Advanced
                </TabsTrigger>
              )}
            </TabsList>
          </div>
        </div>
        
        <ScrollArea className="flex-1 h-0" viewportRef={viewportRef}>
          <TabsContent value="content" className="m-0 p-4 sm:p-6">
            <ErrorBoundary fallbackMessage="Content editor failed to load">
              <ContentEditor page={page} setPage={setPage} />
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="sections" className="m-0 p-4 sm:p-6" forceMount={activeTab === "sections" ? undefined : true} style={activeTab !== "sections" ? { display: "none" } : undefined}>
            <ErrorBoundary fallbackMessage="Sections editor failed to load">
              <SectionsEditor
                page={page}
                setPage={setPageWithScrollPreservation}
                onExpandedSectionChange={onExpandedSectionChange}
                onNavigateToPage={onNavigateToPage}
                focusSectionId={focusSectionId}
              />
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="blog" className="m-0 p-4 sm:p-6">
            <ErrorBoundary fallbackMessage="Blog editor failed to load">
              {page?.id ? (
                <BlogEditor pageId={page.id} themeTextColor={page.color_text} themeBackground={page.color_background} themeCardBackground={page.color_card_background} />
              ) : (
                <p className="text-muted-foreground">Save your page first to add blog posts.</p>
              )}
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="design" className="m-0 p-4 sm:p-6">
            <ErrorBoundary fallbackMessage="Design editor failed to load">
              <DesignPanel page={page} setPage={setPage} />
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="analytics" className="m-0 p-4 sm:p-6">
            <ErrorBoundary fallbackMessage="Analytics settings failed to load">
              <SEOSettingsPanel page={page} setPage={setPage} />
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="settings" className="m-0 p-4 sm:p-6">
            <ErrorBoundary fallbackMessage="Settings editor failed to load">
              <SettingsEditor page={page} setPage={setPage} />
            </ErrorBoundary>
          </TabsContent>
          {isAdmin && (
            <TabsContent value="advanced" className="m-0 p-4 sm:p-6">
              <ErrorBoundary fallbackMessage="Advanced settings failed to load">
                <AdvancedSettingsEditor page={page} setPage={setPage} />
              </ErrorBoundary>
            </TabsContent>
          )}
        </ScrollArea>
      </Tabs>
    </div>
  );
};
