/**
 * @file EditorSidebar.tsx
 * @description Editor sidebar tabs. The "Personalise" tab groups the page-level
 * branding controls (Hero, Call to Action, Social Links, Footer Links, Footer
 * Information); other tabs cover Pages, Sections, Blog, Design, Analytics,
 * Settings, and an admin-only Advanced panel.
 */

import { useRef, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useUIStore } from "@/store";
import { useAuthStore } from "@/store";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { LanguageSelectorInline } from "./panels/LanguageSelectorInline";
import { BlogPanel } from "./panels/BlogPanel";
import { SettingsPanel } from "./panels/SettingsPanel";
import { AdvancedPanel } from "./panels/AdvancedPanel";
import { ContentPanel } from "./panels/ContentPanel";
import { CTAPanel } from "./panels/CTAPanel";
import { SocialLinksEditor } from "./panels/SocialLinksEditor";
import { FooterLinksEditor } from "./panels/FooterLinksEditor";
import { FooterInfoEditor } from "./panels/FooterInfoEditor";
import { SectionsPanel } from "./panels/SectionsPanel";
import { PagesPanel } from "./panels/PagesPanel";
import { DesignPanel } from "./panels/DesignPanel";
import { SEOPanel } from "./panels/SEOPanel";
import { PanelErrorBoundary } from "./PanelErrorBoundary";
import { PanelDivisionHeading } from "./shared/PanelSection";
import { LayoutTemplate, MousePointerClick, Share2, PanelBottom, Palette } from "lucide-react";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface EditorSidebarProps {
  page: Page | null;
  /** Store API for dispatching page updates */
  storeApi: EditorStoreApi;
  /** When set, switches to Sections tab and scrolls to the section card */
  focusSectionId?: string | null;
  /** Callback after focus has been handled */
  onFocusHandled?: () => void;
}

const TABS = [
  { value: "content", label: "Personalise" },
  { value: "pages", label: "Pages" },
  { value: "sections", label: "Sections" },
  { value: "blog", label: "Blog" },
  { value: "design", label: "Branding" },
  { value: "analytics", label: "Analytics" },
  { value: "settings", label: "Settings" },
] as const;

function PlaceholderPanel({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
      <p className="text-muted-foreground font-medium">{name} panel</p>
      <p className="text-xs text-muted-foreground/60">No page loaded</p>
    </div>
  );
}

export function EditorSidebar({
  page,
  storeApi,
  focusSectionId,
  onFocusHandled,
}: EditorSidebarProps) {
  const { activeTab, setActiveTab } = useUIStore();
  const { isAdmin } = useAuthStore();
  const { currentLanguage, isDefaultLanguage } = useEditorLanguage();
  const viewportRef = useRef<HTMLDivElement>(null);

  const updatePage = (updates: Partial<Page>) => {
    storeApi.getState().updatePage(updates);
  };

  const currentLang = getLanguageByCode(currentLanguage);

  // Handle focus request: switch to Sections tab and scroll to the section card
  useEffect(() => {
    if (focusSectionId == null) return;

    setActiveTab("sections");

    /* v8 ignore start */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const card = viewportRef.current?.querySelector(
          `[data-section-id="${focusSectionId}"]`,
        );
        if (card) {
          card.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        onFocusHandled?.();
      });
    });
    /* v8 ignore end */
  }, [focusSectionId, onFocusHandled, setActiveTab]);

  return (
    <div className="w-full h-full border-r bg-card flex flex-col min-w-0 max-w-full overflow-x-hidden">
      {/* Language indicator bar — always visible so the active editing language is clear */}
      {currentLang && (
        <div
          className={`shrink-0 px-4 py-2 border-b flex items-center justify-between ${
            isDefaultLanguage ? "bg-muted/50" : "bg-primary/10"
          }`}
        >
          <span className="text-sm flex items-center gap-2">
            <LanguageFlag language={currentLang} className="text-lg" />
            <span>
              Editing in <strong>{currentLang.nativeName}</strong>
            </span>
          </span>
          <Badge variant={isDefaultLanguage ? "secondary" : "outline"} className="text-xs">
            {isDefaultLanguage ? "Default" : "Translation"}
          </Badge>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="flex-1 flex flex-col min-h-0"
      >
        {/* Tab list — horizontally scrollable for narrow sidebars */}
        <div className="shrink-0 border-b">
          <div className="w-full overflow-x-auto overflow-y-hidden pretty-scrollbar">
            <TabsList variant="line" className="w-max min-w-full justify-start p-0">
              {TABS.map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="px-3 py-3 text-xs sm:text-sm font-medium data-active:text-primary after:bg-primary"
                >
                  {tab.label}
                </TabsTrigger>
              ))}
              {isAdmin && (
                <TabsTrigger
                  value="advanced"
                  className="px-3 py-3 text-xs sm:text-sm font-medium data-active:text-primary after:bg-primary"
                >
                  Advanced
                </TabsTrigger>
              )}
            </TabsList>
          </div>
        </div>

        <ScrollArea className="flex-1 h-0" viewportRef={viewportRef}>
          <TabsContent value="content" className="m-0 p-4 sm:p-6">
            <PanelErrorBoundary>
              {page ? (
                <div className="space-y-6">
                  <LanguageSelectorInline page={page} storeApi={storeApi} />
                  <div className="space-y-3">
                    <PanelDivisionHeading icon={LayoutTemplate} title="Main Hero Section" />
                    <Card size="sm" className="px-3">
                      <ContentPanel page={page} storeApi={storeApi} />
                    </Card>
                  </div>
                  <div className="space-y-3">
                    <PanelDivisionHeading icon={MousePointerClick} title="Call to Action" />
                    <Card size="sm" className="px-3">
                      <CTAPanel page={page} storeApi={storeApi} />
                    </Card>
                  </div>
                  <div className="space-y-3">
                    <PanelDivisionHeading icon={Share2} title="Social Links" />
                    <SocialLinksEditor page={page} storeApi={storeApi} />
                  </div>
                  <div className="space-y-4">
                    <PanelDivisionHeading icon={PanelBottom} title="Footer" />
                    <FooterLinksEditor page={page} storeApi={storeApi} />
                    <FooterInfoEditor page={page} updatePage={updatePage} />
                  </div>
                </div>
              ) : (
                <PlaceholderPanel name="Personalise" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="pages" className="m-0 p-4 sm:p-6">
            <PanelErrorBoundary>
              {page ? (
                <PagesPanel storeApi={storeApi} pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Pages" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="sections" className="m-0 p-4 sm:p-6">
            <PanelErrorBoundary>
              {page ? (
                <SectionsPanel storeApi={storeApi} pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Sections" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="blog" className="m-0 p-4 sm:p-6">
            <PanelErrorBoundary>
              {page ? (
                <BlogPanel pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Blog" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="design" className="m-0 p-4 sm:p-6">
            <PanelErrorBoundary>
              {page ? (
                <div className="space-y-3">
                  <PanelDivisionHeading icon={Palette} title="Branding" />
                  <Card size="sm" className="px-3">
                    <DesignPanel page={page} storeApi={storeApi} />
                  </Card>
                </div>
              ) : (
                <PlaceholderPanel name="Branding" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="analytics" className="m-0 p-4 sm:p-6">
            <PanelErrorBoundary>
              {page ? (
                <SEOPanel page={page} updatePage={updatePage} />
              ) : (
                <PlaceholderPanel name="Analytics" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="settings" className="m-0 p-4 sm:p-6">
            <PanelErrorBoundary>
              {page ? (
                <SettingsPanel page={page} updatePage={updatePage} />
              ) : (
                <PlaceholderPanel name="Settings" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          {isAdmin && (
            <TabsContent value="advanced" className="m-0 p-4 sm:p-6">
              <PanelErrorBoundary>
                {page ? (
                  <AdvancedPanel page={page} updatePage={updatePage} storeApi={storeApi} />
                ) : (
                  <PlaceholderPanel name="Advanced" />
                )}
              </PanelErrorBoundary>
            </TabsContent>
          )}
        </ScrollArea>
      </Tabs>
    </div>
  );
}
