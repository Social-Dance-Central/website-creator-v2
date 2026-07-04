/**
 * @file HeroBlockSection.tsx
 * @description Renders the page hero's visuals as an in-page section, driven by
 * the section's own independent content (not the page-level hero). It builds a
 * synthetic Page from the section content (inheriting color tokens / fonts /
 * logo from the real page) and reuses `HeroSection`.
 *
 * SEO: the title is rendered at a configurable, non-h1 level (`titleAs`, default
 * "h2") so a page keeps a single canonical <h1> elsewhere. The scroll-to-next
 * chevron and full-viewport default height are also suppressed/relaxed since a
 * hero mid-page shouldn't behave like the top-of-page hero.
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
function num(v: unknown): number | undefined {
  return typeof v === "number" ? v : undefined;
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
    hero_background_type: str(content.hero_background_type),
    hero_image: str(content.hero_image),
    hero_video: str(content.hero_video),
    hero_image_alt: str(content.hero_image_alt),
    hero_blur: num(content.hero_blur),
    hero_overlay_opacity: num(content.hero_overlay_opacity),
    hero_shadow_enabled: bool(content.hero_shadow_enabled),
    hero_shadow_intensity: str(content.hero_shadow_intensity),
    hero_title_color: str(content.hero_title_color),
    hero_tagline_color: str(content.hero_tagline_color),
    hero_info_color: str(content.hero_info_color),
    show_hero_logo: bool(content.show_hero_logo),
    show_hero_title: bool(content.show_hero_title),
    show_hero_tagline: bool(content.show_hero_tagline),
    show_hero_location: bool(content.show_hero_location),
    show_hero_dates: bool(content.show_hero_dates),
    show_media_card: bool(content.show_media_card),
    show_hero_buttons: bool(content.show_hero_buttons),
    main_cta_label: str(content.main_cta_label),
    main_cta_type: str(content.main_cta_type),
    main_cta_target: str(content.main_cta_target),
    secondary_cta_label: str(content.secondary_cta_label),
    secondary_cta_type: str(content.secondary_cta_type),
    secondary_cta_target: str(content.secondary_cta_target),
  };

  // Effective colors are derived from the synthetic page so the section's own
  // hero image flows through (heroImage is computed from page.hero_image).
  const effectiveColors = useEffectiveColors(heroPage);

  return (
    <HeroSection
      page={heroPage}
      effectiveColors={effectiveColors}
      styleSettings={styleSettings}
      sortedSections={page.sections ?? []}
      titleAs={titleAs}
      showScrollIndicator={false}
      isPreview={isPreview}
    />
  );
}
