/**
 * @file panel-summaries.ts
 * @description Pure builders for the collapsed-state `summary` strings shown by every
 * <PanelGroup>. Summaries are DERIVED on render from `page` (never stored), so they can
 * never go stale, and they live in one unit-tested place. Grows as panels adopt it.
 *
 * Reuses the real domain constants (COLOR_PRESETS, section-type helpers, …) rather than
 * re-deriving them, so a summary can never disagree with the control it describes.
 */

import type { Page, Section } from "@/types";
import { i18nextEditor } from "@/i18n/i18n";
import { COLOR_PRESETS } from "@/lib/editor/color-presets";
import { pageNodeKind, type PageNodeKind } from "@/lib/page-nodes";
import { getSectionTypeLabel } from "@/components/editor/panels/sectionTypeIcon";
import { LAYOUT_LABELS } from "@/lib/section-layout-matrix";

/**
 * The 21 ColorField entries shown in the Colours group, grouped exactly as
 * ColorsEditor renders them: Brand 3 · Background 3 · Text 4 · Nav & Footer 5 · Effects 6.
 * Keep in sync with src/components/editor/panels/ColorsEditor.tsx.
 */
export const COLOUR_FIELDS = [
  // Brand
  "color_primary",
  "color_secondary",
  "color_accent",
  // Background
  "color_background",
  "color_surface",
  "color_card",
  // Text
  "color_text",
  "color_text_secondary",
  "color_heading",
  "color_card_text",
  // Nav & Footer
  "color_nav",
  "color_nav_text",
  "color_footer",
  "color_footer_text",
  "color_border",
  // Effects
  "color_gradient_start",
  "color_gradient_end",
  "color_glow",
  "color_hero_overlay",
  "color_button_text",
  "color_link",
] as const satisfies readonly (keyof Page)[];

export const COLOUR_FIELD_COUNT = COLOUR_FIELDS.length; // 21

/** "21 fields" — or "21 fields · 3 overridden" when the page sets explicit colours. */
export function colourSummary(page: Page): string {
  const overridden = COLOUR_FIELDS.filter((f) => {
    // Safe: keys come from the frozen COLOUR_FIELDS literal, not user input.
    const v = page[f];
    return v != null && v !== "";
  }).length;
  const count = COLOUR_FIELD_COUNT.toString();
  return overridden === 0
    ? i18nextEditor.t("{{count}} fields", { count })
    : i18nextEditor.t("{{count}} fields · {{overridden}} overridden", {
        count,
        overridden: overridden.toString(),
      });
}

/** The active font pairing, e.g. "Outfit + Inter". */
export function typographySummary(page: Page): string {
  return `${page.font_heading ?? "Outfit"} + ${page.font_body ?? "Inter"}`;
}

/** Named preset (matched on primary + background) or "Custom", with the preset count. */
export function presetSummary(page: Page): string {
  const active = COLOR_PRESETS.find(
    (t) =>
      page.color_primary === t.colors.color_primary &&
      page.color_background === t.colors.color_background,
  );
  return i18nextEditor.t("{{name}} · {{count}} presets", {
    name: active ? i18nextEditor.t(active.name) : i18nextEditor.t("Custom"),
    count: COLOR_PRESETS.length.toString(),
  });
}

/** GitHub repo name or "Not set" — the ✓/✗ found/not-found state goes in a `badge`. */
export function githubSummary(page: Page): string {
  return page.github_repo_name ? page.github_repo_name : i18nextEditor.t("Not set");
}

/**
 * Summary for the analytics/marketing groups (PostHog, Meta Pixel, Google tags) that
 * depend on the cookie banner. Renders the dependency when the banner is off.
 */
export function consentDependentSummary(page: Page, enabled: boolean): string {
  if (page.cookie_consent_enabled === false) return i18nextEditor.t("Needs cookie banner");
  return enabled ? i18nextEditor.t("On") : i18nextEditor.t("Off");
}

/** "4 assigned" / "1 assigned" / "None". */
export function assignedSectionsSummary(count: number): string {
  if (count <= 0) return i18nextEditor.t("None");
  return i18nextEditor.t("{{count}} assigned", { count: count.toString() });
}

/** Fallback labels for a page node with no URL slug — matches PagesPanel's KIND_META. */
const PAGE_KIND_LABEL: Record<PageNodeKind, string> = {
  page: "Sub-page",
  submenu: "Submenu",
  hidden: "Hidden page",
  external: "External link",
};

/** A page node's URL (e.g. "/workshops") when it owns one, an external link's
 *  destination, else its kind label. */
export function pageSettingsSummary(node: Section): string {
  if (!node.show) return i18nextEditor.t("Not published");
  const kind = pageNodeKind(node);
  if (kind === "external") {
    const url = (node.content as { external_url?: string }).external_url ?? "";
    return url || i18nextEditor.t(PAGE_KIND_LABEL.external);
  }
  const hasUrl = kind === "page" || kind === "hidden";
  if (hasUrl && node.page_slug) return `/${node.page_slug}`;
  return i18nextEditor.t(PAGE_KIND_LABEL[kind]);
}

/** Per-page Advanced SEO on/off state. */
export function advancedSeoSummary(enabled: boolean): string {
  return enabled ? i18nextEditor.t("On") : i18nextEditor.t("Off");
}

/** Per-page event details: "Incomplete" while a required detail keeps them unpublished. */
export function eventDetailsSummary(enabled: boolean, incomplete: boolean): string {
  if (!enabled) return i18nextEditor.t("Off");
  return incomplete ? i18nextEditor.t("Incomplete") : i18nextEditor.t("On");
}

/** Per-page floating-button override: "Custom" when the page owns its own floating
 *  button, else "Inherits site" (uses the site-wide floating CTA + gate). */
export function floatingCtaOverrideSummary(enabled: boolean): string {
  return enabled ? "Custom" : "Inherits site";
}

/**
 * Type + layout summary for a content section, e.g. "Gallery · 2 Cards".
 * Falls back to just the type label when the layout is unknown.
 */
export function sectionTypeSummary(section: Section): string {
  const typeLabel = getSectionTypeLabel(section.type);
  const layoutLabel = LAYOUT_LABELS[section.layout];
  return layoutLabel ? `${typeLabel} · ${layoutLabel}` : typeLabel;
}

/**
 * Collapsed-state summary for a section's Content group. Reports the first
 * populated collection in the section's `content` bag (e.g. "6 images",
 * "3 cards"), falling back to the section's type label when there's no array to
 * count. The collection's key is shown as words: `pricing_tiers` → "pricing tiers",
 * `carouselImages` → "carousel images". Pure: derived only from `section.content`,
 * never stored.
 */
export function sectionContentSummary(section: Section): string {
  const content = section.content as Record<string, unknown> | null | undefined;
  if (content && typeof content === "object") {
    for (const [key, value] of Object.entries(content)) {
      if (Array.isArray(value) && value.length > 0) {
        const words = key.replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
        return `${value.length.toString()} ${words}`;
      }
    }
  }
  return getSectionTypeLabel(section.type);
}

/** Heading level + alignment, e.g. "H2 · left". */
export function titleStyleSummary(section: Section): string {
  const level = (section.title_heading_level ?? "h2").toUpperCase();
  const alignment = section.title_alignment ?? "left";
  return `${level} · ${alignment}`;
}

/** Card background kind, capitalised, e.g. "Default" / "Gradient" / "Image". */
export function cardBackgroundSummary(section: Section): string {
  const type = section.card_background_type;
  if (!type || type === "default") return i18nextEditor.t("Default");
  return i18nextEditor.t(type.charAt(0).toUpperCase() + type.slice(1));
}
