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

export interface EditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

function EditorFallback() {
  return <div className="py-6 animate-pulse bg-muted/20 rounded-lg" aria-hidden="true" />;
}

function UnknownEditor({ type }: { type: string }) {
  return (
    <p className="text-sm text-muted-foreground italic p-4">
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
      default:
        return <UnknownEditor type={sectionType} />;
    }
  }

  return <Suspense fallback={<EditorFallback />}>{renderEditor()}</Suspense>;
}
