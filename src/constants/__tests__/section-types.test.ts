/**
 * section-types constants tests.
 *
 * Guards the "deprecated but renderable" split: a deprecated type stays in
 * SECTION_TYPES (so existing sections keep rendering + resolving icon/label) but is
 * filtered out of the regular-site picker groups (so the pickers no longer offer it).
 */
import { describe, it, expect } from "vitest";
import { SECTION_TYPES, SECTION_TYPE_CONFIGS, sectionTypesByCategory } from "../section-types";

const pickerValues = Object.values(sectionTypesByCategory(false))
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

  it("excludes every deprecated type from the regular-site picker groups", () => {
    const deprecated = SECTION_TYPE_CONFIGS.filter((s) => s.deprecated).map((s) => s.value);
    for (const value of deprecated) {
      expect(pickerValues).not.toContain(value);
    }
  });
});

describe("section-types app-mode-only types", () => {
  const FESTIVAL = ["schedule", "teams", "session_list", "page_menu", "app_highlight", "poll", "survey"];
  const values = (appMode: boolean) => Object.values(sectionTypesByCategory(appMode)).flat().map((s) => s.value as string);

  it("marks the festival-app types, the page menu and the highlight app-mode-only", () => {
    expect(SECTION_TYPE_CONFIGS.filter((s) => s.appModeOnly).map((s) => s.value).sort()).toEqual([...FESTIVAL].sort());
  });

  it("offers them only on app-mode pages", () => {
    for (const type of FESTIVAL.filter((t) => t !== "teams")) {
      expect(values(false)).not.toContain(type);
      expect(values(true)).toContain(type);
      expect(pickerValues as string[]).not.toContain(type);
    }
  });

  it("offers the Teams section only with the Teams & scores plugin on", () => {
    const withTeams = (appMode: boolean) =>
      Object.values(sectionTypesByCategory(appMode, new Set(["teams"]))).flat().map((s) => s.value as string);
    expect(values(true)).not.toContain("teams");
    expect(withTeams(true)).toContain("teams");
    expect(withTeams(false)).not.toContain("teams");
  });

  it("keeps every other type in both modes, and never offers deprecated types", () => {
    const regular = values(false);
    expect(Object.values(sectionTypesByCategory(true, new Set(["teams", "my_schedule"]))).flat().map((s) => s.value as string)
      .filter((v) => !FESTIVAL.includes(v))).toEqual(regular);
    for (const s of SECTION_TYPE_CONFIGS.filter((c) => c.deprecated)) expect(values(true)).not.toContain(s.value);
  });
});
