import { describe, it, expect, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useDocumentHead } from "@/hooks/public/use-document-head";

function cleanHead() {
  // Remove all meta tags, dynamic link tags, and reset title
  document.querySelectorAll("meta[name], meta[property], link[rel='icon'], link[rel='canonical'], link[rel='alternate'], link[data-dynamic-font]").forEach((el) => { el.remove(); });
  document.title = "";
}

afterEach(() => {
  cleanHead();
});

describe("useDocumentHead — title", () => {
  it("sets document.title when title is provided", () => {
    renderHook(() => { useDocumentHead({ title: "My Page Title" }); });
    expect(document.title).toBe("My Page Title");
  });

  it("does not change document.title when title is not provided", () => {
    document.title = "Original Title";
    renderHook(() => { useDocumentHead({}); });
    expect(document.title).toBe("Original Title");
  });
});

describe("useDocumentHead — favicon", () => {
  it("creates a link[rel='icon'] when none exists", () => {
    renderHook(() => { useDocumentHead({ favicon: "https://example.com/favicon.ico" }); });
    const favicon = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    expect(favicon).not.toBeNull();
    expect(favicon!.href).toContain("favicon.ico");
  });

  it("updates an existing link[rel='icon'] href", () => {
    const existing = document.createElement("link");
    existing.rel = "icon";
    existing.href = "https://old.example.com/old.ico";
    document.head.appendChild(existing);

    renderHook(() => { useDocumentHead({ favicon: "https://new.example.com/new.ico" }); });
    const favicon = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    expect(favicon!.href).toContain("new.ico");
  });

  it("falls back to SDC default favicon when none is provided", () => {
    renderHook(() => { useDocumentHead({}); });
    const favicon = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    expect(favicon).not.toBeNull();
    expect(favicon!.href).toBeTruthy();
  });
});

describe("useDocumentHead — meta description", () => {
  it("creates a description meta tag when description is provided", () => {
    renderHook(() => { useDocumentHead({ description: "Page description" }); });
    const meta = document.querySelector<HTMLMetaElement>("meta[name='description']");
    expect(meta).not.toBeNull();
    expect(meta!.content).toBe("Page description");
  });

  it("updates the description meta tag when it already exists", () => {
    const existing = document.createElement("meta");
    existing.name = "description";
    existing.content = "Old description";
    document.head.appendChild(existing);

    renderHook(() => { useDocumentHead({ description: "New description" }); });
    const metas = document.querySelectorAll("meta[name='description']");
    expect(metas).toHaveLength(1);
    expect((metas[0] as HTMLMetaElement).content).toBe("New description");
  });
});

describe("useDocumentHead — robots", () => {
  it("sets robots to 'index, follow' by default", () => {
    renderHook(() => { useDocumentHead({}); });
    const meta = document.querySelector<HTMLMetaElement>("meta[name='robots']");
    expect(meta!.content).toBe("index, follow");
  });

  it("sets robots to 'noindex, follow' when robotsIndex is false", () => {
    renderHook(() => { useDocumentHead({ robotsIndex: false }); });
    const meta = document.querySelector<HTMLMetaElement>("meta[name='robots']");
    expect(meta!.content).toBe("noindex, follow");
  });

  it("sets robots to 'index, nofollow' when robotsFollow is false", () => {
    renderHook(() => { useDocumentHead({ robotsFollow: false }); });
    const meta = document.querySelector<HTMLMetaElement>("meta[name='robots']");
    expect(meta!.content).toBe("index, nofollow");
  });

  it("sets robots to 'noindex, nofollow' when both are false", () => {
    renderHook(() => { useDocumentHead({ robotsIndex: false, robotsFollow: false }); });
    const meta = document.querySelector<HTMLMetaElement>("meta[name='robots']");
    expect(meta!.content).toBe("noindex, nofollow");
  });
});

describe("useDocumentHead — open graph tags", () => {
  it("sets og:title and twitter:title when ogTitle is provided", () => {
    renderHook(() => { useDocumentHead({ ogTitle: "OG Title" }); });
    expect(document.querySelector<HTMLMetaElement>("meta[property='og:title']")!.content).toBe("OG Title");
    expect(document.querySelector<HTMLMetaElement>("meta[name='twitter:title']")!.content).toBe("OG Title");
  });

  it("sets og:description and twitter:description when ogDescription is provided", () => {
    renderHook(() => { useDocumentHead({ ogDescription: "OG Desc" }); });
    expect(document.querySelector<HTMLMetaElement>("meta[property='og:description']")!.content).toBe("OG Desc");
    expect(document.querySelector<HTMLMetaElement>("meta[name='twitter:description']")!.content).toBe("OG Desc");
  });

  it("sets og:image and twitter:image when ogImage is provided", () => {
    renderHook(() => { useDocumentHead({ ogImage: "https://example.com/img.png" }); });
    expect(document.querySelector<HTMLMetaElement>("meta[property='og:image']")!.content).toBe("https://example.com/img.png");
    expect(document.querySelector<HTMLMetaElement>("meta[name='twitter:image']")!.content).toBe("https://example.com/img.png");
  });

  it("sets og:type to 'website' by default", () => {
    renderHook(() => { useDocumentHead({}); });
    expect(document.querySelector<HTMLMetaElement>("meta[property='og:type']")!.content).toBe("website");
  });

  it("sets og:type to the provided value", () => {
    renderHook(() => { useDocumentHead({ ogType: "article" }); });
    expect(document.querySelector<HTMLMetaElement>("meta[property='og:type']")!.content).toBe("article");
  });
});

describe("useDocumentHead — canonical URL", () => {
  it("creates link[rel='canonical'] when canonicalUrl is provided", () => {
    renderHook(() => { useDocumentHead({ canonicalUrl: "https://example.com/page" }); });
    const canonical = document.querySelector<HTMLLinkElement>("link[rel='canonical']");
    expect(canonical).not.toBeNull();
    expect(canonical!.href).toBe("https://example.com/page");
  });

  it("removes link[rel='canonical'] when canonicalUrl is not provided but one exists", () => {
    const existing = document.createElement("link");
    existing.rel = "canonical";
    existing.href = "https://example.com/old";
    document.head.appendChild(existing);

    renderHook(() => { useDocumentHead({}); });
    expect(document.querySelector("link[rel='canonical']")).toBeNull();
  });
});

describe("useDocumentHead — twitter card", () => {
  it("sets twitter:card to 'summary_large_image' by default", () => {
    renderHook(() => { useDocumentHead({}); });
    expect(document.querySelector<HTMLMetaElement>("meta[name='twitter:card']")!.content).toBe("summary_large_image");
  });

  it("uses the provided twitterCardType", () => {
    renderHook(() => { useDocumentHead({ twitterCardType: "summary" }); });
    expect(document.querySelector<HTMLMetaElement>("meta[name='twitter:card']")!.content).toBe("summary");
  });
});

describe("useDocumentHead — hreflang (multi-language)", () => {
  it("does not add hreflang links when only one language is enabled", () => {
    renderHook(() => { useDocumentHead({ enabledLanguages: ["en"] }); });
    expect(document.querySelectorAll("link[rel='alternate'][hreflang]")).toHaveLength(0);
  });

  it("adds hreflang links for each language plus x-default when multiple languages", () => {
    renderHook(() => {
      useDocumentHead({
        canonicalUrl: "https://example.com/page",
        enabledLanguages: ["en", "es"],
        defaultLanguage: "en",
        currentLanguage: "en",
      });
    });

    const hreflangs = document.querySelectorAll<HTMLLinkElement>("link[rel='alternate'][hreflang]");
    // 2 languages + 1 x-default = 3
    expect(hreflangs.length).toBe(3);

    const hreflangValues = Array.from(hreflangs).map((l) => l.hreflang);
    expect(hreflangValues).toContain("en");
    expect(hreflangValues).toContain("es");
    expect(hreflangValues).toContain("x-default");
  });

  it("non-default language hreflang href contains ?lang= param", () => {
    renderHook(() => {
      useDocumentHead({
        canonicalUrl: "https://example.com/page",
        enabledLanguages: ["en", "es"],
        defaultLanguage: "en",
        currentLanguage: "en",
      });
    });

    const esLink = Array.from(
      document.querySelectorAll<HTMLLinkElement>("link[rel='alternate'][hreflang]"),
    ).find((l) => l.hreflang === "es");

    expect(esLink!.href).toContain("lang=es");
  });
});

describe("useDocumentHead — Google Fonts loading", () => {
  it("appends a Google Fonts stylesheet link for a non-default heading font", () => {
    renderHook(() => { useDocumentHead({ fontHeading: "Roboto" }); });
    const fontLink = document.querySelector<HTMLLinkElement>("link[data-dynamic-font='typography']");
    expect(fontLink).not.toBeNull();
    expect(fontLink!.href).toContain("fonts.googleapis.com");
    expect(fontLink!.href).toContain("Roboto");
  });

  it("does not append a font link for the default heading font 'Outfit'", () => {
    renderHook(() => { useDocumentHead({ fontHeading: "Outfit" }); });
    const fontLink = document.querySelector("link[data-dynamic-font='typography']");
    expect(fontLink).toBeNull();
  });

  it("does not append a font link for the default body font 'Inter'", () => {
    renderHook(() => { useDocumentHead({ fontBody: "Inter" }); });
    const fontLink = document.querySelector("link[data-dynamic-font='typography']");
    expect(fontLink).toBeNull();
  });

  it("removes the font link on unmount", () => {
    const { unmount } = renderHook(() => { useDocumentHead({ fontHeading: "Lato" }); });
    expect(document.querySelector("link[data-dynamic-font='typography']")).not.toBeNull();
    unmount();
    expect(document.querySelector("link[data-dynamic-font='typography']")).toBeNull();
  });
});
