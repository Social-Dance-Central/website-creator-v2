import { Suspense } from "react";
import type { ComponentType, LazyExoticComponent } from "react";
import { useTranslation } from "react-i18next";
import { lazyWithReload } from "@/lib/lazy-with-reload";
import { SECTION_TYPE } from "@/constants/section-types";
import type { EditableSectionType, EditorProps } from "./section-editor-props";

// `EditorProps`/`EditableSectionType` live in the leaf module `section-editor-props`
// (the registry lazy-imports every editor, so an editor importing the type back from
// here would be a cyclic import that `graph:check` forbids). Re-exported for the
// editors and any existing consumers that import it from the registry.
export type { EditableSectionType } from "./section-editor-props";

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
  [SECTION_TYPE.SCHEDULE]: lazyWithReload(() => import("./ScheduleEditor")),
  [SECTION_TYPE.TEAMS]: lazyWithReload(() => import("./TeamsEditor")),
  [SECTION_TYPE.SESSION_LIST]: lazyWithReload(() => import("./SessionListEditor")),
  [SECTION_TYPE.PAGE_MENU]: lazyWithReload(() => import("./PageMenuEditor")),
  [SECTION_TYPE.STORE]: lazyWithReload(() => import("./StoreEditor")),
  [SECTION_TYPE.APP_HIGHLIGHT]: lazyWithReload(() => import("./AppHighlightEditor")),
  [SECTION_TYPE.SPOTIFY]: lazyWithReload(() => import("./SpotifyEditor")),
  [SECTION_TYPE.POLL]: lazyWithReload(() => import("./PollEditor")),
  [SECTION_TYPE.SURVEY]: lazyWithReload(() => import("./SurveyEditor")),
  [SECTION_TYPE.TICKET_STORE]: lazyWithReload(() => import("./TicketStoreEditor")),
  [SECTION_TYPE.IMAGE_CAROUSEL]: lazyWithReload(() => import("./ImageCarouselEditor")),
  [SECTION_TYPE.CLASS_SCHEDULE]: lazyWithReload(() => import("./ClassScheduleEditor")),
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
