import { describe, it, expect } from "vitest";

import {
  sectionTypeSchema,
  sectionLayoutSchema,
  backgroundTypeSchema,
} from "@/schemas/section";
import {
  SECTION_TYPE_VALUES,
  SECTION_LAYOUT_VALUES,
  SECTION_BG_TYPE_VALUES,
} from "@shared/section-enums";

/**
 * The server collab projection (C4a) cannot import the client Zod schemas, so it
 * reads the enum member lists from `@shared/section-enums`. That shared copy MUST
 * stay in lock-step with the authoritative client schemas, or the projection would
 * hold out (or wrongly send) sections the client would not — a silent divergence in
 * the correctness-critical write path. If `scripts/new-section.ts` adds a type to
 * the Zod enum but not to the shared list (or vice-versa), this fails.
 */
describe("shared section-enum value lists match the client Zod schemas", () => {
  it("SECTION_TYPE_VALUES === sectionTypeSchema.options", () => {
    expect([...SECTION_TYPE_VALUES]).toEqual([...sectionTypeSchema.options]);
  });

  it("SECTION_LAYOUT_VALUES === sectionLayoutSchema.options", () => {
    expect([...SECTION_LAYOUT_VALUES]).toEqual([...sectionLayoutSchema.options]);
  });

  it("SECTION_BG_TYPE_VALUES === backgroundTypeSchema.options", () => {
    expect([...SECTION_BG_TYPE_VALUES]).toEqual([...backgroundTypeSchema.options]);
  });
});
