/**
 * @file page-url.ts
 * @description Shared, export-safe predicate for "does this section own its own
 * routable URL?" It is used by both the editor (the Pages model + link pickers)
 * and the published-site CTA resolver (`cta-link.ts`), so it must live under
 * `src/lib/public` — the export-collected, runtime-safe zone — with no
 * editor-only dependencies.
 */

/**
 * True when a section owns its own routable URL — a page-mode page, or a hidden
 * page pinned to its own slug. Selecting it as a link goes to `/<slug>`. This is
 * the single source of truth for "is this an internal-page link target?", shared
 * by the link pickers and the runtime CTA resolver.
 *
 * Accepts a structural shape (not `Section`) so both the strict `Section` type
 * and the looser `LinkTargetOption` picker shape can be passed.
 */
export function sectionOwnsPageUrl(s: {
  navigation_mode?: string;
  page_slug?: string;
  hidden_location?: string;
}): boolean {
  return (
    !!s.page_slug &&
    (s.navigation_mode === "page" ||
      (s.navigation_mode === "hidden" && s.hidden_location === "page"))
  );
}
