import { describe, it, expect } from "vitest";
import { parseSection, sectionSchema, sectionTypeSchema, unknownSectionSchema } from "../section";
import { sectionContentSchemaMap } from "../section-content";

const baseFields = {
  id: "sec-1",
  label: "About us",
  show: true,
  sort_order: 0,
  layout: "card" as const,
};

describe("parseSection", () => {
  it("parses a valid discriminated-union section via sectionSchema", () => {
    const result = parseSection({
      ...baseFields,
      type: "about",
      content: { text: "Hello", title: "About" },
    });

    expect(result.type).toBe("about");
    // Typed data: sectionSchema branch narrows `content` to aboutContentSchema's shape.
    expect((result.content as { text?: string }).text).toBe("Hello");
  });

  it("falls back to unknownSectionSchema for an unrecognized type, preserving base fields + content", () => {
    const raw = {
      ...baseFields,
      type: "totally_new_type",
      content: { arbitrary: "data", nested: { a: 1 } },
    };

    const result = parseSection(raw);

    expect(result.type).toBe("totally_new_type");
    expect(result.id).toBe(baseFields.id);
    expect(result.label).toBe(baseFields.label);
    expect(result.show).toBe(baseFields.show);
    expect(result.sort_order).toBe(baseFields.sort_order);
    expect(result.layout).toBe(baseFields.layout);
    expect(result.content).toEqual({ arbitrary: "data", nested: { a: 1 } });

    // Confirm it actually took the unknownSectionSchema path (not the union).
    const unionResult = sectionSchema.safeParse(raw);
    expect(unionResult.success).toBe(false);
    expect(unknownSectionSchema.safeParse(raw).success).toBe(true);
  });

  it("falls back to unknownSectionSchema when a KNOWN type has content that fails its strict schema", () => {
    // pricingContentSchema's `tiers` (via pricingTierSchema) requires `features: string[]`;
    // an object instead of an array should fail the strict union branch. Because every
    // content schema in the union is `.passthrough()` / all-optional at the top level,
    // this specific case only fails if a nested typed field is present and malformed.
    const raw = {
      ...baseFields,
      type: "pricing",
      content: {
        tiers: [{ name: "Basic", price: "not-a-price-but-coerced", features: "not-an-array" }],
      },
    };

    const unionResult = sectionSchema.safeParse(raw);
    expect(unionResult.success).toBe(false);

    const result = parseSection(raw);
    // Degrades to unknownSectionSchema: base fields survive, content is preserved as a record
    // (not validated against pricingContentSchema).
    expect(result.type).toBe("pricing");
    expect(result.content).toEqual(raw.content);
    expect(unknownSectionSchema.safeParse(raw).success).toBe(true);
  });

  it("throws when even unknownSectionSchema's base fields are missing", () => {
    expect(() => parseSection({ type: "about", content: {} })).toThrow();
  });
});

describe("sectionTypeSchema stays in sync with sectionContentSchemaMap", () => {
  it("has exactly the same set of type keys as the content schema map", () => {
    const enumValues = [...sectionTypeSchema.options].sort();
    const mapKeys = Object.keys(sectionContentSchemaMap).sort();
    expect(enumValues).toEqual(mapKeys);
  });
});
