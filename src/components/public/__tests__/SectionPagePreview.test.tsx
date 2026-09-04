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
// Mock heavy sub-components
// ---------------------------------------------------------------------------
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

import { SectionPagePreview } from "@/components/public/SectionPagePreview";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "About",
    description: undefined,
    show: true,
    sort_order: overrides.sort_order ?? 0,
    layout: "card",
    navigation_mode: overrides.navigation_mode ?? "page",
    page_slug: overrides.page_slug,
    hidden_location: overrides.hidden_location,
    hidden_parent_id: overrides.hidden_parent_id,
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

const MAIN_SECTION = makeSection({
  id: "gallery",
  label: "Gallery",
  navigation_mode: "page",
  page_slug: "gallery",
  sort_order: 0,
});

const CHILD_SECTION = makeSection({
  id: "gallery-child",
  label: "Child Section",
  navigation_mode: "hidden",
  hidden_location: "parent",
  hidden_parent_id: "gallery",
  sort_order: 1,
});

const MENU_SECTION = makeSection({
  id: "about",
  label: "About",
  navigation_mode: "menu",
  sort_order: 2,
});

const MINIMAL_PAGE: Page = {
  id: "page-1",
  owner_id: "owner-1",
  title: "My Event",
  sections: [MAIN_SECTION, CHILD_SECTION, MENU_SECTION],
} as unknown as Page;

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe("SectionPagePreview — null page", () => {
  it("renders nothing when page is null", () => {
    const { container } = wrap(<SectionPagePreview page={null} slug="gallery" />);
    expect(container.firstChild).toBeNull();
  });
});

describe("SectionPagePreview — section not found", () => {
  it("renders section not found message when no section matches the slug", () => {
    const { getByText } = wrap(
      <SectionPagePreview page={MINIMAL_PAGE} slug="nonexistent" />,
    );
    expect(getByText(/section not found.*nonexistent/i)).toBeTruthy();
  });
});

describe("SectionPagePreview — with matching section", () => {
  it("renders the main section label", () => {
    const { getAllByText } = wrap(
      <SectionPagePreview page={MINIMAL_PAGE} slug="gallery" />,
    );
    // Label appears in the section heading AND in the nav link
    expect(getAllByText("Gallery").length).toBeGreaterThan(0);
  });

  it("renders the NavigationHeader", () => {
    const { getAllByRole } = wrap(
      <SectionPagePreview page={MINIMAL_PAGE} slug="gallery" />,
    );
    const links = getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
  });

  it("renders child sections that belong to the main section", () => {
    const { getByText } = wrap(
      <SectionPagePreview page={MINIMAL_PAGE} slug="gallery" />,
    );
    expect(getByText("Child Section")).toBeTruthy();
  });

  it("does NOT render a SectionRenderer for menu sections (they are nav-only)", () => {
    const { queryByTestId } = wrap(
      <SectionPagePreview page={MINIMAL_PAGE} slug="gallery" />,
    );
    // about is navigation_mode="menu" — not part of allSections for this page
    expect(queryByTestId("section-renderer-about")).toBeNull();
  });
});

describe("SectionPagePreview — BottomCTA suppressed by default", () => {
  it("does not render BottomCTA when no CTA labels are set", () => {
    const { queryByText } = wrap(
      <SectionPagePreview page={MINIMAL_PAGE} slug="gallery" />,
    );
    expect(queryByText(/ready to join/i)).toBeNull();
  });
});

describe("SectionPagePreview — metadata page node hide_nav / hide_footer", () => {
  function metadataPage(content: Record<string, unknown>): Page {
    const node = makeSection({
      id: "campaign",
      type: "metadata",
      label: "Campaign",
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "campaign",
      sort_order: 0,
      content,
    });
    const child = makeSection({
      id: "campaign-child",
      label: "Campaign Child",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "campaign",
      sort_order: 1,
    });
    return { ...MINIMAL_PAGE, sections: [node, child] } as unknown as Page;
  }

  it("renders nav and footer by default (no flags set)", () => {
    const { container } = wrap(
      <SectionPagePreview page={metadataPage({})} slug="campaign" />,
    );
    expect(container.querySelector("nav")).not.toBeNull();
    expect(container.querySelector("footer")).not.toBeNull();
  });

  it("hides the navigation header when hide_nav is true", () => {
    const { container } = wrap(
      <SectionPagePreview page={metadataPage({ hide_nav: true })} slug="campaign" />,
    );
    expect(container.querySelector("nav")).toBeNull();
    // Footer stays unless independently hidden.
    expect(container.querySelector("footer")).not.toBeNull();
  });

  it("hides the footer when hide_footer is true", () => {
    const { container } = wrap(
      <SectionPagePreview page={metadataPage({ hide_footer: true })} slug="campaign" />,
    );
    expect(container.querySelector("footer")).toBeNull();
    expect(container.querySelector("nav")).not.toBeNull();
  });
});
