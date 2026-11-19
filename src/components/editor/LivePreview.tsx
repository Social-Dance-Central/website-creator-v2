/**
 * @file LivePreview.tsx
 * @description Live preview panel — viewport switcher, language selector,
 * renders PublicLanding / SectionPagePreview inside PreviewIframe.
 */

import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/query-client";
import { editorQueryKey } from "@/lib/editor/server-state";
import { fetchBlogPosts } from "@/lib/supabase/queries";
import { BlogPostsProvider } from "@/components/public/blog/BlogPostsContext";
import { AuthorScriptsProvider, type AuthorScriptsPolicy } from "@/components/public/AuthorScriptsContext";
import { PublicLanding } from "@/components/public/PublicLanding";
import { SectionPagePreview } from "@/components/public/SectionPagePreview";
import { PreviewIframe } from "@/components/editor/PreviewIframe";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Focus, Globe, Laptop, Smartphone, Tablet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUIStore } from "@/store";
import { getLanguageByCode } from "@/lib/public/languages";
import { googleFontsHref, themeFontsToLoad } from "@/lib/public/google-fonts";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page, Section } from "@/types";
import type { PreviewSize } from "./PreviewIframe";

interface LivePreviewProps {
  page: Page | null;
  activeSectionId?: string | null;
  isFullScreen?: boolean;
  onSectionClick?: (sectionId: string) => void;
  onAddSectionAfter?: (afterSectionId: string, overrides?: Partial<Section>) => void;
  onCardSpanChange?: (sectionId: string, span: 1 | 2) => void;
  /**
   * Phone layout: no browser-chrome frame and no padding, so the site fills the
   * screen; the preview is the phone viewport, so the device switcher goes, and
   * the language / "Scroll to" / "Back to main" controls float as small pills
   * over the preview's bottom corners (only while they apply).
   */
  compact?: boolean;
}

const NEXT_SIZE: Record<PreviewSize, PreviewSize> = {
  desktop: "mobile",
  mobile: "tablet",
  tablet: "desktop",
};

const SIZE_LABEL: Record<PreviewSize, string> = {
  desktop: "Desktop — click for mobile",
  mobile: "Mobile — click for tablet",
  tablet: "Tablet — click for desktop",
};

const SIZE_ICON: Record<PreviewSize, typeof Laptop> = {
  desktop: Laptop,
  mobile: Smartphone,
  tablet: Tablet,
};

export function LivePreview({
  page,
  activeSectionId,
  isFullScreen,
  onSectionClick,
  onAddSectionAfter,
  onCardSpanChange,
  compact = false,
}: LivePreviewProps) {
  const { t } = useTranslation("editor");
  const { previewSlug, setPreviewSlug } = useUIStore();
  const { data: blogPosts = [], isError: blogLoadFailed } = useQuery({
    queryKey: editorQueryKey("blog", page?.id ?? ""),
    queryFn: () => fetchBlogPosts(page?.id ?? ""),
    enabled: !!page?.id,
    staleTime: 30_000,
  }, queryClient);
  // Preview language is the editor's active language (single source of truth);
  // the toolbar Select below is a synced override that drives the same state.
  const { currentLanguage: previewLanguage, setLanguage: setPreviewLanguage } =
    useEditorLanguage();
  const [chosenSize, setPreviewSize] = useState<PreviewSize>("desktop");
  const [previewBlogSlug, setPreviewBlogSlug] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // App mode sites are phone apps: the preview is locked to the mobile viewport
  // (incl. fullscreen) and the device switcher is replaced by a static badge.
  // The user's last chosen size is kept and comes back if app mode is turned off.
  const appMode = page?.app_mode === true;
  const previewSize: PreviewSize = appMode || compact ? "mobile" : chosenSize;

  const PreviewSizeIcon = SIZE_ICON[previewSize];
  const previewSizeLabel = t(SIZE_LABEL[previewSize]);
  const appModeLabel = t("App mode — phone preview only");
  const previewFontsHref = googleFontsHref(themeFontsToLoad(page?.font_heading, page?.font_body));
  // SECURITY (R3-H1): the preview iframe is same-origin with the editor (React
  // portals into it), so page-author Script/Shortcode code must never run here —
  // it would act with the session of whoever opens the page. The policy is inert
  // by default; this only supplies the placeholder's translated copy.
  const authorScripts = useMemo<AuthorScriptsPolicy>(() => ({
    run: false,
    labels: {
      title: t("Custom code is paused here"),
      description: t("For security, scripts in this block never run inside the editor. They run on the published site."),
      showSandbox: t("Preview in a sandbox"),
      hideSandbox: t("Hide sandbox preview"),
      sandboxNote: t("Sandboxed preview: the code runs isolated from the editor, so widgets that need cookies or storage may not load here."),
      sandboxFrameTitle: t("Sandboxed script preview"),
    },
  }), [t]);

  // Address shown in the preview's browser-chrome bar (mirrors the mock).
  const previewPath = previewSlug
    ? `/${previewSlug}`
    : previewBlogSlug
      ? `/blog/${previewBlogSlug}`
      : "/";
  const previewHost = page?.slug ? page.slug : "your-site";

  const handleBlogNavigate = useCallback((slug: string) => {
    setPreviewBlogSlug(slug);
  }, []);

  const handleSectionClick = useCallback(
    (sectionId: string) => {
      onSectionClick?.(sectionId);
    },
    [onSectionClick],
  );

  const activeSection: Section | null = activeSectionId
    ? (page?.sections?.find((s) => s.id === activeSectionId) ?? null)
    : null;

  const enabledLanguages = page?.enabled_languages ?? ["en"];
  const hasMultipleLanguages = enabledLanguages.length > 1;

  const scrollToSection = useCallback(() => {
    if (!activeSectionId) return;
    // The previewed page lives inside the iframe's own document — the parent
    // `document` never has a `section-*` element, so a fallback lookup there was
    // dead code. Guarded with `?.` throughout so a not-yet-loaded/absent iframe
    // document is a no-op rather than a throw.
    const doc = iframeRef.current?.contentDocument;
    const target = doc?.getElementById(`section-${activeSectionId}`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeSectionId]);

  // Switching the previewed page resets the preview scroll to the top (the hero),
  // mirroring a real page load. `behavior: "instant"` overrides the global
  // `html { scroll-behavior: smooth }` so it snaps to the top instead of animating.
  // Runs as a layout effect so it lands before any section-scroll a navigation may
  // schedule (goToSection's rAF for a deep link) — so an explicit section target
  // still wins.
  useLayoutEffect(() => {
    // Guard against a cross-origin SecurityError thrown when a nested embed has a
    // different-origin document in context (Sentry WEBSITECREATOR-WWW-A): optional
    // chaining does not catch a throw on property access, and resetting scroll is
    // cosmetic, so swallow it rather than escalate to the preview error boundary.
    try {
      iframeRef.current?.contentWindow?.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    } catch { /* cross-origin frame: ignore */ }
  }, [previewSlug, previewBlogSlug]);

  // Selecting a section in the editor moves the preview to it. Keyed on the active
  // section ONLY (not previewSlug) so a plain page navigation — going home, clicking
  // a nav link — lands on the new page's top and stays there, instead of chasing
  // the still-selected section. A cross-page selection changes activeSectionId too,
  // so it still re-fires; the delay lets the new page render before we look it up.
  useEffect(() => {
    if (!activeSectionId) return;
    const timer = setTimeout(scrollToSection, 160);
    return () => { clearTimeout(timer); };
  }, [activeSectionId, scrollToSection]);


  // Preview controls, shared by the browser-chrome bar and the phone pills.
  const languageControl = hasMultipleLanguages ? (
    <Select value={previewLanguage} onValueChange={(v) => { setPreviewLanguage(v ?? ""); }}>
      <SelectTrigger className="w-[132px] h-7 text-xs bg-background rounded-full">
        <Globe className="h-3 w-3 mr-1 shrink-0" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {enabledLanguages.map((lang: string) => (
          <SelectItem key={lang} value={lang}>
            <span className="flex items-center gap-1.5">
              <LanguageFlag language={getLanguageByCode(lang)} />
              <span>
                {getLanguageByCode(lang)?.nativeName ?? lang.toUpperCase()}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  ) : null;
  const scrollToControl = activeSection && !previewSlug && !previewBlogSlug ? (
    <Button
      size="sm"
      variant="outline"
      onClick={scrollToSection}
      className="h-7 text-xs rounded-full animate-in fade-in slide-in-from-right-2 duration-200"
    >
      <Focus className="h-3 w-3 mr-1" />
      {t("Scroll to: {{label}}", { label: activeSection.label || t("Section") })}
    </Button>
  ) : null;
  const backControl = previewBlogSlug ? (
    <Button
      size="sm"
      variant="outline"
      onClick={() => { setPreviewBlogSlug(null); }}
      className="h-7 text-xs rounded-full"
    >
      <ArrowLeft className="h-3 w-3 mr-1" /> {t("Back to main")}
    </Button>
  ) : previewSlug && !previewBlogSlug ? (
    <Button
      size="sm"
      variant="outline"
      onClick={() => { setPreviewSlug(null); }}
      className="h-7 text-xs rounded-full"
    >
      <ArrowLeft className="h-3 w-3 mr-1" /> {t("Back to main")}
    </Button>
  ) : null;

  if (!page) {
    return (
      <div className="flex-1 flex items-center justify-center bg-muted/20">
        <p className="text-muted-foreground">{t("Loading preview...")}</p>
      </div>
    );
  }

  return (
    <div
      className={`flex-1 bg-chrome-bg flex flex-col h-full min-h-0 overflow-hidden ${isFullScreen ? "h-screen" : ""}`}
    >
      <div
        className={`relative flex-1 min-h-0 flex ${isFullScreen ? "h-full" : compact ? "h-0" : "h-0 p-3 sm:p-4"}`}
      >
        {compact && !isFullScreen && (languageControl || scrollToControl || backControl) && (
          // Phone: the frame's controls float over the preview's bottom corners,
          // lifted clear of the site's own floating controls (language switcher
          // bottom-left, floating CTA bottom-right, both within ~64px of the
          // bottom); the top is where the site's sticky navbar + menu live.
          // pointer-events only on the pills, so the rest of the strip still
          // reaches the site underneath.
          <div
            data-preview-pills
            className="pointer-events-none absolute inset-x-2 bottom-20 z-10 flex items-end justify-between gap-2 [&>*]:pointer-events-auto [&_button]:bg-card/95 [&_button]:shadow-md [&_button]:backdrop-blur-sm"
          >
            <div className="flex min-w-0">{backControl}</div>
            <div className="flex min-w-0 flex-wrap justify-end gap-2">
              {languageControl}
              {scrollToControl}
            </div>
          </div>
        )}
        {/* Framed artboard */}
        <div
          className={`flex-1 min-h-0 flex flex-col overflow-hidden ${isFullScreen ? "" : compact ? "bg-background" : "rounded-lg shadow-2xl ring-1 ring-border bg-background"}`}
        >
          {/* Browser-chrome header — device switcher, traffic-light dots, address
              bar and language / navigation controls. */}
          {!isFullScreen && !compact && (
            <div className="flex items-center gap-2 border-b bg-card px-3 py-1.5 shrink-0">
              {appMode ? (
                <span
                  data-app-mode-badge
                  title={appModeLabel}
                  className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-chrome-accent-bg px-2 text-[11px] font-semibold text-chrome-accent"
                >
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("App")}
                  <span className="sr-only">{appModeLabel}</span>
                </span>
              ) : (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 shrink-0 rounded-full text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
                  title={previewSizeLabel}
                  aria-label={previewSizeLabel}
                  onClick={() => { setPreviewSize(NEXT_SIZE[previewSize]); }}
                >
                  <PreviewSizeIcon className="h-4 w-4" />
                </Button>
              )}
              <div className="flex gap-1.5 shrink-0">
                <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
              </div>
              <div className="min-w-0 flex-1 truncate rounded-md bg-muted px-2.5 py-1 text-center text-[11px] text-muted-foreground">
                {previewHost}
                {previewPath}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {languageControl}
                {scrollToControl}
                {backControl}
              </div>
            </div>
          )}
          <div className="flex-1 min-h-0 flex overflow-hidden">
          <PreviewIframe size={previewSize} iframeRef={iframeRef}>
            <div
              data-page-preview
              className="min-h-screen"
              style={{ isolation: "isolate" }}
            >
              {/* The site's brand fonts, loaded INSIDE the preview iframe (the
                  published site injects the same stylesheet via useThemeFonts, which
                  is disabled in preview so it can't touch the editor's <head>). */}
              {previewFontsHref && <link rel="stylesheet" href={previewFontsHref} data-preview-fonts />}
              <AuthorScriptsProvider value={authorScripts}>
                <BlogPostsProvider value={blogPosts}>
                  {blogLoadFailed && <p role="status">{t("Could not load blog posts. Please refresh to try again.")}</p>}
                  {previewSlug ? (
                    <SectionPagePreview
                      page={page}
                      slug={previewSlug}
                      isPreview={true}
                      previewLanguage={previewLanguage}
                      onPreviewLanguageChange={setPreviewLanguage}
                      onPreviewNavigate={setPreviewSlug}
                      onSectionClick={onSectionClick ? handleSectionClick : undefined}
                      onAddSectionAfter={onAddSectionAfter}
                      onCardSpanChange={onCardSpanChange}
                      onBlogNavigate={handleBlogNavigate}
                    />
                  ) : (
                    <PublicLanding
                      page={page}
                      isPreview={true}
                      previewLanguage={previewLanguage}
                      onPreviewLanguageChange={setPreviewLanguage}
                      onPreviewNavigate={setPreviewSlug}
                      onSectionClick={onSectionClick ? handleSectionClick : undefined}
                      onAddSectionAfter={onAddSectionAfter}
                      onCardSpanChange={onCardSpanChange}
                      onBlogNavigate={handleBlogNavigate}
                    />
                  )}
                </BlogPostsProvider>
              </AuthorScriptsProvider>
            </div>
          </PreviewIframe>
          </div>
        </div>
      </div>
    </div>
  );
}
