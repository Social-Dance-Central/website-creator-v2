import { describe, it, expect } from "vitest";
import { serializeHead } from "@/lib/public/head-serialize";
import { buildRouteHead, type HeadModel } from "@/lib/public/route-head";
import { buildSchemaOrgSchemas } from "@/lib/public/schema-org";
import type { Page } from "@/types";

function model(overrides: Partial<HeadModel> = {}): HeadModel {
  return {
    lang: "en",
    title: "My Page",
    description: "Desc",
    canonicalUrl: "https://example.com/page",
    ogTitle: "OG Title",
    ogDescription: "OG Desc",
    ogType: "website",
    twitterCardType: "summary_large_image",
    robotsIndex: true,
    robotsFollow: true,
    enabledLanguages: ["en"],
    defaultLanguage: "en",
    currentLanguage: "en",
    schemas: [],
    ...overrides,
  };
}

describe("serializeHead — core tags", () => {
  it("emits title, description, canonical and og:url with the client selectors", () => {
    const html = serializeHead(model());
    expect(html).toContain("<title>My Page</title>");
    expect(html).toContain('<meta name="description" content="Desc" />');
    expect(html).toContain('<link rel="canonical" href="https://example.com/page" />');
    expect(html).toContain('<meta property="og:url" content="https://example.com/page" />');
    expect(html).toContain('<meta name="robots" content="index, follow" />');
  });

  it("emits a noindex/nofollow robots tag", () => {
    const html = serializeHead(model({ robotsIndex: false, robotsFollow: false }));
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
  });

  it("falls back to the data-dynamic-url placeholder when no canonical is set", () => {
    const html = serializeHead(model({ canonicalUrl: undefined }));
    expect(html).toContain('<link rel="canonical" href="" data-dynamic-url="true" />');
    expect(html).toContain('<meta property="og:url" content="" data-dynamic-url="true" />');
  });

  it("HTML-escapes injected values", () => {
    const html = serializeHead(model({ title: "<x>", ogTitle: 'A"B' }));
    expect(html).toContain("<title>&lt;x&gt;</title>");
    expect(html).toContain('content="A&quot;B"');
    expect(html).not.toContain("<title><x></title>");
  });

  it("emits og:image + twitter:image with data-local-path when an image is set", () => {
    const html = serializeHead(model({ ogImage: "/img/hero.png" }));
    expect(html).toContain(
      '<meta property="og:image" content="/img/hero.png" data-local-path="/img/hero.png" />',
    );
    expect(html).toContain(
      '<meta name="twitter:image" content="/img/hero.png" data-local-path="/img/hero.png" />',
    );
  });
});

describe("serializeHead — hreflang + og:locale (multi-language)", () => {
  const html = serializeHead(
    model({
      canonicalUrl: "https://example.com/page",
      enabledLanguages: ["en", "es"],
      defaultLanguage: "en",
      currentLanguage: "en",
    }),
  );

  it("emits an x-default and per-language alternates with ?lang= for non-default", () => {
    expect(html).toContain(
      '<link rel="alternate" hreflang="en" href="https://example.com/page" />',
    );
    expect(html).toContain(
      '<link rel="alternate" hreflang="es" href="https://example.com/page?lang=es" />',
    );
    expect(html).toContain(
      '<link rel="alternate" hreflang="x-default" href="https://example.com/page" />',
    );
  });

  it("emits og:locale for the current language and og:locale:alternate for the others", () => {
    expect(html).toContain('<meta property="og:locale" content="en_US" />');
    expect(html).toContain('<meta property="og:locale:alternate" content="es_ES" />');
  });

  it("omits hreflang for single-language sites", () => {
    const single = serializeHead(model({ enabledLanguages: ["en"] }));
    expect(single).not.toContain('rel="alternate"');
    expect(single).not.toContain("og:locale");
  });
});

describe("serializeHead — JSON-LD", () => {
  it("emits the schema-org script with the hook's data-schema-org selector", () => {
    const html = serializeHead(
      model({ schemas: [{ "@type": "WebSite", name: "X" }] }),
    );
    expect(html).toContain('<script type="application/ld+json" data-schema-org="true">');
    expect(html).toContain('"@type":"WebSite"');
  });

  it("emits the BlogPosting script into #blog-post-jsonld", () => {
    const html = serializeHead(
      model({ blogPostSchema: { "@type": "BlogPosting", headline: "H" } }),
    );
    expect(html).toContain('<script type="application/ld+json" id="blog-post-jsonld">');
    expect(html).toContain('"@type":"BlogPosting"');
  });

  it("escapes a `<` inside JSON-LD so it cannot break out of the script", () => {
    const html = serializeHead(model({ schemas: [{ name: "</script>" }] }));
    expect(html).not.toContain("</script></script>");
    expect(html).toContain("\\u003c");
  });
});

// ── Parity gate: the baked home JSON-LD must equal the hook's builder output ────
describe("serializeHead ∘ buildRouteHead — JSON-LD parity with buildSchemaOrgSchemas", () => {
  function homePage(): Page {
    return {
      id: "p1",
      owner_id: "o1",
      title: "Studio",
      seo_description: "Best classes",
      canonical_url: "https://example.com",
      business_name: "Acme Dance",
      logo: "/branding/logo.png",
    } as Page;
  }

  it("the data-schema-org payload matches buildSchemaOrgSchemas with the same inputs", () => {
    const page = homePage();
    const head = serializeHead(buildRouteHead("/", page, []));

    const match = head.match(
      /<script type="application\/ld\+json" data-schema-org="true">([\s\S]*?)<\/script>/,
    );
    expect(match).not.toBeNull();
    const baked = JSON.parse((match?.[1] ?? "").replace(/\\u003c/g, "<")) as unknown;

    const expected = buildSchemaOrgSchemas({
      page,
      logo: page.logo,
      currentLanguage: "en",
      enabledLanguages: ["en"],
      origin: "https://example.com",
    });

    expect(baked).toEqual(expected);
  });
});
