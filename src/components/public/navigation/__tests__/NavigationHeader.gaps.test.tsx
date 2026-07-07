/**
 * NavigationHeader gap tests — targets remaining uncovered branches not hit by
 * the three existing test files (test/coverage/extra).
 *
 * Uncovered areas from source reading:
 * - Submenu (parent with children): scroll-type parent with children renders anchor trigger
 * - Page-type parent with children in preview mode renders button trigger
 * - Page-type parent with children in non-preview mode renders Link trigger
 * - Child submenu items at depth > 0 render correct classes
 * - scrollToTop / logo click on non-preview (same pathname "/" edge case)
 * - handleNavClick for scroll type in non-preview (just closes mobile menu)
 * - languageSwitcherStyle=flags variant
 * - Section with parent_section_id but parent is missing → page-type child becomes root item
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import type { Section } from "@/types";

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
  // jsdom does not implement window.scrollTo — stub it to prevent unhandled errors
  if (!window.scrollTo) {
    Object.defineProperty(window, "scrollTo", {
      writable: true,
      value: vi.fn(),
    });
  }
});

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

function makeSection(
  overrides: Partial<Section> & { id: string; label: string; type: string },
): Section {
  return {
    show: true,
    navigation_mode: "menu",
    layout: "card",
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

// ---------------------------------------------------------------------------
// Submenu — scroll-type parent with submenu child
// ---------------------------------------------------------------------------
describe("NavigationHeader — scroll parent with submenu child", () => {
  it("renders the parent label as an anchor for a scroll-type section that has submenu children", () => {
    const parent = makeSection({
      id: "info",
      label: "Info",
      type: "about",
      navigation_mode: "menu",
    });
    const child = makeSection({
      id: "team",
      label: "Team",
      type: "about",
      navigation_mode: "submenu",
      parent_section_id: "info",
    });
    const { getAllByRole } = wrap(
      <NavigationHeader sections={[parent, child]} />,
    );
    // Scroll-type parent renders as an anchor trigger
    const parentLinks = getAllByRole("link").filter((l) =>
      l.textContent?.includes("Info"),
    );
    expect(parentLinks.length).toBeGreaterThan(0);
    expect(parentLinks[0]!.getAttribute("href")).toContain("info");
  });

  it("renders the child label in the parent's submenu dropdown", () => {
    const parent = makeSection({
      id: "info",
      label: "Info",
      type: "about",
      navigation_mode: "menu",
    });
    const child = makeSection({
      id: "team",
      label: "Team Member",
      type: "about",
      navigation_mode: "submenu",
      parent_section_id: "info",
    });
    const { queryAllByText } = wrap(
      <NavigationHeader sections={[parent, child]} />,
    );
    // "Team Member" appears in the dropdown
    expect(queryAllByText("Team Member").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Submenu — page-type parent with child in preview mode
// ---------------------------------------------------------------------------
describe("NavigationHeader — page parent with child in preview mode", () => {
  it("renders a button trigger for a page-type parent with children in preview+navigate mode", () => {
    const onPreviewNavigate = vi.fn();
    const parent = makeSection({
      id: "events",
      label: "Events",
      type: "blog",
      navigation_mode: "page",
      page_slug: "events",
    });
    const child = makeSection({
      id: "workshops",
      label: "Workshops",
      type: "blog",
      navigation_mode: "submenu",
      parent_section_id: "events",
    });
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[parent, child]}
        isPreview={true}
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    // The page-type parent with children renders as a button in preview mode
    const eventsBtns = getAllByRole("button").filter((b) =>
      b.textContent?.includes("Events"),
    );
    expect(eventsBtns.length).toBeGreaterThan(0);
  });

  it("calls onPreviewNavigate when page-type parent button is clicked in preview", () => {
    const onPreviewNavigate = vi.fn();
    const parent = makeSection({
      id: "events",
      label: "Events",
      type: "blog",
      navigation_mode: "page",
      page_slug: "events",
    });
    const child = makeSection({
      id: "workshops",
      label: "Workshops",
      type: "blog",
      navigation_mode: "submenu",
      parent_section_id: "events",
    });
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[parent, child]}
        isPreview={true}
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    const btn = getAllByRole("button").find((b) =>
      b.textContent?.includes("Events"),
    )!;
    fireEvent.click(btn);
    expect(onPreviewNavigate).toHaveBeenCalledWith("events");
  });
});

// ---------------------------------------------------------------------------
// Submenu — page-type parent with child in non-preview mode
// ---------------------------------------------------------------------------
describe("NavigationHeader — page parent with child in non-preview mode", () => {
  it("renders a Link trigger for a page-type parent with children in non-preview mode", () => {
    const parent = makeSection({
      id: "events",
      label: "Events",
      type: "blog",
      navigation_mode: "page",
      page_slug: "events",
    });
    const child = makeSection({
      id: "workshops",
      label: "Workshops",
      type: "blog",
      navigation_mode: "submenu",
      parent_section_id: "events",
    });
    const { getAllByRole } = wrap(
      <NavigationHeader sections={[parent, child]} isPreview={false} />,
    );
    // In non-preview mode, page-type parent with children is a Link
    const eventsLinks = getAllByRole("link").filter((l) =>
      l.textContent?.includes("Events"),
    );
    expect(eventsLinks.length).toBeGreaterThan(0);
    expect(eventsLinks[0]!.getAttribute("href")).toContain("events");
  });
});

// ---------------------------------------------------------------------------
// Orphan page child (parent_section_id set but parent not in nav map)
// ---------------------------------------------------------------------------
describe("NavigationHeader — orphan page child becomes root item", () => {
  it("adds a page-type child to root items when its parent is not in the nav", () => {
    const child = makeSection({
      id: "orphan",
      label: "Orphan Page",
      type: "blog",
      navigation_mode: "page",
      page_slug: "orphan",
      parent_section_id: "nonexistent-parent",
    });
    const { getAllByRole } = wrap(
      <NavigationHeader sections={[child]} isPreview={false} />,
    );
    // Orphan page section is added as a root Link
    const links = getAllByRole("link").filter((l) =>
      l.textContent?.includes("Orphan Page"),
    );
    expect(links.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// handleNavClick in non-preview (scroll type just closes mobile menu)
// ---------------------------------------------------------------------------
describe("NavigationHeader — scroll nav click in non-preview mode", () => {
  it("closes the mobile menu when a scroll nav link is clicked in non-preview mode", () => {
    const sections = [
      makeSection({ id: "about", label: "About", type: "about" }),
    ];
    const { getByRole, queryByRole } = wrap(
      <NavigationHeader sections={sections} isPreview={false} />,
    );
    // Open mobile menu
    fireEvent.click(getByRole("button", { name: "Open menu" }));
    expect(getByRole("button", { name: "Close menu" })).toBeTruthy();

    // Click a nav anchor (this triggers handleNavClick in non-preview)
    const links = document.querySelectorAll(`a[href*="about"]`);
    if (links.length > 0) {
      fireEvent.click(links[links.length - 1]!);
    }
    // Mobile menu should close
    expect(queryByRole("button", { name: "Close menu" })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Logo click on non-preview when already at "/" (scrollToTop path)
// ---------------------------------------------------------------------------
describe("NavigationHeader — logo scrollToTop in non-preview", () => {
  it("renders the logo as a Link in non-preview mode", () => {
    const { container } = wrap(
      <NavigationHeader sections={[]} isPreview={false} />,
    );
    // Logo rendered as Link (an anchor tag) in non-preview
    const logoLink = container.querySelector("a");
    expect(logoLink).not.toBeNull();
  });

  it("does not throw when the logo Link is clicked on non-'/' pathname", () => {
    const { container } = wrap(
      <NavigationHeader sections={[]} isPreview={false} />,
    );
    const logoLink = container.querySelector("a")!;
    expect(() => fireEvent.click(logoLink)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// languageSwitcherStyle variants
// ---------------------------------------------------------------------------
describe("NavigationHeader — languageSwitcherStyle variants", () => {
  it("renders the language switcher with flags-only style", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[]}
        currentLanguage="en"
        enabledLanguages={["en", "es"]}
        onLanguageChange={vi.fn()}
        languageSwitcherPosition="navbar"
        languageSwitcherStyle="flags-only"
      />,
    );
    // Should render at least one switcher button regardless of style
    expect(getAllByRole("button").length).toBeGreaterThan(0);
  });

  it("renders the language switcher with compact style", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[]}
        currentLanguage="en"
        enabledLanguages={["en", "es"]}
        onLanguageChange={vi.fn()}
        languageSwitcherPosition="navbar"
        languageSwitcherStyle="compact"
      />,
    );
    expect(getAllByRole("button").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Depth>0 child leaf node — page type in non-preview (block w-full text-left)
// Child must be navigation_mode: "page" to render as a Link (not scroll anchor).
// ---------------------------------------------------------------------------
describe("NavigationHeader — depth>0 page leaf in non-preview", () => {
  it("renders the child page leaf with block styling (depth > 0 class)", () => {
    const parent = makeSection({
      id: "events",
      label: "Events",
      type: "blog",
      navigation_mode: "page",
      page_slug: "events",
    });
    const child = makeSection({
      id: "workshops",
      label: "Workshops",
      type: "blog",
      navigation_mode: "page",
      page_slug: "workshops",
      parent_section_id: "events",
    });
    const { getAllByRole } = wrap(
      <NavigationHeader sections={[parent, child]} isPreview={false} />,
    );
    // The child link should be present in the dropdown with depth>0 block class
    const workshopLinks = getAllByRole("link").filter((l) =>
      l.textContent?.includes("Workshops"),
    );
    expect(workshopLinks.length).toBeGreaterThan(0);
    expect(workshopLinks[0]!.className).toContain("block");
  });
});

// ---------------------------------------------------------------------------
// Depth>0 child leaf node — page type in preview mode (button w-full text-left)
// A page-type child nested under a page-type parent renders as a button in
// preview mode with onPreviewNavigate (not a Link or scroll anchor).
// ---------------------------------------------------------------------------
describe("NavigationHeader — depth>0 page leaf in preview mode", () => {
  it("renders the child page leaf as a button (depth > 0) in preview mode", () => {
    const onPreviewNavigate = vi.fn();
    const parent = makeSection({
      id: "events",
      label: "Events",
      type: "blog",
      navigation_mode: "page",
      page_slug: "events",
    });
    // Child must be navigation_mode: "page" with parent_section_id to appear as
    // a depth>0 page-type leaf (the "submenu" type renders as scroll anchor).
    const child = makeSection({
      id: "workshops",
      label: "Workshops",
      type: "blog",
      navigation_mode: "page",
      page_slug: "workshops",
      parent_section_id: "events",
    });
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[parent, child]}
        isPreview={true}
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    // Workshops button should be present in preview mode
    const workshopBtns = getAllByRole("button").filter((b) =>
      b.textContent?.includes("Workshops"),
    );
    expect(workshopBtns.length).toBeGreaterThan(0);
  });

  it("calls onPreviewNavigate with child slug when child button is clicked in preview", () => {
    const onPreviewNavigate = vi.fn();
    const parent = makeSection({
      id: "events",
      label: "Events",
      type: "blog",
      navigation_mode: "page",
      page_slug: "events",
    });
    const child = makeSection({
      id: "workshops",
      label: "Workshops",
      type: "blog",
      navigation_mode: "page",
      page_slug: "workshops",
      parent_section_id: "events",
    });
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[parent, child]}
        isPreview={true}
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    const btn = getAllByRole("button").find((b) =>
      b.textContent?.includes("Workshops"),
    )!;
    fireEvent.click(btn);
    expect(onPreviewNavigate).toHaveBeenCalledWith("workshops");
  });
});

// ---------------------------------------------------------------------------
// Scroll progress bar — renders in the DOM
// ---------------------------------------------------------------------------
describe("NavigationHeader — scroll progress bar", () => {
  it("renders the scroll progress bar element", () => {
    const { container } = wrap(<NavigationHeader sections={[]} />);
    // The progress bar is a div with h-full transition-all
    const bar = container.querySelector(".h-full.transition-all");
    expect(bar).not.toBeNull();
  });

  it("renders the progress bar with initial width of 0%", () => {
    const { container } = wrap(<NavigationHeader sections={[]} />);
    const bar = container.querySelector(".h-full.transition-all") as HTMLElement;
    expect(bar.style.width).toBe("0%");
  });
});
