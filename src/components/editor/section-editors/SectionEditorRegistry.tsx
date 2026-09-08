import { lazy, Suspense } from "react";
import { SECTION_TYPE } from "@/constants/section-types";

// Lazy-loaded editor components for code splitting.
const AboutEditor = lazy(() => import("./AboutEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const LocationEditor = lazy(() => import("./LocationEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const HighlightsEditor = lazy(() => import("./HighlightsEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const InfoEditor = lazy(() => import("./InfoEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const AttributesEditor = lazy(() => import("./AttributesEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const TestimonialsEditor = lazy(() => import("./TestimonialsEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const ImageSectionEditor = lazy(() => import("./ImageSectionEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const VideoEditor = lazy(() => import("./VideoEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const LinksEditor = lazy(() => import("./LinksEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const ButtonEditor = lazy(() => import("./ButtonEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const DownloadsEditor = lazy(() => import("./DownloadsEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const GalleryEditor = lazy(() => import("./GalleryEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const EnhancedGalleryEditor = lazy(() => import("./EnhancedGalleryEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const CountdownEditor = lazy(() => import("./CountdownEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const DetailsEditor = lazy(() => import("./DetailsEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const PricingEditor = lazy(() => import("./PricingEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const FormEditor = lazy(() => import("./FormEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const BlogSectionEditor = lazy(() => import("./BlogSectionEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const HtmlBlockEditor = lazy(() => import("./HtmlBlockEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const ScriptEditor = lazy(() => import("./ScriptEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const ShortcodeEditor = lazy(() => import("./ShortcodeEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const TicketTailorEditor = lazy(() => import("./TicketTailorEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);
const HeroSectionEditor = lazy(() => import("./HeroSectionEditor") as Promise<{ default: React.ComponentType<EditorProps> }>);

export interface EditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
  /** All sections — `navigation_mode`/`page_slug` let the link picker group pages vs sections. */
  sections?: { id: string; label: string; navigation_mode?: string; page_slug?: string; show?: boolean }[];
}

function EditorFallback() {
  return <div className="py-6 animate-pulse bg-chrome-surface-2 rounded-lg" aria-hidden="true" />;
}

function UnknownEditor({ type }: { type: string }) {
  return (
    <p className="text-sm text-chrome-ink-3 italic p-4">
      No editor available for section type: {type}
    </p>
  );
}

interface SectionEditorRegistryProps extends EditorProps {
  sectionType: string;
}

export function SectionEditorRegistry({ sectionType, ...props }: SectionEditorRegistryProps) {
  function renderEditor() {
    switch (sectionType) {
      case SECTION_TYPE.ABOUT:
        return <AboutEditor {...props} />;
      case SECTION_TYPE.LOCATION:
        return <LocationEditor {...props} />;
      case SECTION_TYPE.HIGHLIGHTS:
        return <HighlightsEditor {...props} />;
      case SECTION_TYPE.INFO:
        return <InfoEditor {...props} />;
      case SECTION_TYPE.ATTRIBUTES:
        return <AttributesEditor {...props} />;
      case SECTION_TYPE.TESTIMONIALS:
        return <TestimonialsEditor {...props} />;
      case SECTION_TYPE.IMAGE:
        return <ImageSectionEditor {...props} />;
      case SECTION_TYPE.VIDEO:
        return <VideoEditor {...props} />;
      case SECTION_TYPE.LINKS:
        return <LinksEditor {...props} />;
      case SECTION_TYPE.BUTTON:
        return <ButtonEditor {...props} />;
      case SECTION_TYPE.DOWNLOADS:
        return <DownloadsEditor {...props} />;
      case SECTION_TYPE.GALLERY:
        return <GalleryEditor {...props} />;
      case SECTION_TYPE.ENHANCED_GALLERY:
        return <EnhancedGalleryEditor {...props} />;
      case SECTION_TYPE.COUNTDOWN:
        return <CountdownEditor {...props} />;
      case SECTION_TYPE.DETAILS:
        return <DetailsEditor {...props} />;
      case SECTION_TYPE.PRICING:
        return <PricingEditor {...props} />;
      case SECTION_TYPE.FORM:
        return <FormEditor {...props} />;
      case SECTION_TYPE.BLOG:
        return <BlogSectionEditor {...props} />;
      case SECTION_TYPE.HTML_BLOCK:
        return <HtmlBlockEditor {...props} />;
      case SECTION_TYPE.SCRIPT:
        return <ScriptEditor {...props} />;
      case SECTION_TYPE.SHORTCODE:
        return <ShortcodeEditor {...props} />;
      case SECTION_TYPE.TICKET_TAILOR:
        return <TicketTailorEditor {...props} />;
      case SECTION_TYPE.HERO:
        return <HeroSectionEditor {...props} />;
      case SECTION_TYPE.EMPTY:
        // Spacer card has no editable content.
        return null;
      case SECTION_TYPE.METADATA:
        // Page node is edited in the Pages tab, never the section inspector.
        return null;
      default:
        return <UnknownEditor type={sectionType} />;
    }
  }

  return <Suspense fallback={<EditorFallback />}>{renderEditor()}</Suspense>;
}
