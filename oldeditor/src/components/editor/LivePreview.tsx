import { useState, useRef, useCallback } from "react";
import { PublicLanding } from "@/components/public/landing";
import SectionPage from "@/pages/SectionPage";
import BlogPost from "@/pages/BlogPost";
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
import { Page, Section } from "@/types/page";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";

interface LivePreviewProps {
  page: Page | null;
  activeSectionId?: number | null;
  isFullScreen?: boolean;
  onSectionClick?: (sectionId: number) => void;
  /** Externally controlled preview slug (for navigation from sidebar) */
  previewSlug?: string | null;
  /** Callback when preview slug changes */
  onPreviewSlugChange?: (slug: string | null) => void;
}

export const LivePreview = ({ page, activeSectionId, isFullScreen, onSectionClick, previewSlug: externalSlug, onPreviewSlugChange }: LivePreviewProps) => {
  const [internalSlug, setInternalSlug] = useState<string | null>(null);

  // Use external slug if provided, otherwise fall back to internal state
  const previewSlug = externalSlug !== undefined ? externalSlug : internalSlug;
  const setPreviewSlug = onPreviewSlugChange || setInternalSlug;
  const [previewBlogSlug, setPreviewBlogSlug] = useState<string | null>(null);
  const { currentLanguage: previewLanguage, setCurrentLanguage } = useEditorLanguage();
  const [previewSize, setPreviewSize] = useState<"desktop" | "mobile" | "tablet">("desktop");
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const nextPreviewSize: Record<"desktop" | "mobile" | "tablet", "desktop" | "mobile" | "tablet"> = {
    desktop: "mobile",
    mobile: "tablet",
    tablet: "desktop",
  };
  const PreviewSizeIcon = previewSize === "desktop" ? Laptop : previewSize === "mobile" ? Smartphone : Tablet;
  const previewSizeLabel =
    previewSize === "desktop" ? "Desktop — click for mobile" :
    previewSize === "mobile"  ? "Mobile — click for tablet" :
                                "Tablet — click for desktop";
  
  // Handler for blog post navigation from cards
  const handleBlogNavigate = useCallback((slug: string) => {
    setPreviewBlogSlug(slug);
  }, []);

  const activeSection = activeSectionId
    ? page?.sections?.find((s: Section) => s.id === activeSectionId)
    : null;

  const enabledLanguages = page?.enabled_languages || ["en"];
  const hasMultipleLanguages = enabledLanguages.length > 1;

  // Convert string section ID to number for sidebar
  const handleSectionClick = useCallback((sectionId: string) => {
    const numericId = parseInt(sectionId, 10);
    if (!isNaN(numericId) && onSectionClick) {
      onSectionClick(numericId);
    }
  }, [onSectionClick]);

  const scrollToSection = useCallback(() => {
    if (!activeSectionId) return;
    const doc = iframeRef.current?.contentDocument;
    const target =
      doc?.getElementById(`section-${activeSectionId}`) ||
      document.getElementById(`section-${activeSectionId}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [activeSectionId]);

  if (!page) {
    return (
      <div className="flex-1 flex items-center justify-center bg-muted/20">
        <p className="text-muted-foreground">Loading preview...</p>
      </div>
    );
  }

  return (
    <div className={`flex-1 bg-muted/20 flex flex-col h-full min-h-0 overflow-hidden ${isFullScreen ? 'h-screen' : ''}`}>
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
              onClick={() => setPreviewSize(nextPreviewSize[previewSize])}
            >
              <PreviewSizeIcon className="h-3.5 w-3.5" />
            </Button>
            {hasMultipleLanguages && (
              <Select
                value={previewLanguage}
                onValueChange={setCurrentLanguage}
              >
                <SelectTrigger className="w-[140px] h-7 text-xs bg-background">
                  <Globe className="h-3 w-3 mr-1 shrink-0" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {enabledLanguages.map((lang: string) => (
                    <SelectItem key={lang} value={lang}>
                      <span className="flex items-center gap-1.5">
                        <LanguageFlag language={getLanguageByCode(lang)} />
                        <span>{getLanguageByCode(lang)?.nativeName || lang.toUpperCase()}</span>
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
                Scroll to: {activeSection.label || 'Section'}
              </Button>
            )}
            {previewBlogSlug && (
              <>
                <Button 
                  size="sm" 
                  variant="ghost" 
                  onClick={() => setPreviewBlogSlug(null)}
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
                  onClick={() => setPreviewSlug(null)}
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
      <div className={`flex-1 ${isFullScreen ? 'h-full' : 'h-0'} min-h-0 flex`}>
        <PreviewIframe size={previewSize} iframeRef={iframeRef}>
          <div data-page-preview className="min-h-screen" style={{ isolation: 'isolate' }}>
            {previewBlogSlug ? (
              <BlogPost
                page={page}
                blogSlug={previewBlogSlug}
                isPreview={true}
                onPreviewNavigate={setPreviewSlug}
              />
            ) : previewSlug ? (
              <SectionPage
                page={page}
                previewSlug={previewSlug}
                isPreview={true}
                previewLanguage={previewLanguage}
                onPreviewNavigate={setPreviewSlug}
                onSectionClick={onSectionClick ? handleSectionClick : undefined}
                onBlogNavigate={handleBlogNavigate}
              />
            ) : (
              <PublicLanding
                page={page}
                isPreview={true}
                onPreviewNavigate={setPreviewSlug}
                previewLanguage={previewLanguage}
                onSectionClick={onSectionClick ? handleSectionClick : undefined}
                onBlogNavigate={handleBlogNavigate}
              />
            )}
          </div>
        </PreviewIframe>
      </div>
    </div>
  );
};
