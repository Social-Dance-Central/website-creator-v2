import { Suspense } from "react";
import type { ComponentType, LazyExoticComponent } from "react";
import { useTranslation } from "react-i18next";
import { lazyWithReload } from "@/lib/lazy-with-reload";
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
  [SECTION_TYPE.ABOUT]: lazyWithReload(() => import("./AboutEditor")),
  [SECTION_TYPE.LOCATION]: lazyWithReload(() => import("./LocationEditor")),
  [SECTION_TYPE.HIGHLIGHTS]: lazyWithReload(() => import("./HighlightsEditor")),
  [SECTION_TYPE.INFO]: lazyWithReload(() => import("./InfoEditor")),
  [SECTION_TYPE.ATTRIBUTES]: lazyWithReload(() => import("./AttributesEditor")),
  [SECTION_TYPE.TESTIMONIALS]: lazyWithReload(() => import("./TestimonialsEditor")),
  [SECTION_TYPE.IMAGE]: lazyWithReload(() => import("./ImageSectionEditor")),
  [SECTION_TYPE.VIDEO]: lazyWithReload(() => import("./VideoEditor")),
  [SECTION_TYPE.LINKS]: lazyWithReload(() => import("./LinksEditor")),
  [SECTION_TYPE.BUTTON]: lazyWithReload(() => import("./ButtonEditor")),
  [SECTION_TYPE.DOWNLOADS]: lazyWithReload(() => import("./DownloadsEditor")),
  [SECTION_TYPE.ENHANCED_GALLERY]: lazyWithReload(() => import("./EnhancedGalleryEditor")),
  [SECTION_TYPE.COUNTDOWN]: lazyWithReload(() => import("./CountdownEditor")),
  [SECTION_TYPE.DETAILS]: lazyWithReload(() => import("./DetailsEditor")),
  [SECTION_TYPE.PRICING]: lazyWithReload(() => import("./PricingEditor")),
  [SECTION_TYPE.FORM]: lazyWithReload(() => import("./FormEditor")),
  [SECTION_TYPE.BLOG]: lazyWithReload(() => import("./BlogSectionEditor")),
  [SECTION_TYPE.HTML_BLOCK]: lazyWithReload(() => import("./HtmlBlockEditor")),
  [SECTION_TYPE.SCRIPT]: lazyWithReload(() => import("./ScriptEditor")),
  [SECTION_TYPE.SHORTCODE]: lazyWithReload(() => import("./ShortcodeEditor")),
  [SECTION_TYPE.TICKET_TAILOR]: lazyWithReload(() => import("./TicketTailorEditor")),
  [SECTION_TYPE.HERO]: lazyWithReload(() => import("./HeroSectionEditor")),
  // section-scaffold:editor-registry
} satisfies Record<EditableSectionType, RegisteredEditor>;

function isEditableSectionType(type: string): type is EditableSectionType {
  return Object.hasOwn(SECTION_EDITORS, type);
}

function EditorFallback() {
  return <div className="py-6 animate-pulse bg-chrome-surface-2 rounded-lg" aria-hidden="true" />;
}

function UnknownEditor({ type }: { type: string }) {
  const { t } = useTranslation("editor");
  return (
    <p className="text-sm text-chrome-ink-3 italic p-4">
      {t("No editor available for section type: {{type}}", { type })}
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
