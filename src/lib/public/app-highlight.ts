/**
 * @file app-highlight.ts
 * @description Reads a Highlight section (festival app) into what the app shows in
 * the spot under the points: the buttons switched on (`active`, up to
 * MAX_ACTIVE_HIGHLIGHT_BUTTONS, in list order), or the logo when none is. Also finds the home page's Highlight section, and the editor's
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
  /** The buttons switched on, in list order (they replace the logo). */
  buttons: HighlightButton[];
}

/** How many buttons can be switched on at once. */
export const MAX_ACTIVE_HIGHLIGHT_BUTTONS = 2;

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

/**
 * The switched-on button ids, oldest first. `active` is a list; a page saved
 * before two were allowed holds a single id. Capped at the newest
 * MAX_ACTIVE_HIGHLIGHT_BUTTONS.
 */
export function readActiveIds(content: Record<string, unknown> | undefined): string[] {
  const raw = content?.active;
  const ids = (Array.isArray(raw) ? raw : [raw]).map(text).filter(Boolean);
  return [...new Set(ids)].slice(-MAX_ACTIVE_HIGHLIGHT_BUTTONS);
}

export function readHighlight(content: Record<string, unknown> | undefined): PublicHighlight {
  const active = new Set(readActiveIds(content));
  return {
    logo: text(content?.logo) || undefined,
    logoAlt: text(content?.logo_alt) || undefined,
    buttons: active.size ? readHighlightButtons(content).filter((b) => active.has(b.id)) : [],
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
