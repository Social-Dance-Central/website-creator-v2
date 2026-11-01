/**
 * @file page-menu-demo.ts
 * @description `?pagemenu=1|app` fixture for the dev editor harness: an "Info"
 * page with "Venue" and "FAQ" sub-pages, and (with `app`) app-only Page menu
 * sections. Dev-only fixture; never imported by product code.
 */

import type { Section } from "@/types";

/**
 * Real-page harness: `?page_url=<url>` replaces the sample with a page export
 * (`{ page }`, as downloaded from the editor, or a bare page object) once it has
 * loaded — e.g. a JSON dropped under `.context/` (git-ignored, served by Vite at
 * `/.context/<file>`), to check a change against real festival data.
 *
 * Page-menu harness: `?pagemenu=1` adds an "Info" page with "Venue" and "FAQ"
 * sub-pages. `?pagemenu=app` also turns app mode on and adds the (app-only) Page
 * menu sections: one on the home page and one on Info (its sub-pages). Separate
 * from `?app=1` above, which replaces the sample's pages with its own.
 * `&slug=<page>` opens a sub-page in the preview (e.g. `&slug=info`).
 */
export function buildPageMenuDemo(): { sections: Section[]; app: boolean } | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("pagemenu") == null) return null;
  const node = (id: string, label: string, slug: string, sort: number, extra: Record<string, unknown> = {}) =>
    ({ id, type: "metadata", label, show: true, sort_order: sort, layout: "card", navigation_mode: "page", page_slug: slug, content: {}, ...extra }) as unknown as Section;
  const onPage = (id: string, type: string, label: string, parent: string, sort: number, content: Record<string, unknown>) =>
    ({ id, type, label, show: true, sort_order: sort, layout: "card", navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: parent, content }) as unknown as Section;
  const app = params.get("pagemenu") === "app";
  const pageMenus: Section[] = app
    ? [
        { id: "pm-home", type: "page_menu", label: "Explore", show: true, sort_order: 2, layout: "card", navigation_mode: "menu", content: { menu_style: "theme" } } as unknown as Section,
        onPage("pm-info", "page_menu", "Info menu", "node-info", 53, { menu_style: "glass" }),
      ]
    : [];
  return {
    app,
    sections: [
      node("node-info", "Info", "info", 50, { content: { page_subtitle: "Everything you need to know" } }),
      node("node-venue", "Venue", "venue", 51, { parent_section_id: "node-info" }),
      node("node-faq", "FAQ", "faq", 52, { parent_section_id: "node-info" }),
      onPage("venue-about", "about", "Getting there", "node-venue", 54, { text: "<p>Metro L3, Paral·lel.</p>" }),
      ...pageMenus,
    ],
  };
}
