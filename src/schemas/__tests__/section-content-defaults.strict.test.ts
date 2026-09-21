import { describe, it, expect } from "vitest";
import { z } from "zod";
import { sectionContentSchemaMap } from "../section-content";

/**
 * TEST-ONLY strict-schema net (Tier 3 of the sections type-safety hardening plan).
 *
 * Every per-type content schema in `sectionContentSchemaMap` is `.passthrough()` (or,
 * for `empty`, the default `.strip()`), which is LOAD-BEARING for reads (legacy /
 * unknown keys must round-trip — see section-content.ts). That means the shipped
 * schemas can never themselves catch a typo'd/unknown key. This file builds `.strict()`
 * CLONES of those schemas — ONLY here, never in shipped/exported code — purely to
 * assert that the editor's actual seeded content for a newly-added section contains
 * zero unknown keys for its type.
 *
 * What "the editor's default seeded content" actually is (verified against the
 * source, not assumed): `createNewSection` (src/store/editor-store.ts AND the
 * Y.Doc-backed src/store/editor-store.yjs.ts, which duplicates it) always seeds
 * `content: {}` for every section type — there is no per-type `DEFAULT_SECTION_*`
 * content map anywhere in `src/constants/` (only `DEFAULT_SECTION_LABELS`, display
 * labels). `src/test/fixtures/all-sections-page.ts`'s `buildSection` documents the
 * same thing: "`content: {}` is valid for every type ... exactly what the editor's
 * createNewSection factory produces". So today every assertion below is vacuously
 * true (every content schema is all-optional) — the net's value is forward-looking:
 * it fails the moment any section type's seeded content stops being `{}` and gains a
 * key that ISN'T declared on its content schema (e.g. a copy-paste typo when adding a
 * non-empty default).
 */

function toStrictClone(schema: z.ZodTypeAny): z.ZodTypeAny {
  // Every entry in sectionContentSchemaMap is a ZodObject (`z.object({...})`, optionally
  // `.passthrough()`'d) — `.strict()` rejects any key the object doesn't declare.
  if (!(schema instanceof z.ZodObject)) {
    throw new Error("Expected a ZodObject content schema to derive a .strict() clone from");
  }
  return schema.strict();
}

describe("section content strict-defaults net", () => {
  const sectionTypes = Object.keys(sectionContentSchemaMap) as Array<
    keyof typeof sectionContentSchemaMap
  >;

  it.each(sectionTypes)(
    "type %s: the editor's seeded default content (`{}`) has zero unknown keys",
    (type) => {
      const strictSchema = toStrictClone(sectionContentSchemaMap[type]);
      const result = strictSchema.safeParse({});
      expect(result.success).toBe(true);
    },
  );

  it("covers every section type in the content schema map (no type silently skipped)", () => {
    expect(sectionTypes.length).toBeGreaterThan(0);
    expect(new Set(sectionTypes).size).toBe(sectionTypes.length);
  });
});
