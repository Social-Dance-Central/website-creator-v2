import { lazy } from "react";
import { SECTION_TYPE } from "@/constants/section-types";
import type { SectionTypeValue } from "@/constants/section-types";

// Embed sections render a live third-party iframe (HelloAsso, TicketTailor, custom
// HTML/scripts). These are imported EAGERLY, not via React.lazy: a lazy section's
// chunk isn't loaded when the prerendered page first hydrates, so React re-renders
// its Suspense boundary once the chunk arrives and REPLACES the server DOM — which
// re-creates the iframe and forces the widget to reload from scratch (a visible
// flash, and for widgets that lose their session under blocked third-party cookies,
// a reload loop). Bundling them into the main chunk means the component is available
// at hydration, so the boundary hydrates the server iframe in place instead of
// re-creating it. See section-render-content / SectionRenderer and the
// ssg-hydration test. Keep this set in sync with `isEmbedSection`.
import HtmlBlockSectionEager from "./HtmlBlockSection";
import ScriptSectionEager from "./ScriptSection";
import ShortcodeSectionEager from "./ShortcodeSection";
import TicketTailorSectionEager from "./TicketTailorSection";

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
  // section-scaffold:public-loader
} satisfies Record<RenderedSectionType, () => Promise<unknown>>;

export const AboutSection = lazy(SECTION_LOADERS[SECTION_TYPE.ABOUT]);
export const HighlightsSection = lazy(SECTION_LOADERS[SECTION_TYPE.HIGHLIGHTS]);
export const InfoSection = lazy(SECTION_LOADERS[SECTION_TYPE.INFO]);
export const AttributesSection = lazy(SECTION_LOADERS[SECTION_TYPE.ATTRIBUTES]);
export const TestimonialsSection = lazy(SECTION_LOADERS[SECTION_TYPE.TESTIMONIALS]);
export const BlogSection = lazy(SECTION_LOADERS[SECTION_TYPE.BLOG]);
export const CountdownSection = lazy(SECTION_LOADERS[SECTION_TYPE.COUNTDOWN]);
export const ImageSection = lazy(SECTION_LOADERS[SECTION_TYPE.IMAGE]);
export const VideoSection = lazy(SECTION_LOADERS[SECTION_TYPE.VIDEO]);
export const DownloadsSection = lazy(SECTION_LOADERS[SECTION_TYPE.DOWNLOADS]);
export const LinksSection = lazy(SECTION_LOADERS[SECTION_TYPE.LINKS]);
export const ButtonSection = lazy(SECTION_LOADERS[SECTION_TYPE.BUTTON]);
export const EnhancedGallerySection = lazy(SECTION_LOADERS[SECTION_TYPE.ENHANCED_GALLERY]);
export const LocationSection = lazy(SECTION_LOADERS[SECTION_TYPE.LOCATION]);
export const DetailsSection = lazy(SECTION_LOADERS[SECTION_TYPE.DETAILS]);
export const PricingSection = lazy(SECTION_LOADERS[SECTION_TYPE.PRICING]);
export const FormSection = lazy(SECTION_LOADERS[SECTION_TYPE.FORM]);
// Embed sections: eager (see the import block above) so hydration never re-creates
// their live iframe. Not wrapped in React.lazy.
export const TicketTailorSection = TicketTailorSectionEager;
export const HtmlBlockSection = HtmlBlockSectionEager;
export const ScriptSection = ScriptSectionEager;
export const ShortcodeSection = ShortcodeSectionEager;
export const HeroBlockSection = lazy(SECTION_LOADERS[SECTION_TYPE.HERO]);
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
