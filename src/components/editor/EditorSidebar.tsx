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
import { useUIStore } from "@/store";
import { useAuthStore } from "@/store";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { LanguageSelectorInline } from "./panels/LanguageSelectorInline";
import { BlogPanel } from "./panels/BlogPanel";
import { SettingsPanel } from "./panels/SettingsPanel";
import { AdvancedPanel } from "./panels/AdvancedPanel";
import {
  HeroMainFields,
  HeroLayoutFields,
  HeroMediaFields,
  HeroEffectsFields,
} from "./panels/ContentPanel";
import { CTAPanel } from "./panels/CTAPanel";
import { SocialLinksEditor } from "./panels/SocialLinksEditor";
import { FooterLinksEditor } from "./panels/FooterLinksEditor";
import { FooterInfoEditor } from "./panels/FooterInfoEditor";
import { SectionsPanel } from "./panels/SectionsPanel";
import { PagesPanel } from "./panels/PagesPanel";
import { DesignPanel } from "./panels/DesignPanel";
import { SEOPanel } from "./panels/SEOPanel";
import { PanelErrorBoundary } from "./PanelErrorBoundary";
import { EmptyState } from "./shared/PanelSection";
import { PanelList } from "./shared/PanelList";
import { PanelGroup } from "./shared/PanelGroup";
import {
  LayoutTemplate,
  Rows3,
  Image as ImageIcon,
  Sparkles,
  MousePointerClick,
  Share2,
  PanelBottom,
} from "lucide-react";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Personalise-tab group summaries (computed inline; presentation-only) ───────

const HERO_LAYOUT_LABELS: Record<string, string> = {
  centered: "Centered",
  split: "Split",
  left: "Left",
  right: "Right",
  stacked: "Stacked",
  minimal: "Minimal",
};
const HERO_HEIGHT_LABELS: Record<string, string> = {
  full: "Full",
  large: "Large",
  medium: "Medium",
  small: "Compact",
};

function heroDisplaySummary(page: Page): string {
  const parts: string[] = [];
  if (page.show_hero_logo ?? false) parts.push("Logo");
  if (page.show_hero_title ?? true) parts.push("Title");
  if (page.show_hero_tagline ?? true) parts.push("Tagline");
  if (page.show_hero_location ?? true) parts.push("Location");
  if (page.show_hero_dates ?? true) parts.push("Dates");
  if (page.show_hero_scroll_indicator ?? true) parts.push("Scroll arrow");
  return parts.length > 0 ? parts.join(" · ") : "Nothing shown";
}

function heroLayoutSummary(page: Page): string {
  const layout = HERO_LAYOUT_LABELS[page.hero_layout ?? "centered"] ?? "Centered";
  const height = HERO_HEIGHT_LABELS[page.hero_height ?? "full"] ?? "Full";
  return `${layout} · ${height}`;
}

function heroMediaSummary(page: Page): string {
  const type = page.hero_background_type ?? "image";
  if (type === "video") return page.hero_video ? "Video" : "None";
  return page.hero_image ? "Image" : "None";
}

function heroEffectsSummary(page: Page): string {
  return (page.hero_shadow_enabled ?? true) ? "Bottom shadow" : "None";
}

function ctaSummary(page: Page): string {
  let count = 0;
  if (page.show_hero_buttons !== false) count += 1;
  if (page.show_bottom_cta !== false) count += 1;
  if (page.show_floating_cta === true) count += 1;
  return count === 0 ? "None" : `${count.toString()} button${count === 1 ? "" : "s"}`;
}

function socialSummary(page: Page): string {
  const n = page.social_links?.length ?? 0;
  return n === 0 ? "None" : `${n.toString()} link${n === 1 ? "" : "s"}`;
}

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
    <EmptyState
      title="No page loaded"
      description={`Select or create a page to edit its ${name.toLowerCase()}.`}
    />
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
            isDefaultLanguage ? "bg-muted/50" : "bg-chrome-accent/10"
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
        {/* Tab list — horizontally scrollable for narrow sidebars. The ACTIVE
            tab's moving underline indicator is the brand gradient, thick enough
            to read as a colour bar (not a hairline). */}
        <div className="shrink-0 border-b border-chrome-line">
          <div className="w-full overflow-x-auto overflow-y-hidden pretty-scrollbar">
            <TabsList variant="line" className="w-max min-w-full justify-start p-0">
              {TABS.map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="relative px-3 py-3 text-xs sm:text-sm font-medium data-active:font-semibold data-active:text-chrome-accent"
                >
                  {tab.label}
                  {activeTab === tab.value && (
                    // Moving active-tab indicator: the brand gradient as a real
                    // 4px bar (the .chrome-mark utility paints the gradient).
                    <span
                      aria-hidden
                      className="chrome-mark pointer-events-none absolute inset-x-2 bottom-0 h-1 rounded-full"
                    />
                  )}
                </TabsTrigger>
              ))}
              {isAdmin && (
                <>
                  {/* Divider marks Advanced as a separate, admin-only surface. */}
                  <span
                    aria-hidden
                    className="mx-1 my-2 w-px shrink-0 self-center bg-chrome-line"
                  />
                  <TabsTrigger
                    value="advanced"
                    className="relative flex items-center gap-1.5 px-3 py-3 text-xs sm:text-sm font-medium data-active:font-semibold data-active:text-chrome-accent"
                  >
                    Advanced
                    <span
                      aria-hidden
                      className="rounded bg-chrome-surface-3 px-1 py-0.5 text-[9px] font-bold tracking-wide text-chrome-ink-3 uppercase"
                    >
                      Admin
                    </span>
                    {activeTab === "advanced" && (
                      <span
                        aria-hidden
                        className="chrome-mark pointer-events-none absolute inset-x-2 bottom-0 h-1 rounded-full"
                      />
                    )}
                  </TabsTrigger>
                </>
              )}
            </TabsList>
          </div>
        </div>

        <ScrollArea className="flex-1 h-0" viewportRef={viewportRef}>
          <TabsContent value="content" className="m-0 px-3 py-4">
            <PanelErrorBoundary>
              {page ? (
                <div className="space-y-4">
                  <LanguageSelectorInline page={page} storeApi={storeApi} />
                  <PanelList scope="personalise">
                    <PanelGroup
                      title="Main hero section"
                      summary={heroDisplaySummary(page)}
                      icon={LayoutTemplate}
                    >
                      <HeroMainFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup
                      title="Layout & height"
                      summary={heroLayoutSummary(page)}
                      icon={Rows3}
                    >
                      <HeroLayoutFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup
                      title="Hero media"
                      summary={heroMediaSummary(page)}
                      icon={ImageIcon}
                    >
                      <HeroMediaFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup
                      title="Hero effects"
                      summary={heroEffectsSummary(page)}
                      icon={Sparkles}
                    >
                      <HeroEffectsFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup
                      title="Call to action"
                      summary={ctaSummary(page)}
                      icon={MousePointerClick}
                    >
                      <CTAPanel page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup
                      title="Social links"
                      summary={socialSummary(page)}
                      icon={Share2}
                    >
                      <SocialLinksEditor page={page} storeApi={storeApi} hideHeading />
                    </PanelGroup>
                    <PanelGroup title="Footer" summary="Links + info" icon={PanelBottom}>
                      <FooterLinksEditor page={page} storeApi={storeApi} hideHeading />
                      <FooterInfoEditor page={page} updatePage={updatePage} hideHeading />
                    </PanelGroup>
                  </PanelList>
                </div>
              ) : (
                <PlaceholderPanel name="Personalise" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="pages" className="m-0 px-3 py-4">
            <PanelErrorBoundary>
              {page ? (
                <PagesPanel storeApi={storeApi} pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Pages" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="sections" className="m-0 px-3 py-4">
            <PanelErrorBoundary>
              {page ? (
                <SectionsPanel storeApi={storeApi} pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Sections" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="blog" className="m-0 px-3 py-4">
            <PanelErrorBoundary>
              {page ? (
                <BlogPanel pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Blog" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="design" className="m-0 px-3 py-4">
            <PanelErrorBoundary>
              {page ? (
                <DesignPanel page={page} storeApi={storeApi} />
              ) : (
                <PlaceholderPanel name="Branding" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="analytics" className="m-0 px-3 py-4">
            <PanelErrorBoundary>
              {page ? (
                <SEOPanel page={page} updatePage={updatePage} />
              ) : (
                <PlaceholderPanel name="Analytics" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="settings" className="m-0 px-3 py-4">
            <PanelErrorBoundary>
              {page ? (
                <SettingsPanel page={page} updatePage={updatePage} />
              ) : (
                <PlaceholderPanel name="Settings" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          {isAdmin && (
            <TabsContent value="advanced" className="m-0 px-3 py-4">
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
