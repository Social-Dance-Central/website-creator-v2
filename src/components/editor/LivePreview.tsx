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
      className={`flex-1 bg-muted/20 flex flex-col h-full min-h-0 overflow-hidden ${isFullScreen ? "h-screen" : ""}`}
    >
      {!isFullScreen && (
        <div className="border-b bg-card px-4 py-2 shrink-0 flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Live Preview</p>
          <div className="flex items-center gap-2">
            <Button
              size="icon"
              variant="outline"
              className="h-7 w-7"
              title={previewSizeLabel}
              aria-label={previewSizeLabel}
              onClick={() => { setPreviewSize(NEXT_SIZE[previewSize]); }}
            >
              <PreviewSizeIcon className="h-3.5 w-3.5" />
            </Button>

            {hasMultipleLanguages && (
              <Select value={previewLanguage} onValueChange={setPreviewLanguage}>
                <SelectTrigger className="w-[140px] h-7 text-xs bg-background">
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
                className="h-7 text-xs animate-in fade-in slide-in-from-right-2 duration-200"
              >
                <Focus className="h-3 w-3 mr-1" />
                Scroll to: {activeSection.label || "Section"}
              </Button>
            )}

            {previewBlogSlug && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { setPreviewBlogSlug(null); }}
                  className="h-7 text-xs"
                >
                  <ArrowLeft className="h-3 w-3 mr-1" /> Back to main
                </Button>
                <span className="text-xs text-muted-foreground">
                  /blog/{previewBlogSlug}
                </span>
              </>
            )}

            {previewSlug && !previewBlogSlug && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { setPreviewSlug(null); }}
                  className="h-7 text-xs"
                >
                  <ArrowLeft className="h-3 w-3 mr-1" /> Back to main
                </Button>
                <span className="text-xs text-muted-foreground">
                  /{previewSlug}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      <div
        className={`flex-1 ${isFullScreen ? "h-full" : "h-0"} min-h-0 flex`}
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
                previewLanguage={previewLanguage}
                onPreviewNavigate={setPreviewSlug}
                onSectionClick={onSectionClick ? handleSectionClick : undefined}
                onBlogNavigate={handleBlogNavigate}
              />
            ) : (
              <PublicLanding
                page={page}
                isPreview={true}
                previewLanguage={previewLanguage}
                onPreviewNavigate={setPreviewSlug}
                onSectionClick={onSectionClick ? handleSectionClick : undefined}
                onBlogNavigate={handleBlogNavigate}
              />
            )}
          </div>
        </PreviewIframe>
      </div>
    </div>
  );
}
