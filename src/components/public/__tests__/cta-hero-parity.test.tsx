/**
 * Hero ↔ bottom ↔ floating CTA parity for page-node targets.
 *
 * The bottom/floating CTAs resolve their target against the full `page.sections`
 * (via the `cta-props.ts` builders), but the hero used to resolve against the
 * render-filtered list (page nodes stripped), so a "Go to page or section" hero
 * button pointing at a page node produced a dead `/#section-<id>` link while the
 * floating button with the SAME target correctly went to `/slug`. The existing
 * `cta-parity.test.tsx` mocks `HeroSection` out, so nothing caught this — this
 * test renders the REAL hero alongside the real bottom/floating CTAs and asserts
 * all three resolve the same page-node target to the same `/slug`.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});

import { render, within } from "@testing-library/react";
import { HeroSection } from "@/components/public/hero/HeroSection";
import { BottomCTA } from "@/components/public/BottomCTA";
import { FloatingCTA } from "@/components/public/FloatingCTA";
import { buildBottomCtaProps, buildFloatingCtaProps } from "@/lib/public/cta-props";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import type { Page, Section, StyleSettings } from "@/types";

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

const PAGE_NODE = {
  id: "sinscrire",
  type: "metadata",
  label: "S'inscrire",
  show: true,
  sort_order: 5,
  navigation_mode: "page",
  page_slug: "inscription",
  content: {},
} as unknown as Section;

// Main CTA points at the page node; bottom/floating leave their own target blank
// so they inherit the main CTA — exactly the socialdanceclub.fr setup.
const PAGE = {
  id: "p1",
  owner_id: "o1",
  title: "Hero Title",
  sections: [PAGE_NODE],
  main_cta_label: "S'inscrire",
  main_cta_type: "scroll-to-section",
  main_cta_target: "sinscrire",
  show_bottom_cta: true,
  show_floating_cta: true,
} as unknown as Page;

function Harness() {
  const colors = useEffectiveColors(PAGE);
  const bottom = buildBottomCtaProps(PAGE, colors, STYLE);
  const floating = buildFloatingCtaProps(PAGE, colors, STYLE);
  return (
    <>
      {/* Hero receives the render-filtered list (page node stripped), as PublicLanding does. */}
      <div data-testid="hero">
        <HeroSection page={PAGE} effectiveColors={colors} styleSettings={STYLE} sortedSections={[]} />
      </div>
      <div data-testid="bottom">
        <BottomCTA {...bottom} />
      </div>
      <div data-testid="floating">
        <FloatingCTA {...floating} />
      </div>
    </>
  );
}

describe("hero/bottom/floating CTA parity for a page-node target", () => {
  it("resolves the same page node to the same /slug href in all three CTAs", () => {
    const { getByTestId } = render(<Harness />);

    const heroLink = within(getByTestId("hero")).getByRole("link", { name: /inscrire/i });
    const bottomLink = within(getByTestId("bottom")).getByRole("link", { name: /inscrire/i });
    const floatingLink = within(getByTestId("floating")).getByRole("link", { name: /inscrire/i });

    expect(heroLink).toHaveAttribute("href", "/inscription");
    expect(bottomLink).toHaveAttribute("href", "/inscription");
    expect(floatingLink).toHaveAttribute("href", "/inscription");
  });
});
