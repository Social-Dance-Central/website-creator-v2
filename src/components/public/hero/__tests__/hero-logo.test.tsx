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

  it("shows the logo caption under the logo, only while the logo is shown", () => {
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "T",
      hero_layout: "centered",
      show_hero_logo: true,
      logo: LOGO,
      hero_logo_caption: "presents",
    } as Page;
    const { container, getByText, rerender } = render(<Harness page={page} />);
    const caption = getByText("presents");
    // Same block as the logo image, after it.
    const logo = container.querySelector("img[src*='LOGO_OFFICIAL']")!;
    expect(caption.parentElement).toBe(logo.parentElement);
    expect(logo.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    rerender(<Harness page={{ ...page, show_hero_logo: false }} />);
    expect(container.textContent).not.toContain("presents");
  });

  it("renders no caption element for a blank caption", () => {
    const page = {
      id: "p1", owner_id: "o1", title: "T", hero_layout: "centered",
      show_hero_logo: true, logo: LOGO, hero_logo_caption: "   ",
    } as Page;
    const { container } = render(<Harness page={page} />);
    const logo = container.querySelector("img[src*='LOGO_OFFICIAL']")!;
    expect(logo.parentElement!.querySelector("p")).toBeNull();
  });

  it("adds no trailing margin when the logo is the last visible thing (hidden info stays sr-only)", () => {
    const page = {
      id: "p1", owner_id: "o1", title: "T", tagline: "Tag", location_text: "Amsterdam",
      start_date: "2026-11-27", hero_layout: "centered", show_hero_logo: true, logo: LOGO,
      show_hero_title: false, show_hero_tagline: false, show_hero_location: false, show_hero_dates: false,
      show_hero_buttons: false,
    } as Page;
    const { container, getByText } = render(<Harness page={page} />);
    const logoBlock = container.querySelector("img[src*='LOGO_OFFICIAL']")!.parentElement!;
    expect(logoBlock.className).not.toContain("mb-8");
    // The location/dates row keeps its sr-only text but drops its margin.
    const infoRow = getByText("Amsterdam").closest("div")!.parentElement!;
    expect(infoRow.className).not.toContain("mb-10");

    // With a visible title below, the logo keeps its spacing.
    const { container: withTitle } = render(<Harness page={{ ...page, show_hero_title: true }} />);
    expect(withTitle.querySelector("img[src*='LOGO_OFFICIAL']")!.parentElement!.className).toContain("mb-8");
  });
});
