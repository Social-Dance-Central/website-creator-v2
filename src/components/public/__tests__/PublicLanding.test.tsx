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
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page, Section } from "@/types";

// ---------------------------------------------------------------------------
// Mock heavy sub-components to keep this test focused on PublicLanding
// orchestration, not the internals of every renderer.
// ---------------------------------------------------------------------------
vi.mock("@/components/public/sections/SectionRenderer", () => ({
  SectionRenderer: ({ section }: { section: Section }) => (
    <div data-testid={`section-renderer-${section.id}`} />
  ),
}));

vi.mock("@/components/public/hero/HeroSection", () => ({
  HeroSection: () => <div data-testid="hero-section" />,
}));

vi.mock("@/hooks/public/use-schema-org", () => ({
  useSchemaOrg: vi.fn(),
}));

vi.mock("@/hooks/public/use-hash-scroll", () => ({
  useHashScroll: vi.fn(),
}));

import { PublicLanding } from "@/components/public/PublicLanding";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "About",
    description: undefined,
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "menu",
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

const MENU_SECTION = makeSection({ id: "about", label: "About Us", sort_order: 0 });
const PAGE_SECTION = makeSection({
  id: "blog",
  label: "Blog",
  navigation_mode: "page",
  page_slug: "blog",
  sort_order: 1,
});

const MINIMAL_PAGE: Page = {
  id: "page-1",
  owner_id: "owner-1",
  title: "My Event",
  sections: [MENU_SECTION, PAGE_SECTION],
} as unknown as Page;

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe("PublicLanding — null page", () => {
  it("renders nothing when page is null", () => {
    const { container } = wrap(<PublicLanding page={null} />);
    // Component returns null when page is null
    expect(container.firstChild).toBeNull();
  });
});

describe("PublicLanding — with a minimal page", () => {
  it("renders the hero section", () => {
    const { getByTestId } = wrap(<PublicLanding page={MINIMAL_PAGE} />);
    expect(getByTestId("hero-section")).toBeTruthy();
  });

  it("renders the NavigationHeader", () => {
    const { getAllByRole } = wrap(<PublicLanding page={MINIMAL_PAGE} />);
    // NavigationHeader renders links (desktop + mobile copies)
    const links = getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
  });

  it("renders nav links for visible menu sections", () => {
    const { getAllByRole } = wrap(<PublicLanding page={MINIMAL_PAGE} />);
    const links = getAllByRole("link");
    const aboutLinks = links.filter((l) => l.textContent?.includes("About Us"));
    expect(aboutLinks.length).toBeGreaterThan(0);
  });

  it("does NOT render BottomCTA when show_bottom_cta is absent and no CTA label", () => {
    // With no main_cta_label or bottom_cta_label the BottomCTA is suppressed
    const { queryByRole } = wrap(<PublicLanding page={MINIMAL_PAGE} />);
    // No button labelled with CTA text should appear
    expect(queryByRole("button", { name: /join/i })).toBeNull();
  });

  it("renders the SectionRenderer for each visible non-page section", () => {
    const { getByTestId } = wrap(<PublicLanding page={MINIMAL_PAGE} />);
    expect(getByTestId("section-renderer-about")).toBeTruthy();
  });

  it("does NOT render a SectionRenderer for page-navigation sections", () => {
    const { queryByTestId } = wrap(<PublicLanding page={MINIMAL_PAGE} />);
    // blog section is navigation_mode="page" → filtered out of sortedSections
    expect(queryByTestId("section-renderer-blog")).toBeNull();
  });
});

describe("PublicLanding — CTA visibility", () => {
  it("renders BottomCTA when page has a main_cta_label", () => {
    const pageWithCta = {
      ...MINIMAL_PAGE,
      main_cta_label: "Get Tickets",
      main_cta_type: "url",
      main_cta_target: "https://example.com",
      show_bottom_cta: true,
    } as unknown as Page;

    const { getByText } = wrap(<PublicLanding page={pageWithCta} />);
    expect(getByText(/get tickets/i)).toBeTruthy();
  });
});
