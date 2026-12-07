/**
 * Three-shell CTA parity gate.
 *
 * The bottom / floating CTA prop bags used to be hand-built in every public
 * shell and had drifted: the sub-page shells hardcoded a blue→purple background
 * gradient and (on the hosted `/:slug` route) ignored both `bottomCtaAnimationType`
 * and "animations off". The SAME page therefore showed a different CTA on `/`
 * than on `/<slug>`. All three shells now build their props with
 * `buildBottomCtaProps` / `buildFloatingCtaProps`; this test renders the same
 * page through each shell and asserts the captured props are identical.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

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

import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import type { Page, Section } from "@/types";

const { bottomProps, floatingProps } = vi.hoisted(() => ({
  bottomProps: [] as Record<string, unknown>[],
  floatingProps: [] as Record<string, unknown>[],
}));

vi.mock("@/components/public/BottomCTA", () => ({
  BottomCTA: (props: Record<string, unknown>) => {
    bottomProps.push(props);
    return <div data-testid="bottom-cta" />;
  },
}));
vi.mock("@/components/public/FloatingCTA", () => ({
  FloatingCTA: (props: Record<string, unknown>) => {
    floatingProps.push(props);
    return <div data-testid="floating-cta" />;
  },
}));
vi.mock("@/components/public/sections/SectionRenderer", () => ({
  SectionRenderer: () => <div data-testid="section-renderer" />,
}));
vi.mock("@/components/public/hero/HeroSection", () => ({
  HeroSection: () => <div data-testid="hero-section" />,
}));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));
vi.mock("@/hooks/public/use-document-head", () => ({ useDocumentHead: vi.fn() }));

import { PublicLanding } from "@/components/public/PublicLanding";
import { SectionPagePreview } from "@/components/public/SectionPagePreview";
import SectionPage from "@/pages/SectionPage";

const SUB_PAGE_SECTION = {
  id: "anchor",
  type: "about",
  label: "Programme",
  show: true,
  sort_order: 0,
  layout: "card",
  navigation_mode: "page",
  page_slug: "programme",
  background_type: "default",
  content: {},
} as unknown as Section;

/** A page whose CTA settings exercise every branch of the prop builders. */
const PAGE = {
  id: "page-1",
  owner_id: "owner-1",
  title: "Aurora",
  color_primary: "#0F766E",
  color_accent: "#F59E0B",
  // Animations off page-wide — every CTA must render animationType "none".
  animation_style: "none",
  cta_animation_type: "bounce",
  main_cta_label: "Main CTA",
  main_cta_type: "url",
  main_cta_target: "https://example.com/main",
  show_bottom_cta: true,
  bottom_cta_all_pages: true,
  // Blank bottom label/target → both inherit from the main CTA.
  bottom_cta_heading: "Ready?",
  bottom_cta_bg_type: "gradient",
  show_floating_cta: true,
  floating_cta_all_pages: true,
  floating_cta_label: "Float",
  floating_cta_type: "whatsapp",
  floating_cta_target: "+34600000000",
  // Shown as the WhatsApp logo: every shell must agree on the icon too.
  floating_cta_social_icon: true,
  sections: [SUB_PAGE_SECTION],
} as unknown as Page;

/** Props minus the per-shell click handler (bound to each shell's own hook). */
function displayProps(props: Record<string, unknown> | undefined): Record<string, unknown> {
  const rest = { ...props };
  delete rest.onCTAClick;
  return rest;
}

describe("bottom/floating CTA parity across the three public shells", () => {
  beforeEach(() => {
    bottomProps.length = 0;
    floatingProps.length = 0;
  });

  it("passes identical CTA props on the home page, the sub-page and the hosted route", () => {
    render(
      <MemoryRouter>
        <PublicLanding page={PAGE} />
      </MemoryRouter>,
    );
    render(
      <MemoryRouter initialEntries={["/programme"]}>
        <SectionPagePreview page={PAGE} slug="programme" />
      </MemoryRouter>,
    );
    render(
      <MemoryRouter initialEntries={["/programme"]}>
        <Routes>
          <Route path="/:slug" element={<SectionPage page={PAGE} />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(bottomProps).toHaveLength(3);
    expect(floatingProps).toHaveLength(3);
    expect(displayProps(bottomProps[1])).toEqual(displayProps(bottomProps[0]));
    expect(displayProps(bottomProps[2])).toEqual(displayProps(bottomProps[0]));
    expect(displayProps(floatingProps[1])).toEqual(displayProps(floatingProps[0]));
    expect(displayProps(floatingProps[2])).toEqual(displayProps(floatingProps[0]));
    expect(floatingProps.map((props) => props.icon)).toEqual(["whatsapp", "whatsapp", "whatsapp"]);
  });

  it("honours 'animations off' and the theme gradient tokens on every shell", () => {
    render(
      <MemoryRouter initialEntries={["/programme"]}>
        <SectionPagePreview page={PAGE} slug="programme" />
      </MemoryRouter>,
    );
    const bottom = bottomProps[0];
    expect(bottom?.animationType).toBe("none");
    expect(floatingProps[0]?.animationType).toBe("none");
    // Never a hardcoded palette — the CTA band follows the site theme.
    expect(bottom?.bgGradientStart).toBe("var(--primary)");
    expect(bottom?.bgGradientEnd).toBe("var(--accent)");
    // Blank bottom CTA label/target inherit the main CTA.
    expect(bottom?.label).toBe("Main CTA");
    expect(bottom?.ctaTarget).toBe("https://example.com/main");
  });
});
