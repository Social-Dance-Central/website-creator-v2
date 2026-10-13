/**
 * use-schema-org coverage gaps — FAQPage schema injection, stripHtmlTags logic,
 * update-in-place (existing script), Organisation without description.
 * Complements use-schema-org.test.ts.
 */
import { describe, it, expect, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSchemaOrg } from "@/hooks/public/use-schema-org";
import type { Page, Section } from "@/types";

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

afterEach(() => {
  document.querySelector(SELECTOR)?.remove();
});

// ---------------------------------------------------------------------------
// FAQPage schema
// ---------------------------------------------------------------------------
describe("useSchemaOrg — FAQPage schema", () => {
  it("injects a FAQPage schema when the page has a visible info section with items", () => {
    const page = basePage({
      sections: [
        {
          id: "faq",
          type: "info",
          show: true,
          content: {
            items: [
              { title: "What time does it start?", content: "<p>At 8pm.</p>" },
              { title: "Is parking free?", content: "<p>Yes, it is.</p>" },
            ],
          },
        } as unknown as Section,
      ],
    });

    renderHook(() => { useSchemaOrg({ page, routeSections: page.sections }); });

    const schemas = readSchemas();
    const faq = schemas.find((s) => s["@type"] === "FAQPage");
    expect(faq).toBeDefined();
    expect(faq!["@type"]).toBe("FAQPage");
    const mainEntity = faq!.mainEntity as Array<Record<string, unknown>>;
    expect(mainEntity).toHaveLength(2);
    expect(mainEntity[0]!.name).toBe("What time does it start?");
    expect((mainEntity[0]!.acceptedAnswer as Record<string, unknown>).text).toBe("At 8pm.");
  });

  it("does NOT inject a FAQPage schema when the info section has no items", () => {
    const page = basePage({
      sections: [
        {
          id: "faq",
          type: "info",
          show: true,
          content: { items: [] },
        } as unknown as Section,
      ],
    });

    renderHook(() => { useSchemaOrg({ page, routeSections: page.sections }); });

    const schemas = readSchemas();
    expect(schemas.find((s) => s["@type"] === "FAQPage")).toBeUndefined();
  });

  it("does NOT inject a FAQPage schema when there is no info section", () => {
    const page = basePage({
      sections: [
        { id: "about", type: "about", show: true, content: {} } as unknown as Section,
      ],
    });

    renderHook(() => { useSchemaOrg({ page, routeSections: page.sections }); });

    const schemas = readSchemas();
    expect(schemas.find((s) => s["@type"] === "FAQPage")).toBeUndefined();
  });

  it("strips HTML tags from FAQ question titles", () => {
    const page = basePage({
      sections: [
        {
          id: "faq",
          type: "info",
          show: true,
          content: {
            items: [{ title: "<strong>Question?</strong>", content: "<p>Answer</p>" }],
          },
        } as unknown as Section,
      ],
    });

    renderHook(() => { useSchemaOrg({ page, routeSections: page.sections }); });

    const schemas = readSchemas();
    const faq = schemas.find((s) => s["@type"] === "FAQPage");
    const mainEntity = faq!.mainEntity as Array<Record<string, unknown>>;
    expect(mainEntity[0]!.name).toBe("Question?");
  });

  it("skips FAQ items that have empty title or content after stripping HTML", () => {
    const page = basePage({
      sections: [
        {
          id: "faq",
          type: "info",
          show: true,
          content: {
            items: [
              { title: "", content: "<p>Answer</p>" },
              { title: "Good Q", content: "" },
              { title: "Valid Q", content: "Valid A" },
            ],
          },
        } as unknown as Section,
      ],
    });

    renderHook(() => { useSchemaOrg({ page, routeSections: page.sections }); });

    const schemas = readSchemas();
    const faq = schemas.find((s) => s["@type"] === "FAQPage");
    expect(faq).toBeDefined();
    const mainEntity = faq!.mainEntity as Array<Record<string, unknown>>;
    expect(mainEntity).toHaveLength(1);
    expect(mainEntity[0]!.name).toBe("Valid Q");
  });

  it("builds the FAQPage from routeSections only, never from the whole document", () => {
    const docFaq = {
      id: "doc-faq",
      type: "info",
      show: true,
      content: { items: [{ title: "Home Q", content: "Home A" }] },
    } as unknown as Section;
    const subFaq = {
      id: "sub-faq",
      type: "info",
      show: true,
      content: { items: [{ title: "Sub Q", content: "Sub A" }] },
    } as unknown as Section;
    const page = basePage({ sections: [docFaq, subFaq] });

    // Route without its own info section: no FAQPage, even though the document has two.
    const { unmount } = renderHook(() => { useSchemaOrg({ page, routeSections: [] }); });
    expect(readSchemas().find((s) => s["@type"] === "FAQPage")).toBeUndefined();
    unmount();

    // Omitted routeSections behaves the same (no whole-document fallback).
    const second = renderHook(() => { useSchemaOrg({ page }); });
    expect(readSchemas().find((s) => s["@type"] === "FAQPage")).toBeUndefined();
    second.unmount();

    renderHook(() => { useSchemaOrg({ page, routeSections: [subFaq] }); });
    const faq = readSchemas().find((s) => s["@type"] === "FAQPage");
    expect((faq!.mainEntity as Array<Record<string, unknown>>).map((q) => q.name)).toEqual(["Sub Q"]);
  });

  it("does NOT inject FAQPage when the info section is hidden (show=false)", () => {
    const page = basePage({
      sections: [
        {
          id: "faq",
          type: "info",
          show: false,
          content: {
            items: [{ title: "Q", content: "A" }],
          },
        } as unknown as Section,
      ],
    });

    renderHook(() => { useSchemaOrg({ page, routeSections: page.sections }); });

    const schemas = readSchemas();
    expect(schemas.find((s) => s["@type"] === "FAQPage")).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Update-in-place (reuses existing script tag)
// ---------------------------------------------------------------------------
describe("useSchemaOrg — update-in-place", () => {
  it("updates the existing script tag when the hook re-runs with new page data", () => {
    const { rerender } = renderHook(
      ({ title }: { title: string }) => {
        useSchemaOrg({ page: basePage({ title }) });
      },
      { initialProps: { title: "First Title" } },
    );

    const scriptsBefore = document.querySelectorAll(SELECTOR);
    expect(scriptsBefore).toHaveLength(1);

    rerender({ title: "Second Title" });

    // Still only one script tag
    expect(document.querySelectorAll(SELECTOR)).toHaveLength(1);
    const schemas = readSchemas();
    const website = schemas.find((s) => s["@type"] === "WebSite");
    expect(website!.name).toBe("Second Title");
  });
});

// ---------------------------------------------------------------------------
// Organisation without optional description field
// ---------------------------------------------------------------------------
describe("useSchemaOrg — Organisation without description", () => {
  it("omits description from Organisation schema when neither business_description nor seo_description is set", () => {
    renderHook(() => {
      useSchemaOrg({ page: basePage({ business_name: "Acme Corp" }) });
    });

    const schemas = readSchemas();
    const org = schemas.find((s) => s["@type"] === "Organization");
    expect(org).toBeDefined();
    // description key should be absent (not undefined-as-string)
    expect(Object.prototype.hasOwnProperty.call(org, "description")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// &nbsp; and entity decoding in stripHtmlTags (via FAQ title)
// ---------------------------------------------------------------------------
describe("useSchemaOrg — HTML entity stripping in FAQ titles", () => {
  it("replaces &nbsp; with a space in FAQ item titles", () => {
    const page = basePage({
      sections: [
        {
          id: "faq",
          type: "info",
          show: true,
          content: {
            items: [{ title: "Hello&nbsp;World", content: "Answer here" }],
          },
        } as unknown as Section,
      ],
    });

    renderHook(() => { useSchemaOrg({ page, routeSections: page.sections }); });

    const schemas = readSchemas();
    const faq = schemas.find((s) => s["@type"] === "FAQPage");
    const mainEntity = faq!.mainEntity as Array<Record<string, unknown>>;
    expect(mainEntity[0]!.name).toBe("Hello World");
  });
});
