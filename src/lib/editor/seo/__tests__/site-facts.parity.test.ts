// @vitest-environment node
/**
 * Holds `site-facts.ts` to the export: for every route it lists, the title, description,
 * indexability and structured data it reports must be exactly what `buildRouteHead` (the
 * builder the export prerender uses) emits. site-facts.ts does not import that builder (it
 * would drag the staff app's strings into the editor), so this test is what keeps them equal.
 */
import { describe, it, expect } from "vitest";
import { buildRouteHead } from "@/lib/public/route-head";
import type { Page } from "@/types";
import { collectSiteFacts } from "../site-facts";
import { makeSitePage } from "./fixtures";

function published(page: Page) {
  return collectSiteFacts(page).routes.map((route) => ({
    path: route.path,
    title: route.title,
    description: route.description,
    indexable: route.indexable,
    schemaTypes: route.schemaTypes,
    faqItems: route.faqItems,
  }));
}

function exported(page: Page, paths: string[]) {
  return paths.map((path) => {
    const head = buildRouteHead(path, page, []);
    const faq = head.schemas.find((schema) => schema["@type"] === "FAQPage");
    return {
      path,
      title: head.title ?? "",
      description: head.description ?? "",
      indexable: head.robotsIndex,
      schemaTypes: head.schemas.map((schema) => schema["@type"]),
      faqItems: Array.isArray(faq?.mainEntity) ? faq.mainEntity.length : 0,
    };
  });
}

function withSections(page: Page, sections: unknown[]): Page {
  return { ...page, sections: [...(page.sections ?? []), ...sections] } as unknown as Page;
}

const base = { show: true, layout: "card" };

const VARIANTS: Record<string, Page> = {
  "the sample site": makeSitePage(),
  "no SEO title, description or tagline": makeSitePage({ seo_title: undefined, seo_description: undefined, tagline: undefined }),
  "an empty headline": makeSitePage({ title: "" }),
  "a site kept out of search": makeSitePage({ robots_index: false }),
  "a festival in two languages": makeSitePage({
    business_type: "dance_event",
    start_date: "2027-03-05",
    enabled_languages: ["es", "en"],
    logo: "https://cdn.example/logo.png",
  }),
  "a page node with its own SEO, kept out of search, with a FAQ under it": withSections(makeSitePage(), [
    {
      ...base,
      id: "s-node",
      type: "metadata",
      label: "Campaña",
      sort_order: 10,
      navigation_mode: "page",
      page_slug: "campana",
      content: { advanced_seo: true, seo_title: "Oferta de otoño", seo_description: "Dos meses por uno.", noindex: true },
    },
    {
      ...base,
      id: "s-node-faq",
      type: "info",
      label: "Dudas",
      sort_order: 11,
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "s-node",
      content: { items: [{ title: "¿Hasta cuándo?", content: "<p>Hasta noviembre.</p>" }] },
    },
  ]),
  "a festival with a page about one event": withSections(makeSitePage({ business_type: "dance_event", start_date: "2027-03-05" }), [
    {
      ...base,
      id: "s-event",
      type: "metadata",
      label: "Fiesta de primavera",
      sort_order: 10,
      navigation_mode: "page",
      page_slug: "fiesta",
      content: { event_enabled: true, event_start_date: "2027-03-06", event_city: "Madrid" },
    },
  ]),
  "a page node whose own SEO is switched off": withSections(makeSitePage(), [
    {
      ...base,
      id: "s-off",
      type: "metadata",
      label: "Horarios",
      description: "Clases de lunes a jueves.",
      sort_order: 10,
      navigation_mode: "page",
      page_slug: "horarios",
      content: { advanced_seo: false, seo_title: "Ignorado", noindex: true },
    },
  ]),
  "a legacy page node with overrides and no switch": withSections(makeSitePage(), [
    {
      ...base,
      id: "s-legacy",
      type: "metadata",
      label: "Profesores",
      sort_order: 10,
      navigation_mode: "page",
      page_slug: "profesores",
      content: { seo_description: "Conoce al equipo." },
    },
  ]),
  "a hidden section that is its own page": withSections(makeSitePage(), [
    {
      ...base,
      id: "s-hidden-page",
      type: "about",
      label: "Aviso legal",
      sort_order: 10,
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "aviso-legal",
      content: { text: "<p>Texto legal.</p>" },
    },
  ]),
};

describe("site-facts agrees with the export's head builder", () => {
  it.each(Object.entries(VARIANTS))("for %s", (_name, page) => {
    const routes = published(page);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes).toEqual(exported(page, routes.map((route) => route.path)));
  });

  it("compares a sub-page in every variant, not just the home page", () => {
    for (const [name, page] of Object.entries(VARIANTS)) {
      expect(published(page).length, name).toBeGreaterThan(1);
    }
  });

  it("never lists the staff app's route as a content page", () => {
    const page = withSections(makeSitePage(), [
      { ...base, id: "s-manage", type: "about", label: "Gestión", sort_order: 10, navigation_mode: "page", page_slug: "manage", content: { text: "x" } },
    ]);
    expect(published(page).map((route) => route.path)).toEqual(["/", "/precios"]);
  });
});
