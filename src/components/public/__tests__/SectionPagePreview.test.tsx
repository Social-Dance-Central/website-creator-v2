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

describe("SectionPagePreview — first section flush under the navbar", () => {
  // Metadata-anchored sub-page (mirrors the reported /venue page): the metadata
  // anchor is structural-only and dropped, so the first CHILD section renders
  // directly under the navbar. It must not leave an empty ~64px top-padding band.
  const anchor = makeSection({
    id: "venue",
    type: "metadata",
    label: "Venue",
    navigation_mode: "hidden",
    hidden_location: "page",
    page_slug: "venue",
    sort_order: 0,
  });
  const child = makeSection({
    id: "venue-child",
    label: "",
    layout: "card",
    navigation_mode: "hidden",
    hidden_location: "parent",
    hidden_parent_id: "venue",
    sort_order: 1,
  });
  const subPage = { ...MINIMAL_PAGE, sections: [anchor, child] } as unknown as Page;

  it("gives a first CARD section a compact top inset — not the full band, not glued to the navbar", () => {
    const { container } = wrap(<SectionPagePreview page={subPage} slug="venue" />);
    const firstSection = container.querySelector("#section-venue-child");
    expect(firstSection?.className).toContain("pt-4 sm:pt-6 md:pt-8");
    expect(firstSection?.className).not.toContain("pt-0");
    expect(firstSection?.className).not.toContain("pt-8 sm:pt-12");
  });

  it("collapses a first FULL-WIDTH section flush under the navbar", () => {
    const fullChild = { ...child, layout: "full-width" } as Section;
    const page = { ...MINIMAL_PAGE, sections: [anchor, fullChild] } as unknown as Page;
    const { container } = wrap(<SectionPagePreview page={page} slug="venue" />);
    expect(container.querySelector("#section-venue-child")?.className).toContain("pt-0");
  });

  it("keeps the first card section's chrome (not full-bleed — flushToNav did not fire)", () => {
    const { container } = wrap(<SectionPagePreview page={subPage} slug="venue" />);
    const firstSection = container.querySelector("#section-venue-child");
    // A flush-to-nav (hero replacement) first block drops the card container for a
    // bare `w-full`; a sub-page keeps `container mx-auto` so the card chrome stays.
    expect(firstSection?.querySelector(".container.mx-auto")).not.toBeNull();
  });

  it("drops the navbar bottom border so there is no seam over the flush section", () => {
    const { container } = wrap(<SectionPagePreview page={subPage} slug="venue" />);
    const nav = container.querySelector("nav");
    expect(nav?.className ?? "").not.toContain("border-b");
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

describe("SectionPagePreview — sr-only fallback h1 gating (no double h1)", () => {
  // A metadata-anchored page whose single child section carries the given props.
  // The child's title header is rendered by SectionBlock (not the mocked
  // SectionRenderer), so its <h1> is real in the DOM.
  function metaPageWithChild(child: Partial<Section>): Page {
    const node = makeSection({
      id: "campaign",
      type: "metadata",
      label: "Campaign",
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "campaign",
      sort_order: 0,
      content: {},
    });
    const childSection = makeSection({
      id: "campaign-child",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "campaign",
      sort_order: 1,
      ...child,
    });
    return { ...MINIMAL_PAGE, sections: [node, childSection] } as unknown as Page;
  }

  const h1s = (c: HTMLElement) => Array.from(c.querySelectorAll("h1"));
  const fallbackPresent = (c: HTMLElement) =>
    h1s(c).some(
      (h) => h.classList.contains("sr-only") && (h.textContent ?? "").includes("Campaign"),
    );

  it("keeps the sr-only fallback when no section renders a visible h1", () => {
    const { container } = wrap(
      <SectionPagePreview page={metaPageWithChild({ title_heading_level: "h2", label: "Intro" })} slug="campaign" />,
    );
    expect(fallbackPresent(container)).toBe(true);
    // The h2 child adds no competing h1: the fallback is the only h1.
    expect(h1s(container)).toHaveLength(1);
  });

  it("omits the sr-only fallback when a section renders a visible h1", () => {
    const { container } = wrap(
      <SectionPagePreview
        page={metaPageWithChild({ title_heading_level: "h1", label: "Visible Heading" })}
        slug="campaign"
      />,
    );
    expect(fallbackPresent(container)).toBe(false);
    const visible = h1s(container).filter((h) => !h.classList.contains("sr-only"));
    expect(visible).toHaveLength(1);
    expect(visible[0]?.textContent).toContain("Visible Heading");
  });

  it("keeps the fallback when the section h1 is hidden via show_title=false", () => {
    const { container } = wrap(
      <SectionPagePreview
        page={metaPageWithChild({ title_heading_level: "h1", label: "Hidden", show_title: false })}
        slug="campaign"
      />,
    );
    expect(fallbackPresent(container)).toBe(true);
  });

  it("omits the fallback for a hero section whose own title is a shown h1", () => {
    const { container } = wrap(
      <SectionPagePreview
        page={metaPageWithChild({
          type: "hero",
          title_heading_level: "h1",
          label: "",
          show_title: false,
          content: { title: "Welcome", show_hero_title: true },
        })}
        slug="campaign"
      />,
    );
    expect(fallbackPresent(container)).toBe(false);
  });

  it("keeps the fallback when the section h1 has an empty label", () => {
    const { container } = wrap(
      <SectionPagePreview
        page={metaPageWithChild({ title_heading_level: "h1", label: "" })}
        slug="campaign"
      />,
    );
    expect(fallbackPresent(container)).toBe(true);
  });
});

describe("SectionPagePreview — empty metadata label", () => {
  it("emits no (empty) fallback <h1> when the page node has no label text", () => {
    const node = makeSection({
      id: "blank",
      type: "metadata",
      label: "<p></p>",
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "blank",
      sort_order: 0,
      content: {},
    });
    const page = { ...MINIMAL_PAGE, sections: [node] } as unknown as Page;
    const { container } = wrap(<SectionPagePreview page={page} slug="blank" />);
    expect(container.querySelector("h1")).toBeNull();
  });
});

describe("SectionPagePreview — in-page hero band owns its spacing", () => {
  const anchor = makeSection({
    id: "venue",
    type: "metadata",
    label: "Venue",
    navigation_mode: "hidden",
    hidden_location: "page",
    page_slug: "venue",
    sort_order: 0,
  });
  const intro = makeSection({
    id: "intro",
    label: "Intro",
    layout: "card",
    navigation_mode: "hidden",
    hidden_location: "parent",
    hidden_parent_id: "venue",
    sort_order: 1,
  });
  const hero = (overrides: Partial<Section>) =>
    makeSection({
      id: "hero-band",
      type: "hero",
      label: "Hero",
      layout: "full-width",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "venue",
      sort_order: 2,
      content: { title: "Dance with us" },
      ...overrides,
    } as Partial<Section> & { id: string });

  it("adds no wrapper padding or side inset around a full-width hero with a hidden title", () => {
    const page = { ...MINIMAL_PAGE, sections: [anchor, intro, hero({ show_title: false })] } as unknown as Page;
    const { container } = wrap(<SectionPagePreview page={page} slug="venue" />);
    const band = container.querySelector("#section-hero-band");
    expect(band?.className).toContain("pt-0");
    expect(band?.firstElementChild?.className).toContain("pb-0");
    expect(band?.firstElementChild?.className).not.toMatch(/\bpx-/);
  });

  it("keeps regular wrapper spacing when the hero's section title is visible", () => {
    const page = { ...MINIMAL_PAGE, sections: [anchor, intro, hero({ show_title: true })] } as unknown as Page;
    const { container } = wrap(<SectionPagePreview page={page} slug="venue" />);
    expect(container.querySelector("#section-hero-band")?.className).toContain("pt-8 sm:pt-12 md:pt-16");
  });
});

describe("SectionPagePreview — Minimal seams: full-bleed touches, boxed keeps a compact inset", () => {
  const anchor = makeSection({
    id: "venue",
    type: "metadata",
    label: "Venue",
    navigation_mode: "hidden",
    hidden_location: "page",
    page_slug: "venue",
    sort_order: 0,
  });
  const child = (id: string, sort: number, overrides: Partial<Section>) =>
    makeSection({
      id,
      label: id,
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "venue",
      sort_order: sort,
      ...overrides,
    } as Partial<Section> & { id: string });

  it("gives a CARD after a minimal full-width band a compact top (never glued to the band)", () => {
    const band = child("band", 1, { layout: "full-width", spacing_to_next: "minimal" });
    const card = child("card", 2, { layout: "card" });
    const page = { ...MINIMAL_PAGE, sections: [anchor, band, card] } as unknown as Page;
    const { container } = wrap(<SectionPagePreview page={page} slug="venue" />);
    expect(container.querySelector("#section-card")?.className).toContain("pt-4 sm:pt-6 md:pt-8");
  });

  it("collapses a FULL-WIDTH section after a minimal section to pt-0", () => {
    const band = child("band", 1, { layout: "full-width", spacing_to_next: "minimal" });
    const band2 = child("band2", 2, { layout: "full-width" });
    const page = { ...MINIMAL_PAGE, sections: [anchor, band, band2] } as unknown as Page;
    const { container } = wrap(<SectionPagePreview page={page} slug="venue" />);
    expect(container.querySelector("#section-band2")?.className).toContain("pt-0");
  });

  it("keeps a compact bottom inset on a minimal CARD (not pb-0)", () => {
    const card = child("card", 1, { layout: "card", spacing_to_next: "minimal" });
    const page = { ...MINIMAL_PAGE, sections: [anchor, card] } as unknown as Page;
    const { container } = wrap(<SectionPagePreview page={page} slug="venue" />);
    const inner = container.querySelector("#section-card")?.firstElementChild;
    expect(inner?.className).toContain("pb-4 sm:pb-6 md:pb-8");
  });
});
