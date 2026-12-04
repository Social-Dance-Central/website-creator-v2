/**
 * @file section-navigation.ts
 * @description Shared "go to a section" navigation used by CTAs and the nav menu.
 *
 * Every section renders on exactly one page; {@link sectionRoute} computes which
 * one (home vs a sub-page slug) from the section id + the full sections array, so
 * a target resolves the same everywhere. A section target then resolves:
 *  1. A "page" section (navigation_mode === "page") lives on its own route — we
 *     navigate to `/<page_slug>` (page top) instead of scrolling.
 *  2. A section on the current page — scroll to `#section-<id>`.
 *  3. A section on a *different* page (home or a sub-page) requested from
 *     elsewhere — navigate to `/<slug>#section-<id>` (or `/#section-<id>` for
 *     home) and let `use-hash-scroll` / `ScrollManager` finish the scroll after
 *     load (production), or switch the preview pane to the owning page and
 *     retry-scroll (editor preview).
 *
 * This mirrors the logic that already lived in NavigationHeader.scrollToSection
 * so every entry point (main / bottom / floating CTA and the nav menu) behaves
 * identically. The naïve `getElementById(...).scrollIntoView()` the CTAs used
 * before silently failed for cases (1) and (3).
 */

import { hiddenPageSectionIds } from "@shared/page-visibility";
import { sectionOwnsPageUrl } from "./page-url";
import type { Section } from "@/types";

/** Which page a section renders on. */
export interface SectionRoute {
  /** Owning page slug, or `null` when the section lives on the home page. */
  slug: string | null;
  /** True for a "page"-mode section (its own route) — link to the page top, no anchor. */
  pageTop: boolean;
}

/**
 * Resolve which page a section renders on, given the full sections array.
 *
 * - `navigation_mode === "page"` → its own route (`slug`, `pageTop: true`).
 * - hidden child (`hidden_location === "parent"`) → the sub-page owned by the
 *   section whose id is `hidden_parent_id`.
 * - hidden-as-page (`hidden_location === "page"`) → its own sub-page.
 * - everything else (menu / submenu / hidden→main / inline) → the home page
 *   (`slug: null`).
 */
export function sectionRoute(sectionId: string, sections: Section[]): SectionRoute {
  const section = sections.find((s) => s.id === sectionId);
  if (!section) return { slug: null, pageTop: false };

  if (section.navigation_mode === "page" && section.page_slug) {
    return { slug: section.page_slug, pageTop: true };
  }

  if (section.navigation_mode === "hidden") {
    if (section.hidden_location === "parent" && section.hidden_parent_id) {
      const owner = sections.find((s) => s.id === section.hidden_parent_id);
      // The owner is a page-mode page OR a hidden page pinned to its own slug
      // (e.g. a `metadata` page node). Missing the latter sent links to a child
      // of a hidden page to the home page (`/#section-<id>`) instead of
      // `/<slug>#section-<id>`.
      if (owner?.page_slug && sectionOwnsPageUrl(owner)) {
        return { slug: owner.page_slug, pageTop: false };
      }
    }
    if (section.hidden_location === "page" && section.page_slug) {
      return { slug: section.page_slug, pageTop: false };
    }
  }

  return { slug: null, pageTop: false };
}

/**
 * The section that anchors the sub-page at `slug` — the inverse of
 * {@link sectionRoute}. A sub-page exists when a shown section claims the slug
 * either as a "page"-mode section or as a hidden section located on its own page,
 * and no page it is nested under is hidden. Shared so the sub-page renderer and the
 * hosted `/:slug` route (which must 404 instead of soft-rendering an empty shell)
 * agree on what a valid sub-page is. `includeHidden` (the editor preview) also finds
 * a hidden page, so its owner can keep working on it.
 */
export function findSubPageSection(
  sections: Section[],
  slug: string | undefined,
  { includeHidden = false }: { includeHidden?: boolean } = {},
): Section | undefined {
  if (!slug) return undefined;
  const anchor = sections.find(
    (s) =>
      s.page_slug === slug &&
      (includeHidden || s.show) &&
      (s.navigation_mode === "page" ||
        (s.navigation_mode === "hidden" && s.hidden_location === "page")),
  );
  if (!anchor || includeHidden) return anchor;
  return hiddenPageSectionIds(sections).has(anchor.id) ? undefined : anchor;
}

/**
 * The sections the published site shows: `show` on, and not a hidden page, a page
 * nested under one or a section placed on one. The menu source (navbar, app menu,
 * Page menu): filtering on `show` alone would drop a hidden page but promote the
 * pages nested under it to the top level.
 */
export function publishedSections(sections: Section[]): Section[] {
  const hidden = hiddenPageSectionIds(sections);
  return sections.filter((s) => s.show && !hidden.has(s.id));
}

/**
 * The sections the HOME page renders: shown, not a structural `metadata` page node,
 * not a "page"-mode section (own route), and hidden sections only when they are
 * located on the main page. Sorted by `sort_order`. Single source of truth shared
 * by `PublicLanding` (render loop) and the per-route JSON-LD (`sectionsForRoute`).
 */
export function mainPageSections(sections: Section[]): Section[] {
  return sections
    .filter((s) => {
      if (s.type === "metadata") return false;
      if (!s.show) return false;
      if (s.navigation_mode === "page") return false;
      if (s.navigation_mode === "hidden") {
        return !s.hidden_location || s.hidden_location === "main";
      }
      return true;
    })
    .sort((a, b) => a.sort_order - b.sort_order);
}

/**
 * The shown hidden-children hanging off a sub-page's anchor section
 * (`hidden_location === "parent"` + `hidden_parent_id === anchor.id`), sorted by
 * `sort_order`. Shared by `SectionPagePreview` and `sectionsForRoute`.
 */
export function subPageChildSections(sections: Section[], anchor: Section): Section[] {
  return sections
    .filter(
      (s) =>
        s.show &&
        s.navigation_mode === "hidden" &&
        s.hidden_location === "parent" &&
        s.hidden_parent_id === anchor.id,
    )
    .sort((a, b) => a.sort_order - b.sort_order);
}

/**
 * Every section that renders on a route: `slug === null` is the home page,
 * otherwise the sub-page at `slug` (its anchor — unless it is a structural
 * `metadata` page node that renders nothing — followed by its hidden children).
 * Unknown slug → `[]`. Mirrors exactly what `PublicLanding` / `SectionPagePreview`
 * mount, so per-route SEO (FAQPage JSON-LD) agrees with the rendered DOM.
 */
export function sectionsForRoute(sections: Section[], slug: string | null): Section[] {
  if (slug === null) return mainPageSections(sections);
  const anchor = findSubPageSection(sections, slug);
  if (!anchor) return [];
  const children = subPageChildSections(sections, anchor);
  return anchor.type === "metadata" ? children : [anchor, ...children];
}

/** Build the published href for scrolling to a section (page-aware, deep-linkable). */
export function sectionHref(sectionId: string, sections: Section[]): string {
  const { slug } = sectionRoute(sectionId, sections);
  return slug ? `/${slug}#section-${sectionId}` : `/#section-${sectionId}`;
}

interface GoToSectionOptions {
  /** All sections for the page (used to resolve page-mode targets). */
  sections: Section[];
  /** Document the page is rendered into (iframe doc in preview, else global). */
  doc: Document;
  /** Editor preview mode. */
  isPreview?: boolean;
  /** Preview-only: switch the preview pane to a sub-page (or main when null). */
  onPreviewNavigate?: (slug: string | null) => void;
  /**
   * Published site only: react-router's client-side navigate. When provided, a
   * cross-page (or page-mode) target navigates without a full document reload —
   * `use-hash-scroll` finishes the scroll after the SPA route mounts. Falls back
   * to `window.location` when absent.
   */
  navigate?: (to: string) => void;
  /** Called after a successful in-page scroll (e.g. to close the mobile menu). */
  onDone?: () => void;
}

export function goToSection(sectionId: string, options: GoToSectionOptions): void {
  if (!sectionId) return;
  const { sections, doc, isPreview, onPreviewNavigate, navigate, onDone } = options;

  const section = sections.find((s) => s.id === sectionId);

  // (1) Page-mode section — it lives on its own route, so navigate, don't scroll.
  if (section?.navigation_mode === "page" && section.page_slug) {
    if (isPreview) {
      onPreviewNavigate?.(section.page_slug);
      onDone?.();
    } else if (navigate) {
      navigate(`/${section.page_slug}`);
      onDone?.();
    } else {
      window.location.href = `/${section.page_slug}`;
    }
    return;
  }

  // The page this section renders on (null = home).
  const { slug } = sectionRoute(sectionId, sections);

  // Editor preview: resolve the target inside the previewed document.
  if (isPreview) {
    const element = doc.getElementById(`section-${sectionId}`);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
      onDone?.();
    } else if (onPreviewNavigate) {
      // Target isn't on the current preview pane — switch to the pane that owns
      // it (a sub-page slug, or main when null), then scroll once it mounts.
      onPreviewNavigate(slug ?? null);
      onDone?.();
      let attempts = 0;
      const scrollAfterNav = () => {
        const target = doc.getElementById(`section-${sectionId}`);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        } else if (++attempts < 60) {
          requestAnimationFrame(scrollAfterNav);
        }
      };
      requestAnimationFrame(scrollAfterNav);
    } else {
      // Defensive: a "preview" render with no preview-navigation callback and no
      // matching element isn't a real preview iframe (e.g. a published render
      // reusing a preview component). Fall back to real navigation so the link
      // isn't a dead end — `use-hash-scroll` / `ScrollManager` finishes the scroll.
      window.location.href = sectionHref(sectionId, sections);
    }
    return;
  }

  // (3) Production, on a different page than the target — navigate there and let
  // the hash scroll finish after load. Prefer client-side navigation (no reload)
  // when react-router's navigate was threaded in.
  const targetPath = slug ? `/${slug}` : "/";
  if (window.location.pathname !== targetPath) {
    if (navigate) {
      navigate(sectionHref(sectionId, sections));
      onDone?.();
    } else {
      window.location.href = sectionHref(sectionId, sections);
    }
    return;
  }

  // (2) Production, already on the owning page — scroll directly (no reload). Keep
  // the URL fragment in sync so the section stays deep-linkable / back-navigable.
  const element = doc.getElementById(`section-${sectionId}`);
  if (element) {
    element.scrollIntoView({ behavior: "smooth", block: "start" });
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#section-${sectionId}`);
    }
    onDone?.();
  }
}

/**
 * Slug of the nearest ancestor page that owns a URL — where a sub-page's back
 * button goes. URL-less ancestors (dropdown containers) are skipped; `null` when
 * there is none (top-level page → back goes home).
 */
export function parentPageSlug(sections: Section[], page: Section): string | null {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const seen = new Set<string>([page.id]);
  let parentId = page.parent_section_id;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) return null;
    if (parent.show && parent.navigation_mode === "page" && parent.page_slug) return parent.page_slug;
    parentId = parent.parent_section_id;
  }
  return null;
}
