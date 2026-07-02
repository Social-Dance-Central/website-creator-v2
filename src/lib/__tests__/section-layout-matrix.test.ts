import { describe, it, expect } from "vitest";
import {
  getCardGridColumns,
  isCardGridLayout,
  getAllowedLayouts,
  isLayoutAllowed,
  ALL_LAYOUTS,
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
