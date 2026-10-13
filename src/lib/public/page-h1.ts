/**
 * @file page-h1.ts
 * @description Decides whether a set of rendered sections already produces a
 * visible, non-empty `<h1>`.
 *
 * WHY THIS EXISTS. A metadata-anchored sub-page always emits a canonical,
 * visually-hidden `<h1 class="sr-only">` (the page-node label) as a *fallback* so
 * the page is guaranteed one canonical heading — see SectionPagePreview. When an
 * editor sets a content section's `title_heading_level` to `"h1"`, that section
 * renders a *visible* `<h1>` too, producing two H1s. `pageHasVisibleH1` lets the
 * renderer drop the hidden fallback only when a real visible H1 already exists.
 *
 * The predicate is deliberately CONSERVATIVE — it returns `true` only when it is
 * confident a shown, non-empty H1 is rendered. A hidden (`sr-only`) or empty-label
 * H1 never counts, so the fallback is retained and the page never ends up with
 * zero H1s or only an empty/hidden one.
 *
 * Pure + type-only imports → export-safe (`src/lib/public`, auto-collected).
 */

import type { Section } from "@/types";
import { isSpacerSection } from "@/lib/section-layout-matrix";
import { readBool, readStr, sectionFields } from "./section-fields";
import { hasPlainText } from "./rich-text";

function nonEmpty(text: string | undefined | null): boolean {
  // Markup-only text ("<p></p>", "&nbsp;") is empty: the title renderers (SectionBlock /
  // CardGridRow) emit no heading for it, so it must not count as a visible H1 either.
  return hasPlainText(text);
}

/**
 * A standard/card section renders a visible H1 via its title header
 * (`SectionBlock` / `CardGridRow`) when its heading level is `h1`, the title is
 * shown (`show_title !== false`), and the label is non-empty. Spacer (`"empty"`)
 * and `"metadata"` sections render no title header.
 */
function standardTitleIsVisibleH1(section: Section): boolean {
  if (isSpacerSection(section.type) || section.type === "metadata") return false;
  return (
    section.title_heading_level === "h1" &&
    section.show_title !== false &&
    nonEmpty(section.label)
  );
}

/**
 * A "hero" section additionally renders its own title (via `HeroBlockSection`)
 * from its content bag. That title is a visible H1 when the section's heading
 * level is `h1`, the hero title is shown (`show_hero_title !== false`), and the
 * content title text is non-empty. This covers the case where the section's label
 * header is hidden (`show_title === false`) but the hero's own title is shown.
 */
function heroTitleIsVisibleH1(section: Section): boolean {
  if (section.type !== "hero") return false;
  const bag = sectionFields(section, "hero");
  return (
    section.title_heading_level === "h1" &&
    readBool(bag, "show_hero_title") !== false &&
    nonEmpty(readStr(bag, "title"))
  );
}

function sectionHasVisibleH1(section: Section): boolean {
  return standardTitleIsVisibleH1(section) || heroTitleIsVisibleH1(section);
}

/** True when at least one section renders a visible, non-empty `<h1>`. */
export function pageHasVisibleH1(sections: Section[]): boolean {
  return sections.some(sectionHasVisibleH1);
}
