/**
 * section-types constants tests.
 *
 * Guards the "deprecated but renderable" split: a deprecated type stays in
 * SECTION_TYPES (so existing sections keep rendering + resolving icon/label) but is
 * filtered out of SECTION_TYPES_BY_CATEGORY (so the pickers no longer offer it).
 */
import { describe, it, expect } from "vitest";
import { SECTION_TYPES, SECTION_TYPE_CONFIGS, SECTION_TYPES_BY_CATEGORY } from "../section-types";

const pickerValues = Object.values(SECTION_TYPES_BY_CATEGORY)
  .flat()
  .map((s) => s.value);

describe("section-types deprecation", () => {
  it("no longer includes the retired legacy gallery type", () => {
    // "gallery" was removed from SectionTypeValue in #346, so compare as a plain
    // string to assert it is truly gone from the runtime list.
    expect(SECTION_TYPES.find((s) => (s.value as string) === "gallery")).toBeUndefined();
    expect(pickerValues as string[]).not.toContain("gallery");
  });

  it("still offers enhanced_gallery in the section pickers", () => {
    expect(pickerValues).toContain("enhanced_gallery");
  });

  it("excludes every deprecated type from SECTION_TYPES_BY_CATEGORY", () => {
    const deprecated = SECTION_TYPE_CONFIGS.filter((s) => s.deprecated).map((s) => s.value);
    for (const value of deprecated) {
      expect(pickerValues).not.toContain(value);
    }
  });
});
