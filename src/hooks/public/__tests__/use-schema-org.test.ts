import { renderHook } from "@testing-library/react";
import { useSchemaOrg } from "@/hooks/public/use-schema-org";
import type { Page } from "@/types";

const SELECTOR = '[data-schema-org="true"]';

function basePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Title",
    tagline: "My Tagline",
    ...overrides,
  } as Page;
}

function readSchemas(): Record<string, unknown>[] {
  const script = document.querySelector<HTMLScriptElement>(SELECTOR);
  if (!script?.textContent) return [];
  return JSON.parse(script.textContent) as Record<string, unknown>[];
}

describe("useSchemaOrg", () => {
  afterEach(() => {
    document.querySelector(SELECTOR)?.remove();
  });

  it("injects a single ld+json script with the WebSite schema", () => {
    renderHook(() => { useSchemaOrg({ page: basePage() }); });

    const scripts = document.querySelectorAll(SELECTOR);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.getAttribute("type")).toBe("application/ld+json");

    const schemas = readSchemas();
    expect(schemas).toHaveLength(1);
    expect(schemas[0]).toMatchObject({
      "@type": "WebSite",
      name: "My Title",
      description: "My Tagline",
      url: window.location.origin,
    });
    expect(schemas[0]).not.toHaveProperty("inLanguage");
    expect(schemas[0]).not.toHaveProperty("availableLanguage");
  });

  it("prefers seo_title / seo_description for the WebSite schema", () => {
    renderHook(() => {
      useSchemaOrg({
        page: basePage({ seo_title: "SEO Title", seo_description: "SEO Desc" }),
      });
    });

    const [website] = readSchemas();
    expect(website).toMatchObject({ name: "SEO Title", description: "SEO Desc" });
  });

  it("adds Organization schema only when a business name is present", () => {
    renderHook(() => {
      useSchemaOrg({
        page: basePage({
          business_name: "Acme",
          business_description: "We do things",
          business_email: "hi@acme.test",
          business_phone: "+15551234",
          business_address: "1 Main St",
          business_website: "https://acme.test",
          social_links: [
            { platform: "instagram", url: "https://ig.test/acme" },
            { platform: "facebook", url: "https://fb.test/acme" },
          ],
        }),
        logo: "https://acme.test/logo.png",
      });
    });

    const schemas = readSchemas();
    expect(schemas).toHaveLength(2);
    expect(schemas[0]).toEqual({
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Acme",
      description: "We do things",
      url: "https://acme.test",
      logo: "https://acme.test/logo.png",
      email: "hi@acme.test",
      telephone: "+15551234",
      address: { "@type": "PostalAddress", streetAddress: "1 Main St" },
      sameAs: ["https://ig.test/acme", "https://fb.test/acme"],
    });
  });

  it("omits Organization keys whose source is empty", () => {
    renderHook(() => {
      useSchemaOrg({ page: basePage({ business_name: "Acme" }) });
    });

    const [org] = readSchemas();
    expect(org).toBeDefined();
    expect(org!["@type"]).toBe("Organization");
    expect(org).not.toHaveProperty("logo");
    expect(org).not.toHaveProperty("email");
    expect(org).not.toHaveProperty("telephone");
    expect(org).not.toHaveProperty("address");
    expect(org).not.toHaveProperty("sameAs");
    // Falls back to window origin when no business_website is set.
    expect(org!.url).toBe(window.location.origin);
  });

  it("adds availableLanguage only when more than one language is enabled", () => {
    const { rerender } = renderHook(
      (props: { enabledLanguages: string[] }) => {
        useSchemaOrg({
          page: basePage(),
          currentLanguage: "en",
          enabledLanguages: props.enabledLanguages,
        });
      },
      { initialProps: { enabledLanguages: ["en"] } },
    );

    let [website] = readSchemas();
    expect(website!.inLanguage).toBe("en");
    expect(website).not.toHaveProperty("availableLanguage");

    rerender({ enabledLanguages: ["en", "es"] });
    [website] = readSchemas();
    expect(website!.availableLanguage).toEqual([
      { "@type": "Language", name: "en" },
      { "@type": "Language", name: "es" },
    ]);
  });

  it("does not inject when disabled (preview mode)", () => {
    renderHook(() => { useSchemaOrg({ page: basePage(), enabled: false }); });
    expect(document.querySelector(SELECTOR)).toBeNull();
  });

  it("does not inject when page is null", () => {
    renderHook(() => { useSchemaOrg({ page: null }); });
    expect(document.querySelector(SELECTOR)).toBeNull();
  });

  it("removes the script on unmount", () => {
    const { unmount } = renderHook(() => { useSchemaOrg({ page: basePage() }); });
    expect(document.querySelector(SELECTOR)).not.toBeNull();
    unmount();
    expect(document.querySelector(SELECTOR)).toBeNull();
  });
});
