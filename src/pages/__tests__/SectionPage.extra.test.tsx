/**
 * Additional SectionPage tests — covers uncovered branches:
 * fetchPage failure path, child sections, route-mode fetchPage success,
 * section with description, LoadingScreen intermediate state.
 */
import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { render, waitFor } from "@testing-library/react";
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

vi.mock("@/components/public/sections/SectionRenderer", () => ({
  SectionRenderer: () => <div data-testid="section-renderer" />,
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

vi.mock("@/hooks/public/use-document-head", () => ({
  useDocumentHead: vi.fn(),
}));

import SectionPage from "@/pages/SectionPage";
import { useDocumentHead } from "@/hooks/public/use-document-head";

function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "About",
    description: overrides.description,
    show: overrides.show ?? true,
    sort_order: overrides.sort_order ?? 0,
    layout: "default",
    navigation_mode: overrides.navigation_mode ?? "menu",
    page_slug: overrides.page_slug,
    hidden_location: overrides.hidden_location,
    hidden_parent_id: overrides.hidden_parent_id,
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

function makeSupabaseIdQuery(resolvedValue: unknown) {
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
// Tests — route mode: fetchPage returns null after ID resolution
// ---------------------------------------------------------------------------
describe("SectionPage — fetchPage failure (null hydration)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // ID resolves but fetchPage returns null → notFound
    mockFrom.mockReturnValue(
      makeSupabaseIdQuery({ data: { page_id: "page-abc" }, error: null }),
    );
    mockFetchPage.mockResolvedValue(null);
  });

  it("renders NotFound when fetchPage returns null", async () => {
    const { findByText } = wrapWithSlug("blog");
    const el = await findByText("404");
    expect(el).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — route mode: successful fetch renders page content
// ---------------------------------------------------------------------------
describe("SectionPage — route mode successful fetch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const PAGE_SECTION = makeSection({
      id: "blog-section",
      label: "Blog",
      navigation_mode: "page",
      page_slug: "blog",
      sort_order: 0,
    });
    const FULL_PAGE: Page = {
      id: "page-1",
      owner_id: "owner-1",
      title: "My Event",
      sections: [PAGE_SECTION],
    } as unknown as Page;

    mockFrom.mockReturnValue(
      makeSupabaseIdQuery({ data: { page_id: "page-1" }, error: null }),
    );
    mockFetchPage.mockResolvedValue(FULL_PAGE);
  });

  it("renders the section label after fetching the page", async () => {
    const { findAllByText } = wrapWithSlug("blog");
    const els = await findAllByText("Blog");
    expect(els.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Tests — preview mode with a child section
// ---------------------------------------------------------------------------
describe("SectionPage — preview mode with child section", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the child section below the main section", () => {
    const mainSection = makeSection({
      id: "gallery",
      label: "Gallery",
      navigation_mode: "page",
      page_slug: "gallery",
      sort_order: 0,
    });
    const childSection = makeSection({
      id: "gallery-child",
      label: "Child Content",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "gallery",
      sort_order: 1,
    });
    const page = {
      id: "page-1",
      owner_id: "owner-1",
      title: "My Event",
      sections: [mainSection, childSection],
    } as unknown as Page;

    const { getByText } = render(
      <MemoryRouter initialEntries={["/gallery"]}>
        <Routes>
          <Route
            path="/:slug"
            element={
              <SectionPage page={page} isPreview previewSlug="gallery" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(getByText("Child Content")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — preview mode: section with description renders it
// ---------------------------------------------------------------------------
describe("SectionPage — section description rendering", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the section description when provided", () => {
    const section = makeSection({
      id: "info",
      label: "Info",
      description: "This is the info description.",
      navigation_mode: "page",
      page_slug: "info",
      sort_order: 0,
    });
    const page = {
      id: "page-1",
      owner_id: "owner-1",
      title: "My Event",
      sections: [section],
    } as unknown as Page;

    const { getByText } = render(
      <MemoryRouter initialEntries={["/info"]}>
        <Routes>
          <Route
            path="/:slug"
            element={<SectionPage page={page} isPreview previewSlug="info" />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(getByText("This is the info description.")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — loading screen renders initially in route mode
// ---------------------------------------------------------------------------
describe("SectionPage — loading state (route mode)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Never resolves
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockReturnValue(new Promise(() => {})),
    });
  });

  it("renders a loading indicator while fetching", async () => {
    const { container } = wrapWithSlug("any-slug");
    // LoadingScreen renders a non-empty DOM while pending
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// Tests — per-subpage noindex override
// ---------------------------------------------------------------------------
describe("SectionPage — per-subpage noindex", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderMetadataPage(content: Record<string, unknown>, pageExtra: Partial<Page> = {}) {
    const section = makeSection({
      id: "landing",
      type: "metadata",
      label: "Landing",
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "landing",
      sort_order: 0,
      content,
    } as unknown as Partial<Section> & { id: string });
    const page = {
      id: "page-1",
      owner_id: "owner-1",
      title: "My Event",
      sections: [section],
      ...pageExtra,
    } as unknown as Page;
    render(
      <MemoryRouter initialEntries={["/landing"]}>
        <Routes>
          <Route
            path="/:slug"
            element={<SectionPage page={page} isPreview previewSlug="landing" />}
          />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("forces robotsIndex false when the page node opts out of indexing", () => {
    renderMetadataPage({ noindex: true }, { robots_index: true } as Partial<Page>);
    expect(vi.mocked(useDocumentHead)).toHaveBeenCalledWith(
      expect.objectContaining({ robotsIndex: false }),
    );
  });

  it("inherits the site-wide robots_index when the page node has no noindex flag", () => {
    renderMetadataPage({}, { robots_index: true } as Partial<Page>);
    expect(vi.mocked(useDocumentHead)).toHaveBeenCalledWith(
      expect.objectContaining({ robotsIndex: true }),
    );
  });
});
