/**
 * @file app-highlight.ts
 * @description Reads a Highlight section (festival app) into what the app shows in
 * the spot under the points: the one button switched on (`active`), or the logo
 * when none is. Also finds the home page's Highlight section, and the editor's
 * starting content for a new one (it takes over the logo that Schedule → Teams
 * used to set). Dependency-free (no zod): it runs on the exported app's home.
 */
import { SECTION_TYPE } from "@/constants/section-types";
import type { Section } from "@/types";

export interface HighlightButton {
  id: string;
  /** Editor-only name. */
  name: string;
  /** The default button's text; the link's accessible name with custom code. */
  label: string;
  /** "url" or "scroll-to-section", the LinkTargetField vocabulary. */
  linkType: string;
  link: string;
  html: string;
  css: string;
}

export interface PublicHighlight {
  logo?: string;
  logoAlt?: string;
  /** The button switched on, if any (it replaces the logo). */
  button?: HighlightButton;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** The stored buttons, skipping rows without an id. */
export function readHighlightButtons(content: Record<string, unknown> | undefined): HighlightButton[] {
  const raw = content?.buttons;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const b = item as Record<string, unknown>;
    const id = text(b.id);
    if (!id) return [];
    return [{
      id,
      name: text(b.name),
      label: text(b.label),
      linkType: text(b.link_type) || "url",
      link: text(b.link),
      html: text(b.html),
      css: text(b.css),
    }];
  });
}

export function readHighlight(content: Record<string, unknown> | undefined): PublicHighlight {
  const active = text(content?.active);
  return {
    logo: text(content?.logo) || undefined,
    logoAlt: text(content?.logo_alt) || undefined,
    button: active ? readHighlightButtons(content).find((b) => b.id === active) : undefined,
  };
}

/** The first Highlight section among the home page's (already filtered) sections. */
export function findHighlightSection(sections: readonly Section[]): Section | undefined {
  return sections.find((s) => s.type === SECTION_TYPE.APP_HIGHLIGHT);
}

/**
 * Starting content for a new Highlight section: the logo (and alt text) that the
 * page's Schedule → Teams set under the points, so adding the section keeps the
 * same logo. The schedule's copy is left alone (the scoreboard ignores it once a
 * Highlight section exists).
 */
export function initialHighlightContent(sections: readonly Section[]): Record<string, unknown> {
  const schedule = sections.find((s) => s.type === SECTION_TYPE.SCHEDULE);
  const content = (schedule?.content ?? {}) as Record<string, unknown>;
  const logo = text(content.competition_logo);
  if (!logo) return {};
  const alt = text(content.competition_logo_alt);
  return alt ? { logo, logo_alt: alt } : { logo };
}
