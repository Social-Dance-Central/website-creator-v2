/**
 * @file EditorSidebar.tsx
 * @description Editor sidebar tabs. The "Personalise" tab groups the page-level
 * branding controls (Hero, Call to Action, Social Links, Footer Links, Footer
 * Information); other tabs cover Pages, Sections, Blog, Design, Analytics,
 * Settings, and an admin-only Advanced panel.
 */

import { useRef, useEffect, Suspense, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { i18nextEditor } from "@/i18n/i18n";
import { pluralize } from "@/lib/editor/format";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useUIStore } from "@/store";
import { EDITOR_ADMIN_TAB, editorTabsFor, resolveEditorTab } from "@/constants/editor-tabs";
import { useAuthStore } from "@/store";
import { EditorLanguageChip } from "./shared/EditorLanguageChip";
import { BlogPanel } from "./panels/BlogPanel";
import { SchedulePanel } from "./panels/schedule/SchedulePanel";
import { lazyWithReload } from "@/lib/lazy-with-reload";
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

// App-mode only and rarely opened: its own chunk keeps it out of every editor load.
const NotificationsPanel = lazyWithReload(() =>
  import("./panels/notifications/NotificationsPanel").then((m) => ({ default: m.NotificationsPanel })),
);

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
  if (page.show_hero_logo ?? false) parts.push(i18nextEditor.t("Logo"));
  if (page.show_hero_title ?? true) parts.push(i18nextEditor.t("Title"));
  if (page.show_hero_tagline ?? true) parts.push(i18nextEditor.t("Tagline"));
  if (page.show_hero_location ?? true) parts.push(i18nextEditor.t("Location"));
  if (page.show_hero_dates ?? true) parts.push(i18nextEditor.t("Dates"));
  if (page.show_hero_scroll_indicator ?? true) parts.push(i18nextEditor.t("Scroll arrow"));
  return parts.length > 0 ? parts.join(" · ") : i18nextEditor.t("Nothing shown");
}

function heroLayoutSummary(page: Page): string {
  const layout = i18nextEditor.t(HERO_LAYOUT_LABELS[page.hero_layout ?? "centered"] ?? "Centered");
  const height = i18nextEditor.t(HERO_HEIGHT_LABELS[page.hero_height ?? "full"] ?? "Full");
  return `${layout} · ${height}`;
}

function heroMediaSummary(page: Page): string {
  // Hero effects merged into Hero media — the summary carries both (e.g.
  // "Image · 0px blur"), per the control-set decision.
  const type = page.hero_background_type ?? "image";
  if (type === "carousel") {
    const images = (page.hero_slides ?? []).filter((slide) => slide.image.trim() !== "").length;
    return i18nextEditor.t("Carousel · {{n}} images", { n: images });
  }
  const base = type === "video"
    ? (page.hero_video ? i18nextEditor.t("Video") : i18nextEditor.t("None"))
    : (page.hero_image ? i18nextEditor.t("Image") : i18nextEditor.t("None"));
  return i18nextEditor.t("{{base}} · {{blur}}px blur", { base, blur: page.hero_blur ?? 0 });
}

// TODO(i18n): plural — pluralize() output ("N button(s)" / "None") not yet localized
function ctaSummary(page: Page): string {
  let count = 0;
  if (page.show_hero_buttons !== false) count += 1;
  if (page.show_bottom_cta !== false) count += 1;
  if (page.show_floating_cta === true) count += 1;
  return pluralize(count, "button", { zero: "None" });
}

// TODO(i18n): plural — pluralize() output ("N link(s)" / "None") not yet localized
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
  /** The toolbar's Publish, for panels that end in it (Analytics → Search & AI visibility). */
  onPublish: () => void;
  isPublishing: boolean;
  /**
   * Rendered at the end of the tab row, outside the scrolling strip: the phone
   * drawer puts its close button here so it never sits on top of a tab.
   */
  tabRowEnd?: ReactNode;
}

function PlaceholderPanel({ name }: { name: string }) {
  const { t } = useTranslation("editor");
  return (
    <EmptyState
      title={t("No page loaded")}
      description={t("Select or create a page to edit its {{name}}.", { name: name.toLowerCase() })}
    />
  );
}

/** While a lazy panel's chunk loads: a pulse, not "No page loaded" (the page IS loaded). */
function LoadingPanel() {
  const { t } = useTranslation("editor");
  return (
    <div role="status" aria-label={t("Loading…")} className="py-6 animate-pulse bg-chrome-surface-2 rounded-lg" />
  );
}

export function EditorSidebar({
  page,
  storeApi,
  focusSectionId,
  onFocusHandled,
  onPublish,
  isPublishing,
  tabRowEnd,
}: EditorSidebarProps) {
  const { t } = useTranslation("editor");
  const { activeTab: storedTab, setActiveTab } = useUIStore();
  const { isAdmin } = useAuthStore();
  const viewportRef = useRef<HTMLDivElement>(null);
  const tabStripRef = useRef<HTMLDivElement>(null);
  // App-mode sites swap the Blog tab for the Schedule tab; a persisted tab that
  // this site doesn't show is mapped onto its counterpart.
  const appMode = page?.app_mode === true;
  const tabs = editorTabsFor(appMode);
  const activeTab = resolveEditorTab(storedTab, appMode);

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

  // Keep the active tab visible in the scrolling strip (a narrow sidebar or a
  // deep link can select a tab that sits past the edge). Scrolls the strip only,
  // never the page: scrollIntoView would also move vertical ancestors.
  useEffect(() => {
    const strip = tabStripRef.current;
    const tab = strip?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!strip || !tab) return;
    const left = tab.offsetLeft;
    const right = left + tab.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left;
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
  }, [activeTab]);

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
          <div className="flex items-center">
          <div ref={tabStripRef} className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden pretty-scrollbar">
            <TabsList variant="line" className="w-max min-w-full justify-start p-0">
              {tabs.map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="px-3 py-3 pointer-coarse:min-h-11 text-xs sm:text-sm font-medium data-active:font-semibold data-active:text-chrome-accent data-active:after:opacity-0"
                >
                  {t(tab.label)}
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
                    className="px-3 py-3 pointer-coarse:min-h-11 text-xs sm:text-sm font-medium data-active:font-semibold data-active:text-chrome-accent data-active:after:opacity-0"
                  >
                    {t(EDITOR_ADMIN_TAB.label)}
                  </TabsTrigger>
                </>
              )}
            </TabsList>
          </div>
          {tabRowEnd}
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
                    <PanelGroup id="main-hero-section"
                      title={t("Main hero section")}
                      summary={heroDisplaySummary(page)}
                      icon={LayoutTemplate}
                    >
                      <HeroMainFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup id="main-hero-layout-and-height"
                      title={t("Main hero layout & height")}
                      summary={heroLayoutSummary(page)}
                      icon={Rows3}
                    >
                      <HeroLayoutFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup id="main-hero-media"
                      title={t("Main hero media")}
                      summary={heroMediaSummary(page)}
                      icon={ImageIcon}
                    >
                      <HeroMediaFields page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup id="call-to-action"
                      title={t("Call to action")}
                      summary={ctaSummary(page)}
                      icon={MousePointerClick}
                    >
                      <CTAPanel page={page} storeApi={storeApi} />
                    </PanelGroup>
                    <PanelGroup id="social-links"
                      title={t("Social links")}
                      summary={socialSummary(page)}
                      icon={Share2}
                    >
                      <SocialLinksEditor page={page} storeApi={storeApi} hideHeading />
                    </PanelGroup>
                    <PanelGroup id="footer" title={t("Footer")} summary={t("Info + links")} icon={PanelBottom}>
                      <FooterInfoEditor page={page} updatePage={updatePage} hideHeading />
                      <FooterLinksEditor page={page} storeApi={storeApi} hideHeading />
                    </PanelGroup>
                  </PanelList>
              ) : (
                <PlaceholderPanel name={t("Personalise")} />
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
                <PlaceholderPanel name={t("Pages")} />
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
                <PlaceholderPanel name={t("Sections")} />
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
                <PlaceholderPanel name={t("Blog")} />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="schedule" className="m-0 px-3 py-4">
            {/* App mode only: the festival schedule (days, rooms, categories,
                sessions) stored in the page's Schedule section. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <SchedulePanel page={page} storeApi={storeApi} />
              ) : (
                <PlaceholderPanel name={t("Schedule")} />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="notifications" className="m-0 px-3 py-4">
            {/* App mode only: the Notifications and QR code wristbands plugins, and the
                wristband code lists for the printer (festival project). */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <Suspense fallback={<LoadingPanel />}>
                  <NotificationsPanel page={page} updatePage={updatePage} />
                </Suspense>
              ) : (
                <PlaceholderPanel name={t("Notifications")} />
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
                <PlaceholderPanel name={t("Branding")} />
              )}
            </PanelErrorBoundary>
          </TabsContent>
          <TabsContent value="analytics" className="m-0 px-3 py-4">
            {/* Keyed on the active tab so switching context (which already
                unmounts this TabsContent) also discards any crashed boundary
                state instead of carrying it forward if the panel remounts. */}
            <PanelErrorBoundary key={activeTab}>
              {page ? (
                <SEOPanel
                  page={page}
                  updatePage={updatePage}
                  updateSection={(sectionId, updates) => { storeApi.getState().updateSection(sectionId, updates); }}
                  restoreDraftFields={(edits) => storeApi.getState().restoreDraftFields(edits)}
                  onPublish={onPublish}
                  isPublishing={isPublishing}
                />
              ) : (
                <PlaceholderPanel name={t("Analytics")} />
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
                <PlaceholderPanel name={t("Settings")} />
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
                  <PlaceholderPanel name={t("Advanced")} />
                )}
              </PanelErrorBoundary>
            </TabsContent>
          )}
        </ScrollArea>
      </Tabs>
    </div>
  );
}
