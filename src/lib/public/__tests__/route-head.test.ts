import { describe, it, expect } from "vitest";
import { buildRouteHead } from "@/lib/public/route-head";
import { buildSchemaOrgSchemas } from "@/lib/public/schema-org";
import { mainPageSections } from "@/lib/public/section-navigation";
import type { BlogPost, Page, Section } from "@/types";

function basePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Home Title",
    seo_description: "Home description",
    canonical_url: "https://example.com",
    ...overrides,
  } as Page;
}

function post(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    id: "b1",
    page_id: "page-1",
    slug: "hello-world",
    title: "Hello World",
    content: "body",
    featured_image: null,
    excerpt: "An excerpt",
    author: "Jane",
    published: true,
    published_at: "2026-01-01",
    created_at: "2026-01-01",
    updated_at: "2026-01-02",
    ...overrides,
  } as BlogPost;
}

describe("buildRouteHead — organizer screen (/manage)", () => {
  it("shares as the staff app with its icon, never as the festival, and stays out of search", () => {
    const model = buildRouteHead("/manage", basePage({ app_short_name: "BB", seo_image: "https://cdn.example/poster.jpg", og_title: "Festival" }), []);
    expect(model).toMatchObject({
      title: "BB Staff",
      ogTitle: "BB Staff",
      ogImage: "https://example.com/manage-icons/icon-512.png",
      ogImageAlt: "BB Staff",
      twitterCardType: "summary",
      robotsIndex: false,
      robotsFollow: false,
      canonicalUrl: "https://example.com/manage",
      schemas: [],
    });
    expect(model.ogDescription).toBe("Organizer screen: sign in and scan wristbands at the entrance.");
  });

  it("names it by app_manage_name, in the site language, with a site-relative image without a canonical URL", () => {
    const model = buildRouteHead("/manage", basePage({ canonical_url: "", app_manage_name: "BB Door", default_language: "es" }), []);
    expect(model).toMatchObject({ ogTitle: "BB Door", ogImage: "/manage-icons/icon-512.png", canonicalUrl: undefined });
    expect(model.ogDescription).toContain("escanea pulseras");
  });
});

describe("buildRouteHead — home (/)", () => {
  it("uses the page title + description and canonical base/", () => {
    const model = buildRouteHead("/", basePage(), []);
    expect(model.title).toBe("Home Title");
    expect(model.description).toBe("Home description");
    expect(model.canonicalUrl).toBe("https://example.com/");
    expect(model.robotsIndex).toBe(true);
    expect(model.lang).toBe("en");
    expect(model.schemas.some((s) => s["@type"] === "WebSite")).toBe(true);
  });

  it("has a title of its own when one is set, also for sharing, and the headline otherwise", () => {
    const model = buildRouteHead("/", basePage({ home_seo_title: " Dance classes in Leeds | Home Title " }), []);
    expect(model.title).toBe("Dance classes in Leeds | Home Title");
    expect(buildRouteHead("/", basePage({ home_seo_title: "  " }), []).title).toBe("Home Title");
  });

  it("falls back to 'Website' and leaves canonical undefined without a base", () => {
    const model = buildRouteHead("/", basePage({ title: "", canonical_url: "" }), []);
    expect(model.title).toBe("Website");
    expect(model.canonicalUrl).toBeUndefined();
  });

  it("repairs a malformed canonical_url via the shared normalizer", () => {
    const model = buildRouteHead("/", basePage({ canonical_url: "https:/example.com" }), []);
    expect(model.canonicalUrl).toBe("https://example.com/");
  });
});

describe("buildRouteHead — section (/<slug>)", () => {
  const sections = [
    {
      id: "s1",
      type: "about",
      show: true,
      page_slug: "classes",
      navigation_mode: "page",
      label: "Classes",
      description: "Our classes",
    },
  ] as unknown as Section[];

  it("derives the sub-page title/description and canonical base/slug", () => {
    const model = buildRouteHead("/classes", basePage({ sections }), []);
    expect(model.title).toBe("Classes | Home Title");
    expect(model.description).toBe("Our classes");
    expect(model.canonicalUrl).toBe("https://example.com/classes");
    expect(model.robotsIndex).toBe(true);
  });

  it("honors a per-page noindex when Advanced SEO is enabled on the metadata section", () => {
    const metaSections = [
      {
        id: "m1",
        type: "metadata",
        show: true,
        page_slug: "ads",
        navigation_mode: "page",
        label: "Ads Landing",
        content: { advanced_seo: true, seo_title: "Ads", noindex: true },
      },
    ] as unknown as Section[];
    const model = buildRouteHead("/ads", basePage({ sections: metaSections }), []);
    expect(model.title).toBe("Ads");
    expect(model.robotsIndex).toBe(false);
  });

  // Regression (rolerotationacademymadrid.com/brrave): a ticket page shared on
  // WhatsApp showed the site's generic banner instead of the event's logo.
  it("shares the page's own image (Advanced SEO) instead of the site's banner", () => {
    const metaSections = [
      {
        id: "m1",
        type: "metadata",
        show: true,
        page_slug: "brrave",
        navigation_mode: "page",
        label: "Brrave",
        content: { advanced_seo: true, seo_title: "Brrave", seo_image: "https://cdn.example/brrave-logo.png" },
      },
    ] as unknown as Section[];
    const page = basePage({ sections: metaSections, seo_image: "https://cdn.example/site-banner.jpg", og_image_alt: "Site banner" });
    const model = buildRouteHead("/brrave", page, []);
    expect(model.ogImage).toBe("https://cdn.example/brrave-logo.png");
    expect(model.ogImageAlt).toBe("Brrave");
    // The home keeps the site-wide image.
    expect(buildRouteHead("/", page, []).ogImage).toBe("https://cdn.example/site-banner.jpg");
  });

  it("keeps the site's image when the page has none or Advanced SEO is off", () => {
    const withImage = (content: Record<string, unknown>) =>
      basePage({
        seo_image: "https://cdn.example/site-banner.jpg",
        og_image_alt: "Site banner",
        sections: [
          { id: "m1", type: "metadata", show: true, page_slug: "x", navigation_mode: "page", label: "X", content },
        ] as unknown as Section[],
      });
    const off = buildRouteHead("/x", withImage({ advanced_seo: false, seo_image: "https://cdn.example/own.png" }), []);
    expect(off.ogImage).toBe("https://cdn.example/site-banner.jpg");
    expect(off.ogImageAlt).toBe("Site banner");
    const empty = buildRouteHead("/x", withImage({ advanced_seo: true, seo_image: "  " }), []);
    expect(empty.ogImage).toBe("https://cdn.example/site-banner.jpg");
  });
});

describe("buildRouteHead — blog index (/blog)", () => {
  it("uses the editable landing's SEO, canonical and noindex instead of the native defaults", () => {
    const page = basePage({ sections: [{ id: "blog", type: "metadata", show: true,
      navigation_mode: "page", page_slug: "blog", label: "Health journal",
      content: { advanced_seo: true, seo_title: "Custom Blog", seo_description: "Custom description",
        canonical_url: "https://example.com/journal", noindex: true },
    }] as Section[] });
    const model = buildRouteHead("/blog", page, [post()]);
    expect(model.title).toBe("Custom Blog");
    expect(model.description).toBe("Custom description");
    expect(model.ogTitle).toBe("Custom Blog");
    expect(model.canonicalUrl).toBe("https://example.com/journal");
    expect(model.robotsIndex).toBe(false);
  });

  it("honors a hidden-in-menu landing and falls back to its label with Advanced SEO off", () => {
    const page = basePage({ sections: [{ id: "blog", type: "metadata", show: true,
      navigation_mode: "hidden", hidden_location: "page", page_slug: "blog", label: "Health journal",
      content: { advanced_seo: false, seo_title: "Ignore", noindex: true },
    }] as Section[] });
    const model = buildRouteHead("/blog", page, []);
    expect(model.title).toBe("Health journal | Home Title");
    expect(model.robotsIndex).toBe(true);
  });

  it("builds a Blog title/description and canonical base/blog", () => {
    const model = buildRouteHead("/blog", basePage(), [post()]);
    expect(model.title).toBe("Blog - Home Title");
    expect(model.description).toBe("Home description");
    expect(model.canonicalUrl).toBe("https://example.com/blog");
  });
});

describe("buildRouteHead — blog post (/blog/<slug>)", () => {
  it("builds the post title/canonical and a BlogPosting schema", () => {
    const model = buildRouteHead("/blog/hello-world", basePage(), [post()]);
    expect(model.title).toBe("Hello World | Home Title");
    expect(model.description).toBe("An excerpt");
    expect(model.canonicalUrl).toBe("https://example.com/blog/hello-world");
    expect(model.blogPostSchema).toMatchObject({
      "@type": "BlogPosting",
      headline: "Hello World",
      url: "https://example.com/blog/hello-world",
    });
  });

  it("uses the post's seo_title verbatim (no site-title suffix) when set", () => {
    const model = buildRouteHead("/blog/hello-world", basePage(),
      [post({ seo_title: "Suelo pélvico posparto: guía completa" })]);
    expect(model.title).toBe("Suelo pélvico posparto: guía completa");
  });

  it("appends the short business_name instead of the long site title when seo_title is unset", () => {
    const model = buildRouteHead("/blog/hello-world",
      basePage({ business_name: "Clínica Ando" }), [post()]);
    expect(model.title).toBe("Hello World | Clínica Ando");
  });

  it("leaves fields undefined when the slug matches no published post", () => {
    const model = buildRouteHead("/blog/missing", basePage(), [post()]);
    expect(model.title).toBeUndefined();
    expect(model.canonicalUrl).toBeUndefined();
    expect(model.blogPostSchema).toBeUndefined();
  });
});

describe("buildRouteHead — languages", () => {
  it("derives enabledLanguages/defaultLanguage and prerenders the default language", () => {
    const model = buildRouteHead(
      "/",
      basePage({ default_language: "es", enabled_languages: ["es", "en"] }),
      [],
    );
    expect(model.defaultLanguage).toBe("es");
    expect(model.currentLanguage).toBe("es");
    expect(model.lang).toBe("es");
    expect(model.enabledLanguages).toEqual(["es", "en"]);
  });
});

describe("buildRouteHead — route-scoped FAQPage JSON-LD", () => {
  const faq = (id: string, q: string, extra: Record<string, unknown> = {}) =>
    ({
      id,
      type: "info",
      show: true,
      label: q,
      sort_order: 0,
      content: { items: [{ title: q, content: `${q} answer` }] },
      ...extra,
    }) as unknown as Section;
  const names = (schemas: Array<Record<string, unknown>>) =>
    (schemas.find((s) => s["@type"] === "FAQPage")?.mainEntity as Array<{ name: string }> | undefined)?.map(
      (q) => q.name,
    );

  const sections = [
    faq("home-faq", "Home Q", { navigation_mode: "menu", sort_order: 1 }),
    // Page-node (metadata) anchor for /clinica: renders nothing itself, its content hangs off it.
    {
      id: "p-clinica",
      type: "metadata",
      show: true,
      label: "Clínica",
      page_slug: "clinica",
      navigation_mode: "page",
      sort_order: 2,
      content: {},
    } as unknown as Section,
    faq("clinica-faq", "Clinica Q", {
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "p-clinica",
      sort_order: 3,
    }),
    faq("clinica-faq-2", "Clinica Q2", {
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "p-clinica",
      sort_order: 4,
    }),
    {
      id: "p-contacto",
      type: "metadata",
      show: true,
      label: "Contacto",
      page_slug: "contacto",
      navigation_mode: "page",
      sort_order: 5,
      content: {},
    } as unknown as Section,
    // An info section that is itself a page anchor (not metadata) renders on its own route.
    faq("faq-page", "Page Q", { page_slug: "faq", navigation_mode: "page", sort_order: 6 }),
    faq("hidden-faq", "Hidden Q", {
      show: false,
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "p-contacto",
      sort_order: 7,
    }),
  ];
  const page = basePage({ sections });

  it("home: FAQ from the sections rendered on the main page only", () => {
    expect(names(buildRouteHead("/", page, []).schemas)).toEqual(["Home Q"]);
  });

  it("sub-page: its own hidden children, concatenated, never the home FAQ", () => {
    expect(names(buildRouteHead("/clinica", page, []).schemas)).toEqual(["Clinica Q", "Clinica Q2"]);
  });

  it("sub-page whose anchor is itself an info section uses that section", () => {
    expect(names(buildRouteHead("/faq", page, []).schemas)).toEqual(["Page Q"]);
  });

  it("sub-page without visible info sections emits NO FAQPage (not the document's first)", () => {
    const { schemas } = buildRouteHead("/contacto", page, []);
    expect(schemas.some((s) => s["@type"] === "FAQPage")).toBe(false);
    expect(schemas.some((s) => s["@type"] === "WebSite")).toBe(true);
  });

  it("unknown slug emits no FAQPage", () => {
    expect(names(buildRouteHead("/nope", page, []).schemas)).toBeUndefined();
  });

  it("blog index and blog posts never emit a FAQPage", () => {
    expect(names(buildRouteHead("/blog", page, []).schemas)).toBeUndefined();
    expect(names(buildRouteHead("/blog/hello-world", page, [post()]).schemas)).toBeUndefined();
  });

  it("agrees with the hydration builder args: home sections = mainPageSections", () => {
    const model = buildRouteHead("/", page, []);
    const hydrated = buildSchemaOrgSchemas({
      page,
      sections: mainPageSections(sections),
      currentLanguage: "en",
      enabledLanguages: ["en"],
      origin: "https://example.com",
    });
    expect(names(hydrated)).toEqual(names(model.schemas));
  });
});
