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
import { HeroSection } from "@/components/public/hero/HeroSection";
import type { HeroTitleTag } from "@/components/public/hero/HeroSection";

interface HeroBlockSectionProps {
  page: Page;
  content: Record<string, unknown>;
  styleSettings: StyleSettings;
  /** Heading tag for the hero title (default "h2"). */
  titleAs?: HeroTitleTag;
  isPreview?: boolean;
}

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}
function bool(v: unknown): boolean | undefined {
  return typeof v === "boolean" ? v : undefined;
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
    title: str(content.title),
    tagline: str(content.tagline),
    location_text: str(content.location_text),
    start_date: str(content.start_date),
    end_date: str(content.end_date),
    hero_layout: str(content.hero_layout) as Page["hero_layout"],
    // Default to "large" (not the hero's full-viewport default) for a mid-page band.
    hero_height: str(content.hero_height) ?? "large",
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
    // Disabled: the divider would fade to the page background, not the section's.
    // Use the section's own divider controls (SectionWrapper) instead.
    hero_shadow_enabled: false,
    hero_title_color: str(content.hero_title_color),
    hero_tagline_color: str(content.hero_tagline_color),
    hero_info_color: str(content.hero_info_color),
    show_hero_logo: bool(content.show_hero_logo),
    show_hero_title: bool(content.show_hero_title),
    show_hero_tagline: bool(content.show_hero_tagline),
    show_hero_location: bool(content.show_hero_location),
    show_hero_dates: bool(content.show_hero_dates),
    show_hero_scroll_indicator: bool(content.show_hero_scroll_indicator),
    hero_scroll_icon: content.hero_scroll_icon as Page["hero_scroll_icon"],
    show_hero_buttons: bool(content.show_hero_buttons),
    main_cta_label: str(content.main_cta_label),
    main_cta_type: str(content.main_cta_type),
    main_cta_target: str(content.main_cta_target),
    main_cta_style: str(content.main_cta_style),
    secondary_cta_label: str(content.secondary_cta_label),
    secondary_cta_type: str(content.secondary_cta_type),
    secondary_cta_target: str(content.secondary_cta_target),
    secondary_cta_style: str(content.secondary_cta_style),
    cta3_label: str(content.cta3_label),
    cta3_type: str(content.cta3_type),
    cta3_target: str(content.cta3_target),
    cta3_style: str(content.cta3_style),
    cta4_label: str(content.cta4_label),
    cta4_type: str(content.cta4_type),
    cta4_target: str(content.cta4_target),
    cta4_style: str(content.cta4_style),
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
