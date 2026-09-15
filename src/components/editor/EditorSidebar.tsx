/**
 * @file EditorSidebar.tsx
 * @description Editor sidebar tabs. The "Personalise" tab groups the page-level
 * branding controls (Hero, Call to Action, Social Links, Footer Links, Footer
 * Information); other tabs cover Pages, Sections, Blog, Design, Analytics,
 * Settings, and an admin-only Advanced panel.
 */

import { useRef, useEffect } from "react";
import { pluralize } from "@/lib/editor/format";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useUIStore } from "@/store";
import { EDITOR_TABS, EDITOR_ADMIN_TAB } from "@/constants/editor-tabs";
import { useAuthStore } from "@/store";
import { EditorLanguageChip } from "./shared/EditorLanguageChip";
import { BlogPanel } from "./panels/BlogPanel";
import { SettingsPanel } from "./panels/SettingsPanel";
import { AdvancedPanel } from "./panels/AdvancedPanel";
import {
  HeroMainFields,
  HeroLayoutFields,
  HeroMediaFields,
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
  MousePointerClick,
  Share2,
  PanelBottom,
} from "lucide-react";
import type { Page } from "@/types";
import type { EditorStoreApi, UpdatePage } from "@/store";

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
  // Hero effects merged into Hero media — the summary carries both (e.g.
  // "Image · 0px blur"), per the control-set decision.
  const type = page.hero_background_type ?? "image";
  const base = type === "video" ? (page.hero_video ? "Video" : "None") : (page.hero_image ? "Image" : "None");
  return `${base} · ${String(page.hero_blur ?? 0)}px blur`;
}

function ctaSummary(page: Page): string {
  let count = 0;
  if (page.show_hero_buttons !== false) count += 1;
  if (page.show_bottom_cta !== false) count += 1;
  if (page.show_floating_cta === true) count += 1;
  return pluralize(count, "button", { zero: "None" });
}

function socialSummary(page: Page): string {
  const n = page.social_links?.length ?? 0;
  return pluralize(n, "link", { zero: "None" });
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
  const viewportRef = useRef<HTMLDivElement>(null);

  // Forwards both patch forms; panels that derive values from the page must use
  // the recipe form so they read-modify-write against the live page, not a
  // render snapshot (see EditorActions.updatePage).
  const updatePage: UpdatePage = (updates) => {
    storeApi.getState().updatePage(updates);
  };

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
    <div className="w-full h-full border-r border-chrome-line bg-chrome-surface flex flex-col min-w-0 max-w-full overflow-x-hidden">
      {/* The editing-language control now rides each translatable tab's filter row
          (board 30a) as an <EditorLanguageChip>, so there is no separate banner. */}
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="flex-1 flex flex-col min-h-0"
      >
        {/* Tab list — horizontally scrollable for narrow sidebars. A full-width
            brand-gradient line runs under the whole strip (rendered below the
            scroll row so the scrollbar can't fragment it). Active tab = accent +
            semibold text. */}
        <div className="shrink-0">
          <div className="w-full overflow-x-auto overflow-y-hidden pretty-scrollbar">
            <TabsList variant="line" className="w-max min-w-full justify-start p-0">
              {EDITOR_TABS.map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="px-3 py-3 text-xs sm:text-sm font-medium data-active:font-semibold data-active:text-chrome-accent data-active:after:opacity-0"
                >
                  {tab.label}
                </TabsTrigger>
              ))}
              {isAdmin && (
                <>
                  {/* Divider marks Admin as a separate, admin-only surface. */}
                  <span
                    aria-hidden
                    className="mx-1 my-2 w-px shrink-0 self-center bg-chrome-line"
                  />
                  <TabsTrigger
                    value={EDITOR_ADMIN_TAB.value}
                    className="px-3 py-3 text-xs sm:text-sm font-medium data-active:font-semibold data-active:text-chrome-accent data-active:after:opacity-0"
                  >
                    {EDITOR_ADMIN_TAB.label}
                  </TabsTrigger>
                </>
              )}
            </TabsList>
          </div>
          <div aria-hidden className="chrome-mark h-1 w-full" />
        </div>

        <ScrollArea className="flex-1 h-0" viewportRef={viewportRef}>
          <TabsContent value="content" className="m-0 px-3 py-4">
            {/* Keyed on the active tab so switching context (which already
                unmounts this TabsContent) also discards any crashed boundary
                state instead of carrying it forward if the panel remounts. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                  <PanelList
                    scope="personalise"
                    language={<EditorLanguageChip page={page} storeApi={storeApi} />}
                  >
                    <PanelGroup
                      title="Main hero section"
                      summary={heroDisplaySummary(page)}
                      icon={LayoutTemplate}
                    >
                      <HeroMainFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup
                      title="Main hero layout & height"
                      summary={heroLayoutSummary(page)}
                      icon={Rows3}
                    >
                      <HeroLayoutFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup
                      title="Main hero media"
                      summary={heroMediaSummary(page)}
                      icon={ImageIcon}
                    >
                      <HeroMediaFields page={page} storeApi={storeApi} />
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
                    <PanelGroup title="Footer" summary="Info + links" icon={PanelBottom}>
                      <FooterInfoEditor page={page} updatePage={updatePage} hideHeading />
                      <FooterLinksEditor page={page} storeApi={storeApi} hideHeading />
                    </PanelGroup>
                  </PanelList>
              ) : (
                <PlaceholderPanel name="Personalise" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="pages" className="m-0 px-3 py-4">
            {/* Keyed on the active tab so switching context (which already
                unmounts this TabsContent) also discards any crashed boundary
                state instead of carrying it forward if the panel remounts. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <PagesPanel storeApi={storeApi} pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Pages" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="sections" className="m-0 px-3 py-4">
            {/* Keyed on the active tab so switching context (which already
                unmounts this TabsContent) also discards any crashed boundary
                state instead of carrying it forward if the panel remounts. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <SectionsPanel storeApi={storeApi} pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Sections" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="blog" className="m-0 px-3 py-4">
            {/* Keyed on the active tab so switching context (which already
                unmounts this TabsContent) also discards any crashed boundary
                state instead of carrying it forward if the panel remounts. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <BlogPanel pageId={page.id} />
              ) : (
                <PlaceholderPanel name="Blog" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="design" className="m-0 px-3 py-4">
            {/* Keyed on the active tab so switching context (which already
                unmounts this TabsContent) also discards any crashed boundary
                state instead of carrying it forward if the panel remounts. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <DesignPanel page={page} storeApi={storeApi} />
              ) : (
                <PlaceholderPanel name="Branding" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="analytics" className="m-0 px-3 py-4">
            {/* Keyed on the active tab so switching context (which already
                unmounts this TabsContent) also discards any crashed boundary
                state instead of carrying it forward if the panel remounts. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <SEOPanel page={page} updatePage={updatePage} />
              ) : (
                <PlaceholderPanel name="Analytics" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="settings" className="m-0 px-3 py-4">
            {/* Keyed on the active tab so switching context (which already
                unmounts this TabsContent) also discards any crashed boundary
                state instead of carrying it forward if the panel remounts. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <SettingsPanel page={page} updatePage={updatePage} />
              ) : (
                <PlaceholderPanel name="Settings" />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          {isAdmin && (
            <TabsContent value={EDITOR_ADMIN_TAB.value} className="m-0 px-3 py-4">
              {/* Keyed on the active tab so switching context (which already
                  unmounts this TabsContent) also discards any crashed boundary
                  state instead of carrying it forward if the panel remounts. */}
              <PanelErrorBoundary key={activeTab}>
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
