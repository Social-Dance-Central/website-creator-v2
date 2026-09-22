import { describe, it, expect } from "vitest";
import {
  pricingTierSchema,
  socialLinkSchema,
  faqItemSchema,
  formFieldSchema,
  testimonialItemSchema,
  highlightItemSchema,
  attributeItemSchema,
  linkItemSchema,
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

  it("accepts the canonical 'scroll-to-section' ctaType and rejects the retired 'scroll'", () => {
    const result = pricingTierSchema.parse({
      name: "Basic",
      price: 10,
      features: [],
      ctaType: "scroll-to-section",
    });
    expect(result.ctaType).toBe("scroll-to-section");
    expect(
      pricingTierSchema.safeParse({ name: "Basic", price: 10, features: [], ctaType: "scroll" }).success,
    ).toBe(false);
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

describe("item schema `id` field (Slice 2 — stable ids)", () => {
  it("is optional: every item schema still accepts id-less legacy input", () => {
    expect(highlightItemSchema.safeParse({ text: "Fast" }).success).toBe(true);
    expect(faqItemSchema.safeParse({ title: "Q", content: "A" }).success).toBe(true);
    expect(attributeItemSchema.safeParse({ label: "Accessible" }).success).toBe(true);
    expect(linkItemSchema.safeParse({ label: "Buy", type: "url", target: "/x" }).success).toBe(true);
    expect(testimonialItemSchema.safeParse({ quote: "Great!" }).success).toBe(true);
    expect(pricingTierSchema.safeParse({ name: "Basic", price: 0, features: [] }).success).toBe(true);
  });

  it("preserves a supplied id, round-tripped through parse", () => {
    expect(highlightItemSchema.parse({ id: "h1", text: "Fast" }).id).toBe("h1");
    expect(faqItemSchema.parse({ id: "f1", title: "Q", content: "A" }).id).toBe("f1");
    expect(attributeItemSchema.parse({ id: "a1", label: "Accessible" }).id).toBe("a1");
    expect(linkItemSchema.parse({ id: "l1", label: "Buy", type: "url", target: "/x" }).id).toBe("l1");
    expect(testimonialItemSchema.parse({ id: "t1", quote: "Great!" }).id).toBe("t1");
    expect(pricingTierSchema.parse({ id: "p1", name: "Basic", price: 0, features: [] }).id).toBe("p1");
  });

  it("rejects a non-string id (still typed, just optional)", () => {
    expect(highlightItemSchema.safeParse({ id: 123, text: "Fast" }).success).toBe(false);
  });
});
