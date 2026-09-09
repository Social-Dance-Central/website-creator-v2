// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

vi.mock("../../config/env.js", () => ({
  env: {
    R2_ENDPOINT: "",
    R2_ACCESS_KEY: "",
    R2_SECRET_KEY: "",
  } as Record<string, string | undefined>,
}));

import { sanitizeForExport, extractChildPages, extractFormRecipients } from "../webapp-generator.js";

describe("sanitizeForExport", () => {
  it("converts a bare null to undefined", () => {
    expect(sanitizeForExport(null)).toBeUndefined();
  });

  it("preserves primitives", () => {
    expect(sanitizeForExport("hi")).toBe("hi");
    expect(sanitizeForExport(42)).toBe(42);
    expect(sanitizeForExport(true)).toBe(true);
  });

  it("prunes null keys from objects and recurses into nested objects/arrays", () => {
    const input = { a: null, b: { c: null, e: 2 }, d: [null, 1] };
    const result = sanitizeForExport(input);

    // `a` is dropped (null → undefined → pruned); nested `c` dropped too.
    expect(result).toEqual({ b: { e: 2 }, d: [undefined, 1] });
    expect(result).not.toHaveProperty("a");
    expect((result as { b: Record<string, unknown> }).b).not.toHaveProperty("c");
  });
});

describe("extractFormRecipients", () => {
  it("returns an empty array when there are no sections", () => {
    expect(extractFormRecipients({})).toEqual([]);
  });

  it("collects notificationEmail from form sections, normalized and deduped", () => {
    const pageData = {
      sections: [
        { type: "form", content: { notificationEmail: "  Owner@Example.com " } },
        { type: "form", content: { notificationEmail: "owner@example.com" } },
        { type: "form", content: { notificationEmail: "sales@example.com" } },
        { type: "hero", content: { notificationEmail: "ignored@nope.com" } },
        { type: "form", content: {} },
        { type: "form", content: { notificationEmail: "" } },
      ],
    };
    expect(extractFormRecipients(pageData).sort()).toEqual([
      "owner@example.com",
      "sales@example.com",
    ]);
  });

  it("includes translated recipients only for sections that are forms", () => {
    const pageData = {
      sections: [
        { id: "contact", type: "form", content: { notificationEmail: "owner@example.com" } },
        { id: "hero", type: "hero", content: {} },
      ],
      translations: {
        es: {
          sections: {
            contact: { content: { notificationEmail: "  ES@Example.com " } },
            hero: { content: { notificationEmail: "ignored@example.com" } },
            missing: { content: { notificationEmail: "also-ignored@example.com" } },
          },
        },
        fr: {
          sections: {
            contact: { content: { notificationEmail: "OWNER@example.com" } },
          },
        },
      },
    };

    expect(extractFormRecipients(pageData).sort()).toEqual([
      "es@example.com",
      "owner@example.com",
    ]);
  });
});

describe("extractChildPages", () => {
  it("returns [] when there is no sections array", () => {
    expect(extractChildPages({})).toEqual([]);
  });

  it("includes page-mode and hidden/page sections, excludes others", () => {
    const pageData = {
      sections: [
        { id: 1, navigation_mode: "page", page_slug: "about", label: "About" },
        {
          id: 2,
          navigation_mode: "hidden",
          hidden_location: "page",
          page_slug: "secret",
          content: { title: "Secret Page" },
        },
        // excluded: scroll navigation_mode
        { id: 3, navigation_mode: "scroll", page_slug: "contact", label: "Contact" },
        // excluded: show === false
        { id: 4, navigation_mode: "page", page_slug: "hiddenshow", label: "Nope", show: false },
        // excluded: no page_slug
        { id: 5, navigation_mode: "page", label: "NoSlug" },
        // included but missing title → falls back to "Page"
        { id: 6, navigation_mode: "page", page_slug: "untitled" },
      ],
    };

    const result = extractChildPages(pageData);

    expect(result.map((p) => p.slug)).toEqual(["about", "secret", "untitled"]);

    const about = result[0]!;
    expect(about.id).toBe(1);
    expect(about.title).toBe("About");
    expect(about.label).toBe("About");

    // content.title fallback when no label
    expect(result[1]!.title).toBe("Secret Page");

    // missing label + missing content.title → "Page"
    expect(result[2]!.title).toBe("Page");

    // noindex defaults to false when the flag is absent
    result.forEach((p) => { expect(p.noindex).toBe(false); });
  });

  it("propagates the per-subpage noindex flag from content", () => {
    const pageData = {
      sections: [
        { id: 1, navigation_mode: "page", page_slug: "about", label: "About" },
        {
          id: 2,
          navigation_mode: "hidden",
          hidden_location: "page",
          page_slug: "ads-landing",
          label: "Landing",
          content: { noindex: true },
        },
      ],
    };

    const result = extractChildPages(pageData);
    expect(result.find((p) => p.slug === "about")!.noindex).toBe(false);
    expect(result.find((p) => p.slug === "ads-landing")!.noindex).toBe(true);
  });
});
