import { describe, it, expect } from "vitest";
import { getTitleSizeClasses } from "@/lib/public/title-heading";
import type { TitleHeadingLevel } from "@/lib/public/title-heading";

describe("getTitleSizeClasses — default variant", () => {
  it("returns h2 classes for undefined level (default fallback)", () => {
    expect(getTitleSizeClasses(undefined, "default")).toBe(
      "text-xl sm:text-2xl md:text-3xl",
    );
  });

  it("returns larger classes for h1 in default variant", () => {
    expect(getTitleSizeClasses("h1", "default")).toBe(
      "text-2xl sm:text-3xl md:text-4xl",
    );
  });

  it("returns medium classes for h2 in default variant", () => {
    expect(getTitleSizeClasses("h2", "default")).toBe(
      "text-xl sm:text-2xl md:text-3xl",
    );
  });

  it("returns smaller classes for h3 in default variant", () => {
    expect(getTitleSizeClasses("h3", "default")).toBe(
      "text-lg sm:text-xl md:text-2xl",
    );
  });

  it("h1 classes are larger than h2 classes (alphabetically larger Tailwind sizes)", () => {
    const h1 = getTitleSizeClasses("h1", "default");
    const h2 = getTitleSizeClasses("h2", "default");
    const h3 = getTitleSizeClasses("h3", "default");
    // Verify ordering by checking h1 includes text-4xl, h2 includes text-3xl, h3 includes text-2xl
    expect(h1).toContain("text-4xl");
    expect(h2).toContain("text-3xl");
    expect(h3).toContain("text-2xl");
  });
});

describe("getTitleSizeClasses — card variant", () => {
  it("returns h2 classes for undefined level in card variant", () => {
    expect(getTitleSizeClasses(undefined, "card")).toBe(
      "text-lg sm:text-xl md:text-2xl",
    );
  });

  it("returns larger classes for h1 in card variant", () => {
    expect(getTitleSizeClasses("h1", "card")).toBe(
      "text-xl sm:text-2xl md:text-3xl",
    );
  });

  it("returns medium classes for h2 in card variant", () => {
    expect(getTitleSizeClasses("h2", "card")).toBe(
      "text-lg sm:text-xl md:text-2xl",
    );
  });

  it("returns smaller classes for h3 in card variant", () => {
    expect(getTitleSizeClasses("h3", "card")).toBe(
      "text-base sm:text-lg md:text-xl",
    );
  });

  it("card h1 size equals default h2 size (card variant is one step smaller)", () => {
    expect(getTitleSizeClasses("h1", "card")).toBe(
      getTitleSizeClasses("h2", "default"),
    );
  });

  it("card h2 size equals default h3 size", () => {
    expect(getTitleSizeClasses("h2", "card")).toBe(
      getTitleSizeClasses("h3", "default"),
    );
  });
});

describe("getTitleSizeClasses — all valid level strings", () => {
  const levels: TitleHeadingLevel[] = ["h1", "h2", "h3"];
  const variants = ["default", "card"] as const;

  for (const variant of variants) {
    for (const level of levels) {
      it(`returns a non-empty string for level=${level} variant=${variant}`, () => {
        expect(getTitleSizeClasses(level, variant)).toBeTruthy();
      });
    }
  }
});
