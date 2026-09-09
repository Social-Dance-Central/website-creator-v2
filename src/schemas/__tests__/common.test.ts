import { describe, it, expect } from "vitest";
import {
  pricingTierSchema,
  socialLinkSchema,
  faqItemSchema,
  formFieldSchema,
  testimonialItemSchema,
} from "../common";

describe("pricingTierSchema", () => {
  it("coerces a numeric string price to a number", () => {
    const result = pricingTierSchema.parse({
      name: "Basic",
      price: "42",
      features: ["Feature 1"],
    });
    expect(result.price).toBe(42);
    expect(typeof result.price).toBe("number");
  });

  it("accepts the legacy 'scroll' ctaType", () => {
    const result = pricingTierSchema.parse({
      name: "Basic",
      price: 10,
      features: [],
      ctaType: "scroll",
    });
    expect(result.ctaType).toBe("scroll");
  });

  it("rejects a price that cannot be coerced to a number", () => {
    const result = pricingTierSchema.safeParse({
      name: "Basic",
      price: "not-a-number",
      features: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("item schema smoke tests", () => {
  it("socialLinkSchema accepts a minimal valid input and rejects a missing field", () => {
    expect(socialLinkSchema.safeParse({ platform: "instagram", url: "https://x.com" }).success).toBe(true);
    expect(socialLinkSchema.safeParse({ platform: "instagram" }).success).toBe(false);
  });

  it("faqItemSchema accepts a minimal valid input and rejects a missing field", () => {
    expect(faqItemSchema.safeParse({ title: "Q", content: "A" }).success).toBe(true);
    expect(faqItemSchema.safeParse({ title: "Q" }).success).toBe(false);
  });

  it("formFieldSchema accepts a minimal valid input and rejects an invalid type enum", () => {
    expect(
      formFieldSchema.safeParse({ id: "f1", label: "Name", type: "text" }).success,
    ).toBe(true);
    expect(
      formFieldSchema.safeParse({ id: "f1", label: "Name", type: "not-a-real-type" }).success,
    ).toBe(false);
  });

  it("testimonialItemSchema accepts a minimal valid input and rejects a missing required field", () => {
    expect(testimonialItemSchema.safeParse({ quote: "Great!" }).success).toBe(true);
    expect(testimonialItemSchema.safeParse({ author: "Someone" }).success).toBe(false);
  });
});
