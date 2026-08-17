import { describe, it, expect } from "vitest";
import { pricingContentSchema } from "../section-content";

describe("pricingContentSchema.pricingColumns", () => {
  it("accepts the supported 2 / 3 / 4 values", () => {
    for (const columns of [2, 3, 4] as const) {
      const result = pricingContentSchema.safeParse({ pricingColumns: columns });
      expect(result.success).toBe(true);
      expect(result.success && result.data.pricingColumns).toBe(columns);
    }
  });

  it("accepts omission (undefined)", () => {
    const result = pricingContentSchema.safeParse({ tiers: [] });
    expect(result.success).toBe(true);
    expect(result.success && result.data.pricingColumns).toBeUndefined();
  });

  it("normalizes an out-of-range legacy value (e.g. 1) to 3 instead of failing", () => {
    // Regression: bulk-built pages can store pricingColumns=1. The renderer treats
    // it as 3, so the schema must not reject it and null the whole page on load.
    const result = pricingContentSchema.safeParse({ pricingColumns: 1 });
    expect(result.success).toBe(true);
    expect(result.success && result.data.pricingColumns).toBe(3);
  });
});
