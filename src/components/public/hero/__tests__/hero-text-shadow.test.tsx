import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { HeroSection } from "@/components/public/hero/HeroSection";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import type { Page, StyleSettings } from "@/types";

/** hero_text_shadow: the title/tagline drop shadow is on by default and off only when === false. */

const STYLE: StyleSettings = {
  animationStyle: "none",
  animationSpeed: "normal",
  ctaAnimationType: "none",
  floatingCtaAnimationType: "none",
  bottomCtaAnimationType: "none",
  sectionAnimationType: "none",
  cardBorderRadius: "md",
  cardShadowIntensity: "normal",
  gradientDirection: "to-br",
  buttonStyle: "solid",
  buttonAnimationType: "none",
  buttonAnimationDefault: false,
  fontHeading: "Inter",
  fontBody: "Inter",
};

function Harness({ page }: { page: Page }) {
  const effectiveColors = useEffectiveColors(page);
  return <HeroSection page={page} effectiveColors={effectiveColors} styleSettings={STYLE} />;
}

const LAYOUTS = ["centered", "left", "stacked", "right", "split"] as const;

describe("hero text shadow", () => {
  it.each(LAYOUTS)("%s layout keeps the drop shadow by default", (hero_layout) => {
    const page = { id: "p1", owner_id: "o1", title: "Hero Title", tagline: "Hero Tagline", hero_layout } as Page;
    const { container } = render(<Harness page={page} />);
    expect(container.querySelector(".drop-shadow-lg")).not.toBeNull();
    expect(container.querySelector(".drop-shadow-md")).not.toBeNull();
  });

  it.each(LAYOUTS)("%s layout drops the shadow when hero_text_shadow is false", (hero_layout) => {
    const page = { id: "p1", owner_id: "o1", title: "Hero Title", tagline: "Hero Tagline", hero_layout, hero_text_shadow: false } as Page;
    const { container } = render(<Harness page={page} />);
    expect(container.querySelector(".drop-shadow-lg")).toBeNull();
    expect(container.querySelector(".drop-shadow-md")).toBeNull();
  });
});
