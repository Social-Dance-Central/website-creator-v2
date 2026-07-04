import { describe, it, expect } from "vitest";
import {
  pricingConfiguredColumns,
  pricingEffectiveColumns,
  pricingCardMaxWidthClass,
} from "../pricing-layout";

describe("pricingConfiguredColumns", () => {
  it("returns the configured value for 2 and 4", () => {
    expect(pricingConfiguredColumns(2)).toBe(2);
    expect(pricingConfiguredColumns(4)).toBe(4);
  });

  it("defaults to 3 for undefined or unsupported values", () => {
    expect(pricingConfiguredColumns(undefined)).toBe(3);
    expect(pricingConfiguredColumns(3)).toBe(3);
    expect(pricingConfiguredColumns(5)).toBe(3);
    expect(pricingConfiguredColumns(0)).toBe(3);
  });
});

describe("pricingEffectiveColumns", () => {
  it("caps the configured columns at the tier count", () => {
    expect(pricingEffectiveColumns(2, 4)).toBe(2);
    expect(pricingEffectiveColumns(4, 4)).toBe(4);
    expect(pricingEffectiveColumns(6, 4)).toBe(4);
  });

  it("uses the default of 3 when columns is unset", () => {
    expect(pricingEffectiveColumns(5)).toBe(3);
  });

  it("never returns less than 1", () => {
    expect(pricingEffectiveColumns(0, 4)).toBe(1);
  });
});

describe("pricingCardMaxWidthClass", () => {
  it("widens the card only when 4 columns are effectively rendered", () => {
    expect(pricingCardMaxWidthClass({ tiers: [1, 2, 3, 4], pricingColumns: 4 })).toBe("max-w-[90rem]");
  });

  it("returns undefined when fewer than 4 columns render", () => {
    // 4 selected but only 3 tiers -> effective 3
    expect(pricingCardMaxWidthClass({ tiers: [1, 2, 3], pricingColumns: 4 })).toBeUndefined();
    // default (3) columns
    expect(pricingCardMaxWidthClass({ tiers: [1, 2, 3, 4] })).toBeUndefined();
    // 2 columns
    expect(pricingCardMaxWidthClass({ tiers: [1, 2, 3, 4], pricingColumns: 2 })).toBeUndefined();
  });

  it("handles missing/invalid content defensively", () => {
    expect(pricingCardMaxWidthClass(undefined)).toBeUndefined();
    expect(pricingCardMaxWidthClass(null)).toBeUndefined();
    expect(pricingCardMaxWidthClass({})).toBeUndefined();
  });
});
