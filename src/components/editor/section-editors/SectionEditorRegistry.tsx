import { lazy, Suspense } from "react";
import type { ComponentType, LazyExoticComponent } from "react";
import { SECTION_TYPE } from "@/constants/section-types";
import type { SectionTypeValue } from "@/constants/section-types";

export interface EditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
  /** All sections — `navigation_mode`/`page_slug` let the link picker group pages vs sections. */
  sections?: { id: string; label: string; navigation_mode?: string; page_slug?: string; show?: boolean }[];
}

type NonEditableSectionType =
  | typeof SECTION_TYPE.EMPTY
  | typeof SECTION_TYPE.METADATA;
type EditableSectionType = Exclude<SectionTypeValue, NonEditableSectionType>;
type RegisteredEditor = LazyExoticComponent<ComponentType<EditorProps>>;

/** Exhaustive editor registry; concrete lazy imports are checked against EditorProps. */
const SECTION_EDITORS = {
  [SECTION_TYPE.ABOUT]: lazy(() => import("./AboutEditor")),
  [SECTION_TYPE.LOCATION]: lazy(() => import("./LocationEditor")),
  [SECTION_TYPE.HIGHLIGHTS]: lazy(() => import("./HighlightsEditor")),
  [SECTION_TYPE.INFO]: lazy(() => import("./InfoEditor")),
  [SECTION_TYPE.ATTRIBUTES]: lazy(() => import("./AttributesEditor")),
  [SECTION_TYPE.TESTIMONIALS]: lazy(() => import("./TestimonialsEditor")),
  [SECTION_TYPE.IMAGE]: lazy(() => import("./ImageSectionEditor")),
  [SECTION_TYPE.VIDEO]: lazy(() => import("./VideoEditor")),
  [SECTION_TYPE.LINKS]: lazy(() => import("./LinksEditor")),
  [SECTION_TYPE.BUTTON]: lazy(() => import("./ButtonEditor")),
  [SECTION_TYPE.DOWNLOADS]: lazy(() => import("./DownloadsEditor")),
  [SECTION_TYPE.ENHANCED_GALLERY]: lazy(() => import("./EnhancedGalleryEditor")),
  [SECTION_TYPE.COUNTDOWN]: lazy(() => import("./CountdownEditor")),
  [SECTION_TYPE.DETAILS]: lazy(() => import("./DetailsEditor")),
  [SECTION_TYPE.PRICING]: lazy(() => import("./PricingEditor")),
  [SECTION_TYPE.FORM]: lazy(() => import("./FormEditor")),
  [SECTION_TYPE.BLOG]: lazy(() => import("./BlogSectionEditor")),
  [SECTION_TYPE.HTML_BLOCK]: lazy(() => import("./HtmlBlockEditor")),
  [SECTION_TYPE.SCRIPT]: lazy(() => import("./ScriptEditor")),
  [SECTION_TYPE.SHORTCODE]: lazy(() => import("./ShortcodeEditor")),
  [SECTION_TYPE.TICKET_TAILOR]: lazy(() => import("./TicketTailorEditor")),
  [SECTION_TYPE.HERO]: lazy(() => import("./HeroSectionEditor")),
  // section-scaffold:editor-registry
} satisfies Record<EditableSectionType, RegisteredEditor>;

function isEditableSectionType(type: string): type is EditableSectionType {
  return Object.hasOwn(SECTION_EDITORS, type);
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
  if (sectionType === SECTION_TYPE.EMPTY || sectionType === SECTION_TYPE.METADATA) {
    return null;
  }
  if (!isEditableSectionType(sectionType)) {
    return <UnknownEditor type={sectionType} />;
  }

  const Editor = SECTION_EDITORS[sectionType];
  return (
    <Suspense fallback={<EditorFallback />}>
      <Editor {...props} />
    </Suspense>
  );
}
