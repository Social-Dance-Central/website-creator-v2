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
} from "@/lib/section-layout-matrix";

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
