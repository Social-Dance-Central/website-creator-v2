/**
 * @file section-navigation.ts
 * @description Shared "go to a section" navigation used by CTAs and the nav menu.
 *
 * A section target can resolve three ways:
 *  1. A "page" section (navigation_mode === "page") lives on its own route — we
 *     navigate to `/<page_slug>` instead of scrolling.
 *  2. An inline section on the current page — scroll to `#section-<id>`.
 *  3. An inline section that lives on the home page but is requested from a
 *     different route — navigate to `/#section-<id>` and let `use-hash-scroll`
 *     finish the scroll after load (production), or switch the preview pane back
 *     to main and retry-scroll (editor preview).
 *
 * This mirrors the logic that already lived in NavigationHeader.scrollToSection
 * so every entry point (main / bottom / floating CTA and the nav menu) behaves
 * identically. The naïve `getElementById(...).scrollIntoView()` the CTAs used
 * before silently failed for cases (1) and (3).
 */

import type { Section } from "@/types";

interface GoToSectionOptions {
  /** All sections for the page (used to resolve page-mode targets). */
  sections: Section[];
  /** Document the page is rendered into (iframe doc in preview, else global). */
  doc: Document;
  /** Editor preview mode. */
  isPreview?: boolean;
  /** Preview-only: switch the preview pane to a sub-page (or main when null). */
  onPreviewNavigate?: (slug: string | null) => void;
  /** Called after a successful in-page scroll (e.g. to close the mobile menu). */
  onDone?: () => void;
}

export function goToSection(sectionId: string, options: GoToSectionOptions): void {
  if (!sectionId) return;
  const { sections, doc, isPreview, onPreviewNavigate, onDone } = options;

  const section = sections.find((s) => s.id === sectionId);

  // (1) Page-mode section — it lives on its own route, so navigate, don't scroll.
  if (section?.navigation_mode === "page" && section.page_slug) {
    if (isPreview) {
      onPreviewNavigate?.(section.page_slug);
      onDone?.();
    } else {
      window.location.href = `/${section.page_slug}`;
    }
    return;
  }

  // Editor preview: resolve the target inside the previewed document.
  if (isPreview) {
    const element = doc.getElementById(`section-${sectionId}`);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
      onDone?.();
    } else if (onPreviewNavigate) {
      // Target isn't on the current preview pane — switch back to main, then
      // scroll once the section mounts.
      onPreviewNavigate(null);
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
      // isn't a dead end — the home page's use-hash-scroll finishes the scroll.
      window.location.href = `/#section-${sectionId}`;
    }
    return;
  }

  // (3) Production, on a different route — defer to the home page hash scroll.
  if (window.location.pathname !== "/") {
    window.location.href = `/#section-${sectionId}`;
    return;
  }

  // (2) Production, already on the home page — scroll directly.
  const element = doc.getElementById(`section-${sectionId}`);
  if (element) {
    element.scrollIntoView({ behavior: "smooth", block: "start" });
    onDone?.();
  }
}
