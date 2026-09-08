/**
 * v1-import coverage gaps — uncovered convertSection branches:
 * info with text, about with image+items, gallery, highlights, default/unknown type,
 * extraPlacement for hidden_location=main fallback, isBlankHtml edge cases.
 * Complements v1-import.test.ts.
 */
import { describe, it, expect } from "vitest";
import { isV1Export, convertV1Export, type RawSection } from "@/lib/v1-import";

// ---------------------------------------------------------------------------
// isV1Export edge cases
// ---------------------------------------------------------------------------
describe("isV1Export — edge cases", () => {
  it("returns false for null", () => {
    expect(isV1Export(null)).toBe(false);
  });

  it("returns false for a plain string", () => {
    expect(isV1Export("not an object")).toBe(false);
  });

  it("returns false for an empty array", () => {
    expect(isV1Export([])).toBe(false);
  });

  it("returns false for an object with no exportVersion and no numeric ids", () => {
    expect(isV1Export({ sections: [{ id: "uuid-abc", type: "about" }] })).toBe(false);
  });

  it("returns true for a bare array with at least one numeric-id section", () => {
    expect(isV1Export([{ id: 999, type: "gallery" }])).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// info section with text → splits into info + about extra
// ---------------------------------------------------------------------------
describe("convertV1Export — info section with text", () => {
  it("splits an info section that has non-blank text into info + about", () => {
    const input = {
      sections: [
        {
          id: 5000,
          show: true,
          type: "info",
          label: "FAQ",
          layout: "card",
          content: {
            items: [{ title: "Q?", content: "<p>A.</p>" }],
            text: "<p>Some intro text</p>",
          },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    const infos = out.filter((s) => s.type === "info");
    const abouts = out.filter((s) => s.type === "about");

    expect(infos).toHaveLength(1);
    expect(abouts).toHaveLength(1);
    // The extra about gets the text content
    expect((abouts[0]!.content as RawSection).text).toBe("<p>Some intro text</p>");
  });

  it("does NOT split an info section with blank text", () => {
    const input = {
      sections: [
        {
          id: 6000,
          show: true,
          type: "info",
          label: "FAQ",
          layout: "card",
          content: {
            items: [{ title: "Q?", content: "<p>A.</p>" }],
            text: "<p>   </p>",
          },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    expect(out.filter((s) => s.type === "about")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// about section with image → splits into about + image extra
// ---------------------------------------------------------------------------
describe("convertV1Export — about section with image", () => {
  it("splits an about section that has an image into about + image extra", () => {
    const input = {
      sections: [
        {
          id: 7000,
          show: true,
          type: "about",
          label: "About",
          layout: "card",
          content: {
            text: "<p>Bio</p>",
            image: "https://example.com/img.jpg",
          },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    const images = out.filter((s) => s.type === "image");
    expect(images).toHaveLength(1);
  });

  it("splits an about section that has items into about + info extra", () => {
    const input = {
      sections: [
        {
          id: 8000,
          show: true,
          type: "about",
          label: "About",
          layout: "card",
          content: {
            text: "<p>Bio</p>",
            items: [{ title: "Q", content: "A" }],
          },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    const infos = out.filter((s) => s.type === "info");
    expect(infos).toHaveLength(1);
  });

  it("does NOT emit an image extra when about content.image is empty string", () => {
    const input = {
      sections: [
        {
          id: 9000,
          show: true,
          type: "about",
          label: "About",
          layout: "card",
          content: { text: "<p>Bio</p>", image: "" },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    expect(out.filter((s) => s.type === "image")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// gallery section — legacy "gallery" is retired → imported as "enhanced_gallery"
// ---------------------------------------------------------------------------
describe("convertV1Export — gallery section", () => {
  it("imports a legacy gallery as an enhanced_gallery with no extras", () => {
    const input = {
      sections: [
        {
          id: 10000,
          show: true,
          type: "gallery",
          label: "Gallery",
          layout: "card",
          content: { images: ["https://a.com/1.jpg"] },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    expect(out).toHaveLength(1);
    expect(out[0]!.type).toBe("enhanced_gallery");
    expect((out[0]!.content as RawSection).images).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// highlights section — passes through unchanged
// ---------------------------------------------------------------------------
describe("convertV1Export — highlights section", () => {
  it("keeps a highlights section as-is", () => {
    const input = {
      sections: [
        {
          id: 11000,
          show: true,
          type: "highlights",
          label: "Highlights",
          layout: "card",
          content: { highlights: [{ icon: "star", text: "Great!" }] },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    expect(out).toHaveLength(1);
    expect(out[0]!.type).toBe("highlights");
  });
});

// ---------------------------------------------------------------------------
// Unknown / default type — kept as-is
// ---------------------------------------------------------------------------
describe("convertV1Export — unknown type", () => {
  it("passes through an unknown section type without splitting", () => {
    const input = {
      sections: [
        {
          id: 12000,
          show: true,
          type: "future-type",
          label: "Future",
          layout: "card",
          content: { data: "whatever" },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    expect(out).toHaveLength(1);
    expect(out[0]!.type).toBe("future-type");
  });
});

// ---------------------------------------------------------------------------
// extraPlacement — hidden_location=main fallback (nav mode not page/hidden-parent)
// ---------------------------------------------------------------------------
describe("convertV1Export — extraPlacement hidden_location=main fallback", () => {
  it("sets hidden_location=main for extras from a menu-mode section", () => {
    const input = {
      sections: [
        {
          id: 13000,
          show: true,
          type: "button",
          label: "Register",
          layout: "card",
          content: {
            buttonLabel: "Click",
            fields: [{ id: "name", type: "text", label: "Name", required: true }],
          },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    const form = out.find((s) => s.type === "form");
    expect(form).toBeDefined();
    expect(form!.navigation_mode).toBe("hidden");
    expect(form!.hidden_location).toBe("main");
  });
});

// ---------------------------------------------------------------------------
// isBlankHtml edge cases
// ---------------------------------------------------------------------------
describe("convertV1Export — isBlankHtml edge cases", () => {
  it("treats a string of only &nbsp; as blank (no extra about)", () => {
    const input = {
      sections: [
        {
          id: 14000,
          show: true,
          type: "info",
          label: "FAQ",
          layout: "card",
          content: {
            items: [{ title: "Q", content: "A" }],
            text: "&nbsp;",
          },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    expect(out.filter((s) => s.type === "about")).toHaveLength(0);
  });

  it("treats a non-string text field as blank (no extra about)", () => {
    const input = {
      sections: [
        {
          id: 15000,
          show: true,
          type: "info",
          label: "FAQ",
          layout: "card",
          content: {
            items: [{ title: "Q", content: "A" }],
            text: 42,
          },
          navigation_mode: "menu",
          sort_order: 0,
        },
      ],
    };

    const out = convertV1Export(input);
    expect(out.filter((s) => s.type === "about")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// convertV1Export handles array-form input
// ---------------------------------------------------------------------------
describe("convertV1Export — array input", () => {
  it("accepts a bare array (without wrapper object) as input", () => {
    const input = [
      {
        id: 16000,
        show: true,
        type: "about",
        label: "About",
        layout: "card",
        content: { text: "<p>Hello</p>" },
        navigation_mode: "menu",
        sort_order: 0,
      },
    ];

    const out = convertV1Export(input);
    expect(out).toHaveLength(1);
    expect(out[0]!.type).toBe("about");
  });
});
