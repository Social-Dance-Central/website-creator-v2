/**
 * section-types constants tests.
 *
 * Guards the "deprecated but renderable" split: a deprecated type stays in
 * SECTION_TYPES (so existing sections keep rendering + resolving icon/label) but is
 * filtered out of SECTION_TYPES_BY_CATEGORY (so the pickers no longer offer it).
 */
import { describe, it, expect } from "vitest";
import { SECTION_TYPES, SECTION_TYPES_BY_CATEGORY } from "../section-types";

const pickerValues = Object.values(SECTION_TYPES_BY_CATEGORY)
  .flat()
  .map((s) => s.value);

describe("section-types deprecation", () => {
  it("keeps legacy gallery in SECTION_TYPES for backward compatibility", () => {
    const gallery = SECTION_TYPES.find((s) => s.value === "gallery");
    expect(gallery).toBeDefined();
    expect(gallery!.deprecated).toBe(true);
  });

  it("hides legacy gallery from the section pickers", () => {
    expect(pickerValues).not.toContain("gallery");
  });

  it("still offers enhanced_gallery in the section pickers", () => {
    expect(pickerValues).toContain("enhanced_gallery");
  });

  it("excludes every deprecated type from SECTION_TYPES_BY_CATEGORY", () => {
    const deprecated = SECTION_TYPES.filter((s) => s.deprecated).map((s) => s.value);
    for (const value of deprecated) {
      expect(pickerValues).not.toContain(value);
    }
  });
});
