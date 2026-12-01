/**
 * @file hero-visibility.ts
 * @description Single source of truth for "does the built-in page hero render any
 * VISIBLE content". Used to decide whether the hero occupies meaningful space at
 * the top of the page, and therefore whether the first content section should sit
 * flush under the navbar instead of leaving an empty band.
 *
 * The sub-flag defaults here intentionally mirror HeroSection.tsx exactly
 * (`show_hero_*` reads at HeroSection.tsx:88,111-116 and the button build at
 * :100-107) so this predicate agrees with what the hero actually renders.
 */

import type { Page } from "@/types";

function nonEmpty(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * The logo the page hero shows: the home-page-only `hero_logo` when set, else the
 * main `logo` (shown everywhere else). Undefined when neither is set.
 */
export function heroLogoOf(page: Pick<Page, "logo" | "hero_logo">): string | undefined {
  if (nonEmpty(page.hero_logo)) return page.hero_logo;
  return nonEmpty(page.logo) ? page.logo : undefined;
}

/** Whether the hero has any background media configured. Checks the RAW `page.hero_*`
 *  fields — unlike HeroSection.tsx:134-137, which gates on `effectiveColors.heroImage`
 *  (= `page.hero_image ?? SDC_DEFAULTS.banner`, so it always has an image fallback).
 *  Only feeds the media-card path, which D1 (below) excludes from hero visibility. */
function heroHasMedia(page: Page): boolean {
  const bgType = page.hero_background_type ?? "image";
  return (
    (bgType === "video" && nonEmpty(page.hero_video)) ||
    (bgType === "image" && nonEmpty(page.hero_image))
  );
}

/** Whether the hero shows its poster carousel: the posters carry the event's own
 *  title/dates (they are content, not decoration), so they always count as visible. */
function heroShowsCarousel(page: Page): boolean {
  return page.hero_background_type === "carousel"
    && (page.hero_slides ?? []).some((slide) => nonEmpty(slide.image));
}

/** Whether at least one hero CTA button would render (mirrors HeroSection.tsx:88,100-107). */
function heroHasVisibleButtons(page: Page): boolean {
  const showHeroButtons = page.show_hero_buttons ?? true;
  if (!showHeroButtons) return false;
  return (
    nonEmpty(page.main_cta_label) ||
    nonEmpty(page.secondary_cta_label) ||
    nonEmpty(page.cta3_label) ||
    nonEmpty(page.cta4_label)
  );
}

/**
 * True when the hero renders text or buttons below its logo (title, tagline,
 * location, dates or a CTA). Without any, the logo (plus its caption) is the
 * last thing in the hero and needs no bottom margin.
 */
export function heroHasContentBelowLogo(page: Page): boolean {
  return (
    ((page.show_hero_title ?? true) && nonEmpty(page.title)) ||
    ((page.show_hero_tagline ?? true) && nonEmpty(page.tagline)) ||
    ((page.show_hero_location ?? true) && nonEmpty(page.location_text)) ||
    ((page.show_hero_dates ?? true) && (nonEmpty(page.start_date) || nonEmpty(page.end_date))) ||
    heroHasVisibleButtons(page)
  );
}

/**
 * True when the built-in page hero would render at least one piece of VISIBLE
 * content (title, tagline, location, dates, logo, buttons, or media card).
 *
 * Returns `false` when the master toggle is explicitly off, OR when every content
 * sub-flag is off / empty — i.e. the hero would render as an empty full-height
 * band. Callers treat a not-visible hero the same as `show_hero_section === false`:
 * skip the hero and flush the first section under the navbar.
 */
export function isHeroEffectivelyVisible(page: Page): boolean {
  if (page.show_hero_section === false) return false;

  const showLogo = (page.show_hero_logo ?? false) && heroLogoOf(page) !== undefined;
  const showTitle = (page.show_hero_title ?? true) && nonEmpty(page.title);
  const showTagline = (page.show_hero_tagline ?? true) && nonEmpty(page.tagline);
  const showLocation = (page.show_hero_location ?? true) && nonEmpty(page.location_text);
  const showDates =
    (page.show_hero_dates ?? true) && (nonEmpty(page.start_date) || nonEmpty(page.end_date));
  const showMediaCard = (page.show_media_card ?? false) && heroHasMedia(page);

  return (
    showLogo ||
    showTitle ||
    showTagline ||
    showLocation ||
    showDates ||
    showMediaCard ||
    heroShowsCarousel(page) ||
    heroHasVisibleButtons(page)
    // Product decision (D1): a decorative full-bleed background image/video with NO
    // text/buttons does NOT count as visible — such a hero collapses so the first
    // section sits flush under the navbar. To treat an image-only hero as visible,
    // add `|| heroHasMedia(page)` here (the single tuning point).
  );
}
