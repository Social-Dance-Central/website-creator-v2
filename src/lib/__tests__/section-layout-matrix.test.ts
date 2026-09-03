import { describe, it, expect } from "vitest";
import {
  getCardGridColumns,
  isCardGridLayout,
  getAllowedLayouts,
  isLayoutAllowed,
  ALL_LAYOUTS,
  getCardSpan,
  supportsCardSpan,
  isSpacerSection,
  getDefaultLayout,
  CARD_GRID_COLUMNS,
  getLineSectionIds,
} from "@/lib/section-layout-matrix";
import type { Section } from "@/types";

function sec(id: string, layout: string, sort_order: number, card_span?: 1 | 2): Section {
  return { id, type: "about", layout, sort_order, card_span } as unknown as Section;
}

describe("card-grid layout helpers", () => {
  it("maps each card-grid layout to its cards-per-row", () => {
    expect(getCardGridColumns("card-half")).toBe(2);
    expect(getCardGridColumns("card-third")).toBe(3);
    expect(getCardGridColumns("card-quarter")).toBe(4);
  });

  it("returns undefined for non-grid layouts", () => {
    expect(getCardGridColumns("card")).toBeUndefined();
    expect(getCardGridColumns("full-width")).toBeUndefined();
    expect(getCardGridColumns("nonsense")).toBeUndefined();
  });

  it("identifies card-grid layouts", () => {
    expect(isCardGridLayout("card-half")).toBe(true);
    expect(isCardGridLayout("card-third")).toBe(true);
    expect(isCardGridLayout("card-quarter")).toBe(true);
    expect(isCardGridLayout("card")).toBe(false);
    expect(isCardGridLayout("full-width")).toBe(false);
  });
});

describe("allowed-layout matrix", () => {
  it("offers all card-grid widths on narrow content sections", () => {
    for (const type of ["about", "highlights", "image", "links", "html_block"]) {
      const allowed = getAllowedLayouts(type);
      expect(allowed).toContain("card-half");
      expect(allowed).toContain("card-third");
      expect(allowed).toContain("card-quarter");
    }
  });

  it("keeps wide/complex sections off the card-grid widths", () => {
    for (const type of ["video", "testimonials", "pricing", "form", "blog", "details", "ticket_tailor"]) {
      expect(isLayoutAllowed(type, "card-half")).toBe(false);
      expect(isLayoutAllowed(type, "card-third")).toBe(false);
      expect(isLayoutAllowed(type, "card-quarter")).toBe(false);
      // ...but still allow the safe baselines.
      expect(isLayoutAllowed(type, "card")).toBe(true);
      expect(isLayoutAllowed(type, "full-width")).toBe(true);
    }
  });

  it("exposes the new layouts in ALL_LAYOUTS", () => {
    expect(ALL_LAYOUTS).toEqual([
      "card",
      "card-half",
      "card-third",
      "card-quarter",
      "full-width",
    ]);
  });
});

// ── Additional branch coverage ────────────────────────────────────────────────

describe("CARD_GRID_COLUMNS constant", () => {
  it("maps card-half to 2, card-third to 3, card-quarter to 4", () => {
    expect(CARD_GRID_COLUMNS["card-half"]).toBe(2);
    expect(CARD_GRID_COLUMNS["card-third"]).toBe(3);
    expect(CARD_GRID_COLUMNS["card-quarter"]).toBe(4);
  });
});

describe("getCardSpan", () => {
  it("always returns 1 for 2-column rows (span not supported)", () => {
    expect(getCardSpan(2, 2)).toBe(1);
    expect(getCardSpan(1, 2)).toBe(1);
    expect(getCardSpan(undefined, 2)).toBe(1);
  });

  it("returns 2 for rawSpan=2 in a 3-column row", () => {
    expect(getCardSpan(2, 3)).toBe(2);
  });

  it("returns 2 for rawSpan=2 in a 4-column row", () => {
    expect(getCardSpan(2, 4)).toBe(2);
  });

  it("returns 1 for rawSpan=1 in any row", () => {
    expect(getCardSpan(1, 3)).toBe(1);
    expect(getCardSpan(1, 4)).toBe(1);
  });

  it("returns 1 for undefined rawSpan in any row", () => {
    expect(getCardSpan(undefined, 3)).toBe(1);
    expect(getCardSpan(undefined, 4)).toBe(1);
  });

  it("clamps span to cols when rawSpan exceeds cols", () => {
    // rawSpan=2, cols=1 → 1-col row, cols < 3, returns 1.
    expect(getCardSpan(2, 1)).toBe(1);
  });
});

describe("supportsCardSpan", () => {
  it("returns true for card-third (3 cols)", () => {
    expect(supportsCardSpan("card-third")).toBe(true);
  });

  it("returns true for card-quarter (4 cols)", () => {
    expect(supportsCardSpan("card-quarter")).toBe(true);
  });

  it("returns false for card-half (2 cols — span not useful)", () => {
    expect(supportsCardSpan("card-half")).toBe(false);
  });

  it("returns false for non-grid layouts", () => {
    expect(supportsCardSpan("card")).toBe(false);
    expect(supportsCardSpan("full-width")).toBe(false);
  });
});

describe("isSpacerSection", () => {
  it("returns true for the empty type", () => {
    expect(isSpacerSection("empty")).toBe(true);
  });

  it("returns false for all other types", () => {
    expect(isSpacerSection("about")).toBe(false);
    expect(isSpacerSection("highlights")).toBe(false);
    expect(isSpacerSection("")).toBe(false);
  });
});

describe("isLayoutAllowed — unknown section type", () => {
  it("returns true for any layout when the section type is unknown (future-proof)", () => {
    expect(isLayoutAllowed("future_section_type", "card")).toBe(true);
    expect(isLayoutAllowed("future_section_type", "card-half")).toBe(true);
    expect(isLayoutAllowed("future_section_type", "full-width")).toBe(true);
  });
});

describe("getAllowedLayouts — unknown section type", () => {
  it("returns ALL_LAYOUTS for an unknown section type", () => {
    expect(getAllowedLayouts("unknown_type")).toEqual(ALL_LAYOUTS);
  });
});

describe("getLineSectionIds", () => {
  it("returns just the section for a non-card-grid layout", () => {
    const sections = [sec("a", "card", 0), sec("b", "full-width", 1)];
    expect(getLineSectionIds(sections, "a")).toEqual(["a"]);
    expect(getLineSectionIds(sections, "b")).toEqual(["b"]);
  });

  it("groups a full 2-up row", () => {
    const sections = [sec("a", "card-half", 0), sec("b", "card-half", 1)];
    expect(getLineSectionIds(sections, "a")).toEqual(["a", "b"]);
    expect(getLineSectionIds(sections, "b")).toEqual(["a", "b"]);
  });

  it("splits a run of 4 card-half sections into two rows of 2", () => {
    const sections = [
      sec("a", "card-half", 0),
      sec("b", "card-half", 1),
      sec("c", "card-half", 2),
      sec("d", "card-half", 3),
    ];
    expect(getLineSectionIds(sections, "c")).toEqual(["c", "d"]);
    expect(getLineSectionIds(sections, "b")).toEqual(["a", "b"]);
  });

  it("honors a wide (span-2) card when packing a 3-up row", () => {
    // span-2 'a' takes 2 of 3 slots, 'b' fills the 3rd → row [a,b]; 'c' starts a new row.
    const sections = [
      sec("a", "card-third", 0, 2),
      sec("b", "card-third", 1),
      sec("c", "card-third", 2),
    ];
    expect(getLineSectionIds(sections, "a")).toEqual(["a", "b"]);
    expect(getLineSectionIds(sections, "c")).toEqual(["c"]);
  });

  it("uses sort_order, not array order, to group", () => {
    const sections = [sec("b", "card-half", 1), sec("a", "card-half", 0)];
    expect(getLineSectionIds(sections, "b")).toEqual(["a", "b"]);
  });
});

describe("getDefaultLayout", () => {
  it("returns 'card' for narrow sections that include it", () => {
    expect(getDefaultLayout("about")).toBe("card");
    expect(getDefaultLayout("highlights")).toBe("card");
  });

  it("returns 'card' for wide sections that include it", () => {
    expect(getDefaultLayout("video")).toBe("card");
    expect(getDefaultLayout("testimonials")).toBe("card");
  });

  it("returns 'card' for unknown section types (all layouts available, card is first match)", () => {
    expect(getDefaultLayout("unknown_xyz")).toBe("card");
  });
});
