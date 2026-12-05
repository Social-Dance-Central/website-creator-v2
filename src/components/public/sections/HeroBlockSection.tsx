/**
 * @file HeroBlockSection.tsx
 * @description Renders the page hero's visuals as an in-page section, driven by
 * the section's own independent content (not the page-level hero). It builds a
 * synthetic Page from the section content (inheriting color tokens / fonts /
 * logo from the real page) and reuses `HeroSection`.
 *
 * SEO: the title is rendered at a configurable, non-h1 level (`titleAs`, default
 * "h2") so a page keeps a single canonical <h1> elsewhere. The full-viewport
 * default height is relaxed since a hero mid-page shouldn't behave like the
 * top-of-page hero. The scroll-to-next chevron defaults off here but can be
 * enabled per-section via `show_hero_scroll_indicator` in the section content.
 *
 * Background: the hero's own background layer is suppressed (showBackground
 * false) so the section's own SectionWrapper background is used as the backdrop.
 * The hero's own bottom-shadow divider is disabled too — it fades to the page
 * background token (not the section's actual background), so it would show a
 * mismatched band. Section-to-section dividers are handled by SectionWrapper's
 * own divider controls instead.
 */

import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import type { Page, StyleSettings } from "@/types";
import { readBool, readStr, type SectionContentBag } from "@/lib/public/section-fields";
import { HeroSection } from "@/components/public/hero/HeroSection";
import type { HeroTitleTag } from "@/components/public/hero/HeroSection";

interface HeroBlockSectionProps {
  page: Page;
  /** The hero section's own content, checked against `heroContentSchema`. */
  content: SectionContentBag<"hero">;
  styleSettings: StyleSettings;
  /** Heading tag for the hero title (default "h2"). */
  titleAs?: HeroTitleTag;
  isPreview?: boolean;
}


export default function HeroBlockSection({
  page,
  content,
  styleSettings,
  titleAs = "h2",
  isPreview = false,
}: HeroBlockSectionProps) {
  // Synthetic page: inherit color tokens, fonts, and logo from the real page,
  // but override every hero field from the section's own content. Unset content
  // fields (undefined) intentionally override the homepage hero values so this
  // band never leaks the homepage title/media.
  const heroPage: Page = {
    ...page,
    title: readStr(content, "title"),
    tagline: readStr(content, "tagline"),
    location_text: readStr(content, "location_text"),
    start_date: readStr(content, "start_date"),
    end_date: readStr(content, "end_date"),
    hero_layout: readStr(content, "hero_layout") as Page["hero_layout"],
    // Default to "large" (not the hero's full-viewport default) for a mid-page band.
    hero_height: readStr(content, "hero_height") ?? "large",
    // No hero background: the section's own SectionWrapper background is the
    // backdrop (showBackground is false below). Explicitly clear any inherited
    // page hero media so it can't leak into the media card etc.
    hero_background_type: undefined,
    hero_image: undefined,
    hero_video: undefined,
    hero_image_alt: undefined,
    hero_blur: undefined,
    hero_overlay_opacity: undefined,
    show_media_card: false,
    // The home-page-only hero logo stays on the home page hero: an in-page hero band shows the main logo.
    hero_logo: undefined,
    // Disabled: the divider would fade to the page background, not the section's.
    // Use the section's own divider controls (SectionWrapper) instead.
    hero_shadow_enabled: false,
    // The main hero's "Text shadow" switch is a page setting: hero blocks keep their default shadow.
    hero_text_shadow: undefined,
    hero_title_color: readStr(content, "hero_title_color"),
    hero_tagline_color: readStr(content, "hero_tagline_color"),
    hero_info_color: readStr(content, "hero_info_color"),
    show_hero_logo: readBool(content, "show_hero_logo"),
    show_hero_title: readBool(content, "show_hero_title"),
    show_hero_tagline: readBool(content, "show_hero_tagline"),
    show_hero_location: readBool(content, "show_hero_location"),
    show_hero_dates: readBool(content, "show_hero_dates"),
    show_hero_scroll_indicator: readBool(content, "show_hero_scroll_indicator"),
    hero_scroll_icon: readStr(content, "hero_scroll_icon") as Page["hero_scroll_icon"],
    show_hero_buttons: readBool(content, "show_hero_buttons"),
    main_cta_label: readStr(content, "main_cta_label"),
    main_cta_type: readStr(content, "main_cta_type"),
    main_cta_target: readStr(content, "main_cta_target"),
    main_cta_style: readStr(content, "main_cta_style"),
    secondary_cta_label: readStr(content, "secondary_cta_label"),
    secondary_cta_type: readStr(content, "secondary_cta_type"),
    secondary_cta_target: readStr(content, "secondary_cta_target"),
    secondary_cta_style: readStr(content, "secondary_cta_style"),
    cta3_label: readStr(content, "cta3_label"),
    cta3_type: readStr(content, "cta3_type"),
    cta3_target: readStr(content, "cta3_target"),
    cta3_style: readStr(content, "cta3_style"),
    cta4_label: readStr(content, "cta4_label"),
    cta4_type: readStr(content, "cta4_type"),
    cta4_target: readStr(content, "cta4_target"),
    cta4_style: readStr(content, "cta4_style"),
  };

  // Color tokens (heading/text/primary…) still come from the real page.
  const effectiveColors = useEffectiveColors(heroPage);

  return (
    <HeroSection
      page={heroPage}
      effectiveColors={effectiveColors}
      styleSettings={styleSettings}
      sortedSections={page.sections ?? []}
      titleAs={titleAs}
      showScrollIndicator={heroPage.show_hero_scroll_indicator ?? false}
      scrollIcon={heroPage.hero_scroll_icon}
      showBackground={false}
      isPreview={isPreview}
    />
  );
}
