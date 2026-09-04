/**
 * Additional SectionPagePreview tests — covers uncovered branches:
 * hidden_location=page sections, BottomCTA visibility on sub-pages,
 * FloatingCTA on sub-pages, cookie consent, isPreview navigation.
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

import { SectionPagePreview } from "@/components/public/SectionPagePreview";

function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "Section",
    description: overrides.description,
    show: overrides.show ?? true,
    sort_order: overrides.sort_order ?? 0,
    layout: "default",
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
  id: "gallery",
  label: "Gallery",
  navigation_mode: "page",
  page_slug: "gallery",
  sort_order: 0,
});

const CHILD_SECTION = makeSection({
  id: "gallery-child",
  label: "Gallery Sub",
  navigation_mode: "hidden",
  hidden_location: "parent",
  hidden_parent_id: "gallery",
  sort_order: 1,
});

const MINIMAL_PAGE: Page = {
  id: "page-1",
  owner_id: "owner-1",
  title: "My Event",
  sections: [MAIN_SECTION, CHILD_SECTION],
} as unknown as Page;

// ---------------------------------------------------------------------------
// Tests — hidden_location=page main section
// ---------------------------------------------------------------------------
describe("SectionPagePreview — hidden_location=page main section", () => {
  it("resolves the main section from a hidden section with hidden_location=page", () => {
    const hiddenPageSection = makeSection({
      id: "gallery-hidden",
      label: "Gallery Hidden",
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "gallery-hidden",
      sort_order: 0,
    });
    const page = {
      ...MINIMAL_PAGE,
      sections: [hiddenPageSection],
    } as unknown as Page;
    const { getAllByText } = wrap(
      <SectionPagePreview page={page} slug="gallery-hidden" />,
    );
    expect(getAllByText("Gallery Hidden").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Tests — show=false section excluded from child list
// ---------------------------------------------------------------------------
describe("SectionPagePreview — child section visibility", () => {
  it("does NOT render a child section that has show=false", () => {
    const hiddenChild = makeSection({
      id: "hidden-child",
      label: "Hidden Child",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "gallery",
      show: false,
      sort_order: 2,
    });
    const page = {
      ...MINIMAL_PAGE,
      sections: [MAIN_SECTION, CHILD_SECTION, hiddenChild],
    } as unknown as Page;
    const { queryByTestId } = wrap(
      <SectionPagePreview page={page} slug="gallery" />,
    );
    expect(queryByTestId("section-renderer-hidden-child")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — BottomCTA on sub-pages
// ---------------------------------------------------------------------------
describe("SectionPagePreview — BottomCTA on sub-pages", () => {
  it("renders the BottomCTA when bottom_cta_all_pages is true and a label is set", () => {
    const page = {
      ...MINIMAL_PAGE,
      show_bottom_cta: true,
      bottom_cta_all_pages: true,
      bottom_cta_label: "Register Now",
      bottom_cta_type: "url",
      bottom_cta_target: "https://example.com",
    } as unknown as Page;
    const { getByText } = wrap(
      <SectionPagePreview page={page} slug="gallery" />,
    );
    expect(getByText("Register Now")).toBeTruthy();
  });

  it("does NOT render the BottomCTA when bottom_cta_all_pages is false", () => {
    const page = {
      ...MINIMAL_PAGE,
      show_bottom_cta: true,
      bottom_cta_all_pages: false,
      bottom_cta_label: "Register Now",
    } as unknown as Page;
    const { queryByText } = wrap(
      <SectionPagePreview page={page} slug="gallery" />,
    );
    expect(queryByText("Register Now")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — FloatingCTA on sub-pages
// ---------------------------------------------------------------------------
describe("SectionPagePreview — FloatingCTA on sub-pages", () => {
  it("renders the FloatingCTA when floating_cta_all_pages and show_floating_cta are true", () => {
    const page = {
      ...MINIMAL_PAGE,
      show_floating_cta: true,
      floating_cta_all_pages: true,
      floating_cta_label: "Book Now",
      floating_cta_type: "url",
      floating_cta_target: "https://example.com",
    } as unknown as Page;
    const { getByText } = wrap(
      <SectionPagePreview page={page} slug="gallery" />,
    );
    expect(getByText("Book Now")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — isPreview mode navigation header
// ---------------------------------------------------------------------------
describe("SectionPagePreview — isPreview mode", () => {
  it("renders the navigation header in preview mode", () => {
    const { getAllByRole } = wrap(
      <SectionPagePreview
        page={MINIMAL_PAGE}
        slug="gallery"
        isPreview={true}
        onPreviewNavigate={vi.fn()}
      />,
    );
    // Nav links are present
    expect(getAllByRole("link").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Tests — per-sub-page SEO <head> (published site)
// ---------------------------------------------------------------------------
describe("SectionPagePreview — per-sub-page SEO head", () => {
  it("uses the page-node's own seo_title / seo_description for the document head", () => {
    const seoMain = makeSection({
      id: "gallery",
      label: "Gallery",
      navigation_mode: "page",
      page_slug: "gallery",
      sort_order: 0,
      content: {
        seo_title: "Our Photo Gallery — Colombo",
        seo_description: "Browse highlights from our events in Colombo.",
      },
    });
    const page = { ...MINIMAL_PAGE, sections: [seoMain] } as unknown as Page;
    wrap(<SectionPagePreview page={page} slug="gallery" />);

    expect(document.title).toBe("Our Photo Gallery — Colombo");
    expect(
      document.querySelector("meta[name='description']")?.getAttribute("content"),
    ).toBe("Browse highlights from our events in Colombo.");
  });

  it("falls back to '<label> | <site title>' when no per-page SEO is set", () => {
    wrap(<SectionPagePreview page={MINIMAL_PAGE} slug="gallery" />);
    expect(document.title).toBe("Gallery | My Event");
  });

  it("does NOT touch the document head in preview mode (isPreview=true)", () => {
    document.title = "Editor Shell";
    const seoMain = makeSection({
      id: "gallery",
      label: "Gallery",
      navigation_mode: "page",
      page_slug: "gallery",
      sort_order: 0,
      content: { seo_title: "Should Not Apply In Preview" },
    });
    const page = { ...MINIMAL_PAGE, sections: [seoMain] } as unknown as Page;
    wrap(
      <SectionPagePreview page={page} slug="gallery" isPreview={true} onPreviewNavigate={vi.fn()} />,
    );
    expect(document.title).toBe("Editor Shell");
  });
});
