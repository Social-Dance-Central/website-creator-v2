import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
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

// ---------------------------------------------------------------------------
// Supabase + queries mocks
// ---------------------------------------------------------------------------
const { mockFrom, mockFetchPage } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockFetchPage: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({ from: mockFrom })),
}));

vi.mock("@/lib/supabase/queries", () => ({
  fetchPage: mockFetchPage,
}));

// Heavy child component mocks to keep tests fast and avoid deep deps
vi.mock("@/components/public/sections/SectionRenderer", () => ({
  SectionRenderer: () => <div data-testid="section-renderer" />,
}));
vi.mock("@/components/public/hero/HeroSection", () => ({
  HeroSection: () => <div data-testid="hero-section" />,
}));

import SectionPage from "@/pages/SectionPage";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "About",
    description: undefined,
    show: overrides.show ?? true,
    sort_order: overrides.sort_order ?? 0,
    layout: "card",
    navigation_mode: overrides.navigation_mode ?? "menu",
    page_slug: overrides.page_slug,
    hidden_location: overrides.hidden_location,
    hidden_parent_id: overrides.hidden_parent_id,
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

const PAGE_SECTION = makeSection({
  id: "blog-section",
  label: "Blog",
  navigation_mode: "page",
  page_slug: "blog",
  sort_order: 0,
});

const MINIMAL_PAGE: Page = {
  id: "page-1",
  owner_id: "owner-1",
  title: "My Event",
  sections: [PAGE_SECTION],
} as unknown as Page;

function makeSupabaseSectionQuery(resolvedValue: unknown) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue(resolvedValue),
  };
}

function wrapWithSlug(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/${slug}`]}>
      <Routes>
        <Route path="/:slug" element={<SectionPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe("SectionPage — loading state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Never resolves — component stays in loading state
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockReturnValue(new Promise(() => { /* pending */ })),
    });
  });

  it("renders without crashing while fetching", () => {
    const { container } = wrapWithSlug("blog");
    expect(container.firstChild).not.toBeNull();
  });
});

describe("SectionPage — section not found (route mode)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // sections query returns no matching page_id
    mockFrom.mockReturnValue(makeSupabaseSectionQuery({ data: null, error: { message: "not found" } }));
  });

  it("renders NotFound when the section query returns an error", async () => {
    const { findByText } = wrapWithSlug("nonexistent-page");
    const el = await findByText("404");
    expect(el).toBeTruthy();
  });
});

describe("SectionPage — with page prop (preview mode)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // pageProp is provided so no supabase query fires
  });

  it("renders the section not found preview when mainSection is missing", () => {
    // Page has no section matching the slug "unknown-slug"
    const { getByText } = render(
      <MemoryRouter initialEntries={["/unknown-slug"]}>
        <Routes>
          <Route
            path="/:slug"
            element={
              <SectionPage
                page={MINIMAL_PAGE}
                isPreview
                previewSlug="unknown-slug"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(getByText(/section not found/i)).toBeTruthy();
  });

  it("renders the page content when mainSection matches the slug", () => {
    const { getAllByText } = render(
      <MemoryRouter initialEntries={["/blog"]}>
        <Routes>
          <Route
            path="/:slug"
            element={
              <SectionPage
                page={MINIMAL_PAGE}
                isPreview
                previewSlug="blog"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    // The section label "Blog" appears as a heading AND as a nav link
    expect(getAllByText("Blog").length).toBeGreaterThan(0);
  });

  it("renders the NavigationHeader with visible sections", () => {
    const { getAllByRole } = render(
      <MemoryRouter initialEntries={["/blog"]}>
        <Routes>
          <Route
            path="/:slug"
            element={
              <SectionPage
                page={MINIMAL_PAGE}
                isPreview
                previewSlug="blog"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    // NavigationHeader renders links — both desktop + mobile copies
    const links = getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
  });
});
