import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { HeroSection } from "@/components/public/hero/HeroSection";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import type { Page, Section, StyleSettings } from "@/types";

/**
 * Regression: a hero CTA set to "Go to page or section" pointing at a PAGE node
 * must resolve to that page's `/slug`, not a dead `/#section-<id>` fragment.
 *
 * The bug: PublicLanding hands HeroSection the render-filtered `sortedSections`,
 * which strips page nodes (type "metadata" / navigation_mode "page"). The hero
 * resolved its CTAs against that filtered list, so a page-node target was never
 * found and fell through to `/#section-<id>` — the "S'inscrire" hero button on
 * socialdanceclub.fr went nowhere while the identically-configured floating
 * button (resolving against the full `page.sections`) worked. The hero now
 * resolves against `page.sections` too, matching the bottom/floating CTAs.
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

// The "S'inscrire" page node — a structural page section that owns its own route.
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

function basePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "p1",
    owner_id: "o1",
    title: "Hero Title",
    tagline: "Hero Tagline",
    // Full section list includes the page node (mirrors page.sections).
    sections: [PAGE_NODE],
    main_cta_label: "S'inscrire",
    main_cta_type: "scroll-to-section",
    main_cta_target: "sinscrire",
    ...overrides,
  } as Page;
}

function Harness({ page, sortedSections }: { page: Page; sortedSections?: Section[] }) {
  const effectiveColors = useEffectiveColors(page);
  return (
    <HeroSection
      page={page}
      effectiveColors={effectiveColors}
      styleSettings={STYLE}
      sortedSections={sortedSections}
    />
  );
}

describe("hero CTA page-link resolution", () => {
  it("resolves a page-node CTA target to its /slug even when the render list omits the page node", () => {
    // Mimic PublicLanding: the render-filtered list (page nodes stripped) is what
    // the hero receives as `sortedSections`. CTA resolution must NOT depend on it.
    const { getByRole } = render(<Harness page={basePage()} sortedSections={[]} />);

    const link = getByRole("link", { name: /inscrire/i });
    expect(link).toHaveAttribute("href", "/inscription");
  });

  it("resolves the same /slug when no filtered render list is supplied", () => {
    const { getByRole } = render(<Harness page={basePage()} />);

    const link = getByRole("link", { name: /inscrire/i });
    expect(link).toHaveAttribute("href", "/inscription");
  });
});
