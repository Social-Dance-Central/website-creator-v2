import { describe, it, expect } from "vitest";
import { metadataContentSchema, pricingContentSchema } from "../section-content";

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

describe("metadataContentSchema hide_nav / hide_footer", () => {
  it("parses the campaign-landing visibility flags", () => {
    const result = metadataContentSchema.safeParse({ hide_nav: true, hide_footer: true });
    expect(result.success).toBe(true);
    expect(result.success && result.data.hide_nav).toBe(true);
    expect(result.success && result.data.hide_footer).toBe(true);
  });

  it("defaults both to undefined when omitted (nav/footer stay visible)", () => {
    const result = metadataContentSchema.safeParse({ seo_title: "Campaign" });
    expect(result.success).toBe(true);
    expect(result.success && result.data.hide_nav).toBeUndefined();
    expect(result.success && result.data.hide_footer).toBeUndefined();
  });

  it("round-trips through passthrough alongside pre-existing content", () => {
    const input = { seo_title: "X", nav_label: "Y", hide_nav: false, hide_footer: true, extra: 1 };
    const result = metadataContentSchema.safeParse(input);
    expect(result.success).toBe(true);
    expect(result.success && result.data).toMatchObject(input);
  });

  it("parses the noindex flag and defaults it to undefined when omitted", () => {
    const on = metadataContentSchema.safeParse({ noindex: true });
    expect(on.success && on.data.noindex).toBe(true);
    const off = metadataContentSchema.safeParse({ seo_title: "Campaign" });
    expect(off.success && off.data.noindex).toBeUndefined();
  });
});
