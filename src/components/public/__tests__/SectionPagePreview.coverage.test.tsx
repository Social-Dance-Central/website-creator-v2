/**
 * SectionPagePreview coverage gaps — section with description, show_title=false,
 * AddSectionGap in isPreview mode, card-grid layout sections on sub-page.
 * Complements SectionPagePreview.test.tsx and SectionPagePreview.extra.test.tsx.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page, Section } from "@/types";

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

vi.mock("@/components/public/sections/SectionRenderer", () => ({
  SectionRenderer: ({ section }: { section: Section }) => (
    <div data-testid={`section-renderer-${section.id}`} />
  ),
}));

vi.mock("@/hooks/public/use-schema-org", () => ({
  useSchemaOrg: vi.fn(),
}));

vi.mock("@/hooks/public/use-hash-scroll", () => ({
  useHashScroll: vi.fn(),
}));

// The real CookieBanner self-gates on a live tracker (getPosthog()/isMetaPixelConfigured()),
// which never runs in jsdom, so it always returns null here. Mock it to a marker so the test
// asserts what actually regressed — whether SectionPagePreview *mounts* the banner (parity with
// PublicLanding), not its runtime visibility.
vi.mock("@/components/public/CookieBanner", () => ({
  CookieBanner: () => <div data-testid="cookie-banner" />,
}));

import { SectionPagePreview } from "@/components/public/SectionPagePreview";

function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "Section",
    description: overrides.description,
    show: overrides.show ?? true,
    sort_order: overrides.sort_order ?? 0,
    layout: overrides.layout ?? "default",
    navigation_mode: overrides.navigation_mode ?? "page",
    page_slug: overrides.page_slug,
    hidden_location: overrides.hidden_location,
    hidden_parent_id: overrides.hidden_parent_id,
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

const MAIN_SECTION = makeSection({
  id: "events",
  label: "Events",
  navigation_mode: "page",
  page_slug: "events",
  sort_order: 0,
});

const MINIMAL_PAGE: Page = {
  id: "page-1",
  owner_id: "owner-1",
  title: "My Site",
  sections: [MAIN_SECTION],
} as unknown as Page;

// ---------------------------------------------------------------------------
// Section description rendered
// ---------------------------------------------------------------------------
describe("SectionPagePreview — section description", () => {
  it("renders the section description when provided", () => {
    const section = makeSection({
      id: "events",
      label: "Events",
      description: "All upcoming events.",
      navigation_mode: "page",
      page_slug: "events",
      sort_order: 0,
    });
    const page = { ...MINIMAL_PAGE, sections: [section] } as unknown as Page;
    const { getByText } = wrap(<SectionPagePreview page={page} slug="events" />);
    expect(getByText("All upcoming events.")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// show_subtitle=false hides the description
// ---------------------------------------------------------------------------
describe("SectionPagePreview — show_subtitle=false", () => {
  it("renders without crashing when show_subtitle is false", () => {
    const section = {
      ...makeSection({
        id: "events",
        label: "Events",
        description: "Hidden subtitle",
        navigation_mode: "page",
        page_slug: "events",
        sort_order: 0,
      }),
      show_subtitle: false,
    } as unknown as Section;
    const page = { ...MINIMAL_PAGE, sections: [section] } as unknown as Page;
    const { container } = wrap(<SectionPagePreview page={page} slug="events" />);
    expect(container.firstChild).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// AddSectionGap rendered in preview mode with onAddSectionAfter
// ---------------------------------------------------------------------------
describe("SectionPagePreview — AddSectionGap in preview mode", () => {
  it("renders without crashing when isPreview=true and onAddSectionAfter is provided", () => {
    const { container } = wrap(
      <SectionPagePreview
        page={MINIMAL_PAGE}
        slug="events"
        isPreview={true}
        onAddSectionAfter={vi.fn()}
        onPreviewNavigate={vi.fn()}
      />,
    );
    expect(container.firstChild).not.toBeNull();
  });

  it("renders the trailing Add-section gap after a section with default spacing", () => {
    const { queryAllByRole } = wrap(
      <SectionPagePreview
        page={MINIMAL_PAGE}
        slug="events"
        isPreview={true}
        onAddSectionAfter={vi.fn()}
        onPreviewNavigate={vi.fn()}
      />,
    );
    expect(queryAllByRole("button", { name: /add section here/i }).length).toBeGreaterThan(0);
  });

  it("still offers the Add-section gap after a minimal section (zero-height overlay, no layout cost)", () => {
    const minimalMain = makeSection({
      id: "events",
      label: "Events",
      navigation_mode: "page",
      page_slug: "events",
      sort_order: 0,
      spacing_to_next: "minimal",
    });
    const page = { ...MINIMAL_PAGE, sections: [minimalMain] } as unknown as Page;
    const { queryAllByRole } = wrap(
      <SectionPagePreview
        page={page}
        slug="events"
        isPreview={true}
        onAddSectionAfter={vi.fn()}
        onPreviewNavigate={vi.fn()}
      />,
    );
    expect(queryAllByRole("button", { name: /add section here/i }).length).toBeGreaterThan(0);
  });

  it("renders the gap as a zero-height overlay so preview spacing equals the published spacing", () => {
    const { getAllByRole } = wrap(
      <SectionPagePreview
        page={MINIMAL_PAGE}
        slug="events"
        isPreview={true}
        onAddSectionAfter={vi.fn()}
        onPreviewNavigate={vi.fn()}
      />,
    );
    const gap = getAllByRole("button", { name: /add section here/i })[0]?.parentElement?.parentElement;
    expect(gap?.className).toContain("h-0");
    expect(gap?.className).not.toContain("h-12");
  });
});

// ---------------------------------------------------------------------------
// Card-grid child sections are rendered
// ---------------------------------------------------------------------------
describe("SectionPagePreview — card-grid child sections", () => {
  it("renders two card-half child sections inside the page without crashing", () => {
    const child1 = makeSection({
      id: "child1",
      label: "Card A",
      layout: "card-half",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "events",
      sort_order: 1,
    });
    const child2 = makeSection({
      id: "child2",
      label: "Card B",
      layout: "card-half",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "events",
      sort_order: 2,
    });
    const page = {
      ...MINIMAL_PAGE,
      sections: [MAIN_SECTION, child1, child2],
    } as unknown as Page;
    const { getAllByText } = wrap(<SectionPagePreview page={page} slug="events" />);
    // "Events" appears both in the nav link and the section heading
    expect(getAllByText("Events").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Cookie consent disabled on sub-page
// ---------------------------------------------------------------------------
describe("SectionPagePreview — cookie_consent_enabled=false", () => {
  it("does not render cookie consent buttons when disabled", () => {
    const page = { ...MINIMAL_PAGE, cookie_consent_enabled: false } as unknown as Page;
    const { queryByRole } = wrap(<SectionPagePreview page={page} slug="events" />);
    expect(queryByRole("button", { name: /accept/i })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// First-visit CookieBanner parity with PublicLanding / SectionPage
// (SectionPagePreview also renders exported sub-pages, so the banner must mount
//  there — not just the footer "Manage Cookies" dialog.)
// ---------------------------------------------------------------------------
describe("SectionPagePreview — first-visit CookieBanner parity", () => {
  const trackerPage = { ...MINIMAL_PAGE, posthog_enabled: true } as unknown as Page;

  it("mounts the CookieBanner on an exported sub-page (isPreview=false) when a tracker is enabled", () => {
    const { queryByTestId } = wrap(<SectionPagePreview page={trackerPage} slug="events" />);
    expect(queryByTestId("cookie-banner")).not.toBeNull();
  });

  it("does not mount the CookieBanner in the editor preview (isPreview=true)", () => {
    const { queryByTestId } = wrap(
      <SectionPagePreview page={trackerPage} slug="events" isPreview />,
    );
    expect(queryByTestId("cookie-banner")).toBeNull();
  });

  it("does not mount the CookieBanner when consent is disabled", () => {
    const page = { ...trackerPage, cookie_consent_enabled: false } as unknown as Page;
    const { queryByTestId } = wrap(<SectionPagePreview page={page} slug="events" />);
    expect(queryByTestId("cookie-banner")).toBeNull();
  });
});
