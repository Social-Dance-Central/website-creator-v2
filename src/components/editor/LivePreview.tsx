/**
 * @file LivePreview.tsx
 * @description Live preview panel — viewport switcher, language selector,
 * renders PublicLanding / SectionPagePreview inside PreviewIframe.
 */

import { useState, useRef, useCallback } from "react";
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
import { useUIStore } from "@/store";
import { getLanguageByCode } from "@/lib/public/languages";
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
}: LivePreviewProps) {
  const { previewSlug, setPreviewSlug } = useUIStore();
  // Preview language is the editor's active language (single source of truth);
  // the toolbar Select below is a synced override that drives the same state.
  const { currentLanguage: previewLanguage, setLanguage: setPreviewLanguage } =
    useEditorLanguage();
  const [previewSize, setPreviewSize] = useState<PreviewSize>("desktop");
  const [previewBlogSlug, setPreviewBlogSlug] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const PreviewSizeIcon = SIZE_ICON[previewSize];
  const previewSizeLabel = SIZE_LABEL[previewSize];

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
    const doc = iframeRef.current?.contentDocument;
    const target =
      doc?.getElementById(`section-${activeSectionId}`) ??
      document.getElementById(`section-${activeSectionId}`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeSectionId]);

  if (!page) {
    return (
      <div className="flex-1 flex items-center justify-center bg-muted/20">
        <p className="text-muted-foreground">Loading preview...</p>
      </div>
    );
  }

  return (
    <div
      className={`flex-1 bg-muted flex flex-col h-full min-h-0 overflow-hidden ${isFullScreen ? "h-screen" : ""}`}
    >
      <div
        className={`relative flex-1 min-h-0 flex ${isFullScreen ? "h-full" : "h-0 p-3 sm:p-4 pt-14"}`}
      >
        {!isFullScreen && (
          <>
            {/* Floating device switcher — centered glass pill */}
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 glass-surface rounded-full px-1 py-1 flex items-center shadow-sm">
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 rounded-full text-primary hover:bg-primary/10"
                title={previewSizeLabel}
                aria-label={previewSizeLabel}
                onClick={() => { setPreviewSize(NEXT_SIZE[previewSize]); }}
              >
                <PreviewSizeIcon className="h-4 w-4" />
              </Button>
            </div>

            {/* Floating controls — language + section/back nav */}
            <div className="absolute top-3 right-4 z-30 flex items-center gap-2">
              {hasMultipleLanguages && (
                <Select value={previewLanguage} onValueChange={(v) => { setPreviewLanguage(v ?? ""); }}>
                  <SelectTrigger className="w-[140px] h-8 text-xs bg-background rounded-full">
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
              )}

              {activeSection && !previewSlug && !previewBlogSlug && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={scrollToSection}
                  className="h-8 text-xs rounded-full animate-in fade-in slide-in-from-right-2 duration-200"
                >
                  <Focus className="h-3 w-3 mr-1" />
                  Scroll to: {activeSection.label || "Section"}
                </Button>
              )}

              {previewBlogSlug && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => { setPreviewBlogSlug(null); }}
                  className="h-8 text-xs rounded-full"
                >
                  <ArrowLeft className="h-3 w-3 mr-1" /> Back to main
                </Button>
              )}

              {previewSlug && !previewBlogSlug && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => { setPreviewSlug(null); }}
                  className="h-8 text-xs rounded-full"
                >
                  <ArrowLeft className="h-3 w-3 mr-1" /> Back to main
                </Button>
              )}
            </div>
          </>
        )}

        {/* Framed artboard */}
        <div
          className={`flex-1 min-h-0 flex overflow-hidden ${isFullScreen ? "" : "rounded-lg shadow-2xl ring-1 ring-border bg-background"}`}
        >
          <PreviewIframe size={previewSize} iframeRef={iframeRef}>
            <div
              data-page-preview
              className="min-h-screen"
              style={{ isolation: "isolate" }}
            >
              {previewSlug ? (
                <SectionPagePreview
                  page={page}
                  slug={previewSlug}
                  isPreview={true}
                  previewLanguage={previewLanguage}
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
                  onPreviewNavigate={setPreviewSlug}
                  onSectionClick={onSectionClick ? handleSectionClick : undefined}
                  onAddSectionAfter={onAddSectionAfter}
                  onCardSpanChange={onCardSpanChange}
                  onBlogNavigate={handleBlogNavigate}
                />
              )}
            </div>
          </PreviewIframe>
        </div>
      </div>
    </div>
  );
}
