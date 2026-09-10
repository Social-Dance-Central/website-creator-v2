/**
 * Hosted `/:slug` route integration — FloatingCTA on sub-page, BottomCTA on
 * sub-page, cookie_consent_enabled=false, card-grid layout child. SectionPage is
 * now a thin wrapper, so these assert the route wires the real sub-page renderer
 * (SectionPagePreview) end-to-end. Complements SectionPage.test.tsx (the wrapper
 * contract) and SectionPage.extra.test.tsx (the fetch lifecycle).
 */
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

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({ from: vi.fn() })),
}));

vi.mock("@/lib/supabase/queries", () => ({
  fetchPage: vi.fn(),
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

function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "About",
    description: overrides.description,
    show: overrides.show ?? true,
    sort_order: overrides.sort_order ?? 0,
    layout: overrides.layout ?? "default",
    navigation_mode: overrides.navigation_mode ?? "menu",
    page_slug: overrides.page_slug,
    hidden_location: overrides.hidden_location,
    hidden_parent_id: overrides.hidden_parent_id,
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithSlug(page: Page, slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/${slug}`]}>
      <Routes>
        <Route
          path="/:slug"
          element={<SectionPage page={page} isPreview previewSlug={slug} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

// ---------------------------------------------------------------------------
// BottomCTA on sub-page
// ---------------------------------------------------------------------------
describe("SectionPage — BottomCTA on sub-page", () => {
  it("renders the BottomCTA when bottom_cta_all_pages=true and a label is set", () => {
    const section = makeSection({
      id: "events",
      label: "Events",
      navigation_mode: "page",
      page_slug: "events",
      sort_order: 0,
    });
    const page = {
      id: "page-1",
      owner_id: "owner-1",
      title: "Site",
      sections: [section],
      show_bottom_cta: true,
      bottom_cta_all_pages: true,
      bottom_cta_label: "Buy Tickets",
      bottom_cta_type: "url",
      bottom_cta_target: "https://example.com",
    } as unknown as Page;

    const { getByText } = renderWithSlug(page, "events");
    expect(getByText("Buy Tickets")).toBeTruthy();
  });

  it("does NOT render the BottomCTA when bottom_cta_all_pages=false", () => {
    const section = makeSection({
      id: "events",
      label: "Events",
      navigation_mode: "page",
      page_slug: "events",
      sort_order: 0,
    });
    const page = {
      id: "page-1",
      owner_id: "owner-1",
      title: "Site",
      sections: [section],
      show_bottom_cta: true,
      bottom_cta_all_pages: false,
      bottom_cta_label: "Buy Tickets",
    } as unknown as Page;

    const { queryByText } = renderWithSlug(page, "events");
    expect(queryByText("Buy Tickets")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// FloatingCTA on sub-page
// ---------------------------------------------------------------------------
describe("SectionPage — FloatingCTA on sub-page", () => {
  it("renders the FloatingCTA when floating_cta_all_pages=true and show_floating_cta=true", () => {
    const section = makeSection({
      id: "events",
      label: "Events",
      navigation_mode: "page",
      page_slug: "events",
      sort_order: 0,
    });
    const page = {
      id: "page-1",
      owner_id: "owner-1",
      title: "Site",
      sections: [section],
      show_floating_cta: true,
      floating_cta_all_pages: true,
      floating_cta_label: "Join Us",
      floating_cta_type: "url",
      floating_cta_target: "https://example.com",
    } as unknown as Page;

    const { getByText } = renderWithSlug(page, "events");
    expect(getByText("Join Us")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// cookie_consent_enabled=false
// ---------------------------------------------------------------------------
describe("SectionPage — cookie_consent_enabled=false", () => {
  it("does not render Accept cookie button when consent is disabled", () => {
    const section = makeSection({
      id: "events",
      label: "Events",
      navigation_mode: "page",
      page_slug: "events",
      sort_order: 0,
    });
    const page = {
      id: "page-1",
      owner_id: "owner-1",
      title: "Site",
      sections: [section],
      // A tracker IS enabled, so only the explicit opt-out suppresses the banner.
      posthog_enabled: true,
      cookie_consent_enabled: false,
    } as unknown as Page;

    // Rendered as the PUBLISHED route (not isPreview): the editor preview never
    // mounts the consent UI at all, which would make this assertion vacuous.
    const { queryByRole } = render(
      <MemoryRouter initialEntries={["/events"]}>
        <Routes>
          <Route path="/:slug" element={<SectionPage page={page} />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(queryByRole("button", { name: /accept/i })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Card-grid layout section on sub-page
// ---------------------------------------------------------------------------
describe("SectionPage — card-grid layout sections on sub-page", () => {
  it("renders without crashing when a child section uses card-half layout", () => {
    const mainSection = makeSection({
      id: "events",
      label: "Events",
      navigation_mode: "page",
      page_slug: "events",
      sort_order: 0,
    });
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
      id: "page-1",
      owner_id: "owner-1",
      title: "Site",
      sections: [mainSection, child1, child2],
    } as unknown as Page;

    const { getAllByText } = renderWithSlug(page, "events");
    // "Events" appears both in the nav link and the section heading
    expect(getAllByText("Events").length).toBeGreaterThan(0);
  });
});
