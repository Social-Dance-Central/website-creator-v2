import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { HeroSection } from "@/components/public/hero/HeroSection";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import type { Page, StyleSettings } from "@/types";

/**
 * The hero logo must be served through the responsive-variant CDN helper
 * (cdnImage nearLossless), NOT as the raw upload — a raw multi-megapixel logo
 * PNG shipped straight to the hero was a real image-delivery regression.
 */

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

const LOGO = "https://media.socialdancecentral.com/pages/x/LOGO_OFFICIAL.png";

function Harness({ page }: { page: Page }) {
  const effectiveColors = useEffectiveColors(page);
  return <HeroSection page={page} effectiveColors={effectiveColors} styleSettings={STYLE} />;
}

describe("hero logo — responsive variant delivery", () => {
  it("renders the hero logo through the nearLossless CDN variant, not the raw upload", () => {
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "T",
      hero_layout: "centered",
      show_hero_logo: true,
      logo: LOGO,
    } as Page;

    const { container } = render(<Harness page={page} />);
    const img = [...container.querySelectorAll("img")].find((i) =>
      (i.getAttribute("src") ?? "").includes("LOGO_OFFICIAL"),
    );
    expect(img).toBeDefined();
    // Optimized variant, never the raw original.
    expect(img!.getAttribute("src")).toMatch(/LOGO_OFFICIAL\.png__w\d+\.v2\.nl\.webp$/);
    expect(img!.getAttribute("src")).not.toBe(LOGO);
    expect(img!.getAttribute("decoding")).toBe("async");
  });

  it("does not render a hero logo when show_hero_logo is false", () => {
    const page = { id: "p1", owner_id: "o1", title: "T", hero_layout: "centered", logo: LOGO } as Page;
    const { container } = render(<Harness page={page} />);
    const hasLogo = [...container.querySelectorAll("img")].some((i) =>
      (i.getAttribute("src") ?? "").includes("LOGO_OFFICIAL"),
    );
    expect(hasLogo).toBe(false);
  });
});
