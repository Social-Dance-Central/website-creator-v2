import { lazyWithReload } from "@/lib/lazy-with-reload";
import { SECTION_TYPE } from "@/constants/section-types";
import type { SectionTypeValue } from "@/constants/section-types";

type NonRenderedSectionType =
  | typeof SECTION_TYPE.EMPTY
  | typeof SECTION_TYPE.METADATA;
type RenderedSectionType = Exclude<SectionTypeValue, NonRenderedSectionType>;

/**
 * Exhaustive source of truth for public section chunks. `satisfies` preserves each
 * module's concrete prop type while making a newly-added section type fail typecheck
 * until its loader is registered here.
 */
export const SECTION_LOADERS = {
  [SECTION_TYPE.ABOUT]: () => import("./AboutSection"),
  [SECTION_TYPE.HIGHLIGHTS]: () => import("./HighlightsSection"),
  [SECTION_TYPE.INFO]: () => import("./InfoSection"),
  [SECTION_TYPE.ATTRIBUTES]: () => import("./AttributesSection"),
  [SECTION_TYPE.TESTIMONIALS]: () => import("./TestimonialsSection"),
  [SECTION_TYPE.BLOG]: () => import("./BlogSection"),
  [SECTION_TYPE.COUNTDOWN]: () => import("./CountdownSection"),
  [SECTION_TYPE.IMAGE]: () => import("./ImageSection"),
  [SECTION_TYPE.VIDEO]: () => import("./VideoSection"),
  [SECTION_TYPE.DOWNLOADS]: () => import("./DownloadsSection"),
  [SECTION_TYPE.LINKS]: () => import("./LinksSection"),
  [SECTION_TYPE.BUTTON]: () => import("./ButtonSection"),
  [SECTION_TYPE.ENHANCED_GALLERY]: () => import("./EnhancedGallerySection"),
  [SECTION_TYPE.LOCATION]: () => import("./LocationSection"),
  [SECTION_TYPE.DETAILS]: () => import("./DetailsSection"),
  [SECTION_TYPE.PRICING]: () => import("./PricingSection"),
  [SECTION_TYPE.FORM]: () => import("./FormSection"),
  [SECTION_TYPE.TICKET_TAILOR]: () => import("./TicketTailorSection"),
  [SECTION_TYPE.HTML_BLOCK]: () => import("./HtmlBlockSection"),
  [SECTION_TYPE.SCRIPT]: () => import("./ScriptSection"),
  [SECTION_TYPE.SHORTCODE]: () => import("./ShortcodeSection"),
  [SECTION_TYPE.HERO]: () => import("./HeroBlockSection"),
  [SECTION_TYPE.SCHEDULE]: () => import("./schedule/ScheduleSection"),
  [SECTION_TYPE.TEAMS]: () => import("./TeamsSection"),
  [SECTION_TYPE.SESSION_LIST]: () => import("./SessionListSection"),
  [SECTION_TYPE.PAGE_MENU]: () => import("./PageMenuSection"),
  [SECTION_TYPE.STORE]: () => import("./StoreSection"),
  [SECTION_TYPE.APP_HIGHLIGHT]: () => import("./AppHighlightSection"),
  [SECTION_TYPE.SPOTIFY]: () => import("./SpotifySection"),
  [SECTION_TYPE.POLL]: () => import("./PollSection"),
  [SECTION_TYPE.SURVEY]: () => import("./SurveySection"),
  [SECTION_TYPE.TICKET_STORE]: () => import("./TicketStoreSection"),
  [SECTION_TYPE.IMAGE_CAROUSEL]: () => import("./ImageCarouselSection"),
  [SECTION_TYPE.CLASS_SCHEDULE]: () => import("./ClassScheduleSection"),
  // section-scaffold:public-loader
} satisfies Record<RenderedSectionType, () => Promise<unknown>>;

export const AboutSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.ABOUT]);
export const HighlightsSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.HIGHLIGHTS]);
export const InfoSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.INFO]);
export const AttributesSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.ATTRIBUTES]);
export const TestimonialsSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.TESTIMONIALS]);
export const BlogSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.BLOG]);
export const CountdownSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.COUNTDOWN]);
export const ImageSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.IMAGE]);
export const VideoSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.VIDEO]);
export const DownloadsSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.DOWNLOADS]);
export const LinksSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.LINKS]);
export const ButtonSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.BUTTON]);
export const EnhancedGallerySection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.ENHANCED_GALLERY]);
export const LocationSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.LOCATION]);
export const DetailsSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.DETAILS]);
export const PricingSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.PRICING]);
export const FormSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.FORM]);
export const TicketTailorSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.TICKET_TAILOR]);
export const HtmlBlockSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.HTML_BLOCK]);
export const ScriptSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.SCRIPT]);
export const ShortcodeSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.SHORTCODE]);
export const HeroBlockSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.HERO]);
export const ScheduleSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.SCHEDULE]);
export const TeamsSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.TEAMS]);
export const SessionListSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.SESSION_LIST]);
export const PageMenuSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.PAGE_MENU]);
export const StoreSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.STORE]);
export const AppHighlightSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.APP_HIGHLIGHT]);
export const SpotifySection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.SPOTIFY]);
export const PollSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.POLL]);
export const SurveySection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.SURVEY]);
export const TicketStoreSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.TICKET_STORE]);
export const ImageCarouselSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.IMAGE_CAROUSEL]);
export const ClassScheduleSection = lazyWithReload(SECTION_LOADERS[SECTION_TYPE.CLASS_SCHEDULE]);
// section-scaffold:public-component

let sectionChunksWarmed = false;

/** Prefetch every public section chunk once during browser idle time. */
export function warmSectionChunks(): void {
  if (sectionChunksWarmed || typeof window === "undefined") return;
  sectionChunksWarmed = true;
  // `requestIdleCallback` is declared in lib.dom but is genuinely absent at runtime in
  // some environments (jsdom, older Safari) — an `in` check is the honest test, and it
  // keeps the type intact instead of casting `window` to a hand-written shape.
  const schedule: (cb: () => void) => unknown =
    "requestIdleCallback" in window
      ? (cb) => window.requestIdleCallback(cb)
      : (cb) => window.setTimeout(cb, 200);
  schedule(() => {
    for (const load of Object.values(SECTION_LOADERS)) {
      void load().catch(() => { /* prefetch is best-effort */ });
    }
  });
}
