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

describe("PublicLanding — main hero visibility toggle", () => {
  it("renders the hero by default (show_hero_section absent)", () => {
    const { getByTestId } = wrap(<PublicLanding page={MINIMAL_PAGE} />);
    expect(getByTestId("hero-section")).toBeTruthy();
  });

  it("hides the hero but keeps a canonical sr-only <h1> when show_hero_section is false", () => {
    const hiddenHeroPage = {
      ...MINIMAL_PAGE,
      show_hero_section: false,
    } as unknown as Page;
    const { queryByTestId, container } = wrap(<PublicLanding page={hiddenHeroPage} />);
    // Visual hero is gone…
    expect(queryByTestId("hero-section")).toBeNull();
    // …but the canonical page <h1> stays in the DOM (visually hidden) for SEO.
    const h1s = container.querySelectorAll("h1");
    expect(h1s.length).toBe(1);
    expect(h1s[0]?.className).toContain("sr-only");
    expect(h1s[0]?.textContent).toContain("My Event");
  });

  it("suppresses the fallback h1 when a content section already renders a visible h1", () => {
    const h1Section = makeSection({
      id: "about",
      label: "About Us",
      sort_order: 0,
      title_heading_level: "h1",
    });
    const hiddenHeroPage = {
      ...MINIMAL_PAGE,
      show_hero_section: false,
      sections: [h1Section, PAGE_SECTION],
    } as unknown as Page;
    const { queryByTestId, container } = wrap(<PublicLanding page={hiddenHeroPage} />);
    expect(queryByTestId("hero-section")).toBeNull();
    // The section renders a real visible <h1>, so PublicLanding drops the sr-only
    // fallback → the page keeps exactly ONE H1 (the section's), never two.
    const h1s = container.querySelectorAll("h1");
    expect(h1s.length).toBe(1);
    expect(h1s[0]?.className).not.toContain("sr-only");
    expect(h1s[0]?.textContent).toContain("About Us");
  });

  it("collapses the first section's top padding (flush under navbar) when the hero is hidden", () => {
    const hiddenHeroPage = {
      ...MINIMAL_PAGE,
      show_hero_section: false,
    } as unknown as Page;
    const { container } = wrap(<PublicLanding page={hiddenHeroPage} />);
    const firstSection = container.querySelector("#section-about");
    expect(firstSection?.className).toContain("pt-0");
    expect(firstSection?.className).not.toContain("pt-8");
  });

  it("keeps the first section's default top padding when the hero is shown", () => {
    const { container } = wrap(<PublicLanding page={MINIMAL_PAGE} />);
    const firstSection = container.querySelector("#section-about");
    expect(firstSection?.className).toContain("pt-8");
    expect(firstSection?.className).not.toContain("pt-0");
  });

  it("treats an effectively-empty hero (all content flags off) like a hidden hero", () => {
    // show_hero_section is ABSENT but every content flag is off → the hero would
    // render as a full-height empty band. Mirrors the reported Dance For Charity
    // page: no visible hero, first section flush, canonical sr-only <h1> kept.
    const emptyHeroPage = {
      ...MINIMAL_PAGE,
      show_hero_logo: false,
      show_hero_title: false,
      show_hero_tagline: false,
      show_hero_location: false,
      show_hero_dates: false,
      show_hero_buttons: false,
      show_media_card: false,
      hero_image: "https://example.com/hero.jpg",
      hero_background_type: "image",
    } as unknown as Page;
    const { queryByTestId, container } = wrap(<PublicLanding page={emptyHeroPage} />);
    expect(queryByTestId("hero-section")).toBeNull();
    const firstSection = container.querySelector("#section-about");
    expect(firstSection?.className).toContain("pt-0");
    expect(firstSection?.className).not.toContain("pt-8");
    const h1s = container.querySelectorAll("h1");
    expect(h1s.length).toBe(1);
    expect(h1s[0]?.className).toContain("sr-only");
  });
});

describe("PublicLanding — first section full-bleed when the hero is hidden", () => {
  // A single image is `layout: "card"` → routes through SectionBlock/SectionWrapper.
  const imagePage = (showHero: boolean) =>
    ({
      ...MINIMAL_PAGE,
      show_hero_section: showHero,
      sections: [
        makeSection({
          id: "hero-img",
          type: "image",
          layout: "card",
          sort_order: 0,
          content: { image: "https://cdn.example/x.jpg" },
        }),
        PAGE_SECTION,
      ],
    }) as unknown as Page;

  it("renders the first image card full-bleed (no inset/max-width/radius) when the hero is hidden", () => {
    const { container } = wrap(<PublicLanding page={imagePage(false)} />);
    const firstSection = container.querySelector("#section-hero-img");
    expect(firstSection?.className).toContain("pt-0");
    // The inner card box drops its centering inset and rounding to sit flush.
    const cardBox = firstSection?.querySelector("div.overflow-hidden");
    expect(cardBox?.className).toContain("w-full");
    expect(cardBox?.className).not.toContain("max-w-4xl");
    expect(cardBox?.getAttribute("style") ?? "").not.toContain("16px");
  });

  it("keeps the card chrome (inset + radius) for the same image when the hero is shown", () => {
    const { container } = wrap(<PublicLanding page={imagePage(true)} />);
    const firstSection = container.querySelector("#section-hero-img");
    const cardBox = firstSection?.querySelector("div.overflow-hidden");
    expect(cardBox?.className).toContain("max-w-4xl");
    expect(cardBox?.getAttribute("style") ?? "").toContain("16px");
  });

  it("does not render an empty title heading (its collapsing margin would gap the flush section)", () => {
    const page = {
      ...MINIMAL_PAGE,
      show_hero_section: false,
      sections: [
        makeSection({
          id: "img",
          type: "image",
          layout: "full-width",
          label: "",
          sort_order: 0,
          content: { image: "https://cdn.example/x.jpg" },
        }),
        PAGE_SECTION,
      ],
    } as unknown as Page;
    const { container } = wrap(<PublicLanding page={page} />);
    expect(container.querySelector("#section-img h2")).toBeNull();
  });

  it("still renders the heading for a section that has a label", () => {
    const { container } = wrap(<PublicLanding page={imagePage(false)} />);
    // imagePage's first section keeps makeSection's default label.
    expect(container.querySelector("#section-hero-img h2")).not.toBeNull();
  });

  it("drops the navbar's bottom border when the hero is hidden (no seam line)", () => {
    const { container } = wrap(<PublicLanding page={imagePage(false)} />);
    expect(container.querySelector("nav")?.className).not.toContain("border-b");
  });

  it("keeps the navbar's bottom border when the hero is shown", () => {
    const { container } = wrap(<PublicLanding page={imagePage(true)} />);
    expect(container.querySelector("nav")?.className).toContain("border-b");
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

describe("PublicLanding — empty section titles render no heading element", () => {
  const pageWith = (...sections: Section[]) =>
    ({ ...MINIMAL_PAGE, sections }) as unknown as Page;
  const headingsIn = (container: HTMLElement) =>
    [...container.querySelectorAll("h1, h2, h3")].filter((h) => h.closest("#section-s1"));

  it("emits no heading for an empty label even when the title is hidden (show_title=false)", () => {
    const { container } = wrap(
      <PublicLanding page={pageWith(makeSection({ id: "s1", label: "", show_title: false }))} />,
    );
    expect(container.querySelector("#section-s1")).not.toBeNull();
    expect(headingsIn(container)).toHaveLength(0);
    expect(container.querySelector("h2:empty")).toBeNull();
  });

  it("treats markup-only and whitespace labels as empty", () => {
    for (const label of ["   ", "<p></p>", "<p>&nbsp;</p>"]) {
      const { container, unmount } = wrap(
        <PublicLanding page={pageWith(makeSection({ id: "s1", label, show_title: false }))} />,
      );
      expect(headingsIn(container)).toHaveLength(0);
      unmount();
    }
  });

  it("keeps the sr-only heading for a hidden-but-non-empty title", () => {
    const { container } = wrap(
      <PublicLanding page={pageWith(makeSection({ id: "s1", label: "Hidden", show_title: false }))} />,
    );
    const headings = headingsIn(container);
    expect(headings).toHaveLength(1);
    expect(headings[0]?.className).toContain("sr-only");
    expect(headings[0]?.textContent).toBe("Hidden");
  });

  it("renders a normal visible heading for a shown, non-empty title", () => {
    const { container } = wrap(<PublicLanding page={pageWith(makeSection({ id: "s1", label: "Visible" }))} />);
    const headings = headingsIn(container);
    expect(headings).toHaveLength(1);
    expect(headings[0]?.className).not.toContain("sr-only");
  });

  it("an empty h1-level title is not a visible H1, so the fallback sr-only H1 is kept", () => {
    const hiddenHero = {
      ...MINIMAL_PAGE,
      show_hero_section: false,
      sections: [makeSection({ id: "s1", label: "<p></p>", title_heading_level: "h1" })],
    } as unknown as Page;
    const { container } = wrap(<PublicLanding page={hiddenHero} />);
    const h1s = container.querySelectorAll("h1");
    expect(h1s).toHaveLength(1);
    expect(h1s[0]?.className).toContain("sr-only");
    expect(h1s[0]?.textContent).toContain("My Event");
  });
});

describe("PublicLanding — route-scoped structured data", () => {
  it("passes the sections rendered on the home route (not page-mode sub-pages) to useSchemaOrg", async () => {
    const { useSchemaOrg } = await import("@/hooks/public/use-schema-org");
    const mocked = vi.mocked(useSchemaOrg);
    mocked.mockClear();
    wrap(<PublicLanding page={MINIMAL_PAGE} />);
    const call = mocked.mock.calls.at(-1)?.[0];
    expect(call?.routeSections?.map((s) => s.id)).toEqual(["about"]);
  });
});
