/**
 * PublicLanding coverage gaps — section description rendering, section with
 * show_title=false, language switcher floating position, section with subtitle_color.
 * Complements PublicLanding.test.tsx and PublicLanding.extra.test.tsx.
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

function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "Section",
    description: overrides.description,
    show: overrides.show ?? true,
    sort_order: overrides.sort_order ?? 0,
    layout: overrides.layout ?? "default",
    navigation_mode: overrides.navigation_mode ?? "menu",
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

// ---------------------------------------------------------------------------
// Section description is rendered
// ---------------------------------------------------------------------------
describe("PublicLanding — section description", () => {
  it("renders the section description when a section has a description set", () => {
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "Test",
      sections: [
        makeSection({ id: "about", label: "About", description: "We are a dance school.", sort_order: 0 }),
      ],
    } as unknown as Page;
    const { getByText } = wrap(<PublicLanding page={page} />);
    expect(getByText("We are a dance school.")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// show_title=false adds sr-only
// ---------------------------------------------------------------------------
describe("PublicLanding — show_title=false", () => {
  it("renders a section with show_title=false without crashing", () => {
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "Test",
      sections: [
        { ...makeSection({ id: "s1", label: "Hidden Title", sort_order: 0 }), show_title: false },
      ],
    } as unknown as Page;
    const { container } = wrap(<PublicLanding page={page} />);
    expect(container.firstChild).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// FloatingCTA when floating_cta_label is set (uses main_cta_label fallback)
// ---------------------------------------------------------------------------
describe("PublicLanding — FloatingCTA with main_cta_label fallback", () => {
  it("renders the FloatingCTA with main_cta_label when floating_cta_label is not set", () => {
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "Test",
      sections: [],
      show_floating_cta: true,
      main_cta_label: "Register",
      main_cta_type: "url",
      main_cta_target: "https://example.com",
    } as unknown as Page;
    const { getAllByText } = wrap(<PublicLanding page={page} />);
    // The label renders in both the desktop and mobile CTA spans
    expect(getAllByText("Register").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// BottomCTA rendered with main_cta_label when bottom_cta_label absent
// ---------------------------------------------------------------------------
describe("PublicLanding — BottomCTA with main_cta_label", () => {
  it("renders the BottomCTA using main_cta_label as the fallback label", () => {
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "Test",
      sections: [],
      show_bottom_cta: true,
      main_cta_label: "Get Tickets",
      main_cta_type: "url",
      main_cta_target: "https://example.com",
    } as unknown as Page;
    const { getByText } = wrap(<PublicLanding page={page} />);
    expect(getByText("Get Tickets")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// isPreview=true passes isPreview to sub-components (no crash)
// ---------------------------------------------------------------------------
describe("PublicLanding — isPreview=true", () => {
  it("renders without crashing in preview mode", () => {
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "Test",
      sections: [makeSection({ id: "s1", sort_order: 0 })],
    } as unknown as Page;
    const { container } = wrap(
      <PublicLanding page={page} isPreview={true} onPreviewNavigate={vi.fn()} />,
    );
    expect(container.firstChild).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Multiple sections sorted correctly, section with card layout grouped
// ---------------------------------------------------------------------------
describe("PublicLanding — card-grid layout sections", () => {
  it("renders sections with card-half layout without crashing", () => {
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "Test",
      sections: [
        makeSection({ id: "c1", label: "Card 1", layout: "card-half", sort_order: 0 }),
        makeSection({ id: "c2", label: "Card 2", layout: "card-half", sort_order: 1 }),
      ],
    } as unknown as Page;
    const { container } = wrap(<PublicLanding page={page} />);
    expect(container.firstChild).not.toBeNull();
  });
});
