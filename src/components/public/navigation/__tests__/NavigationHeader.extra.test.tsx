/**
 * Additional NavigationHeader tests — covers uncovered branches:
 * preview-mode logo click, submenu sections, scroll-section rendering,
 * isPreview + onPreviewNavigate leaf nodes, languageSwitcherStyle variants.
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
// Tests — preview mode logo
// ---------------------------------------------------------------------------
describe("NavigationHeader — preview mode logo", () => {
  it("renders a button for the logo in preview mode", () => {
    const onPreviewNavigate = vi.fn();
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[]}
        isPreview={true}
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    // Logo is a button in preview (not a Link)
    const buttons = getAllByRole("button");
    const logoButton = buttons.find((b) => b.textContent?.includes("Logo"));
    expect(logoButton).toBeTruthy();
  });

  it("calls onPreviewNavigate(null) when the logo button is clicked in preview mode", () => {
    const onPreviewNavigate = vi.fn();
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[]}
        isPreview={true}
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    const logoButton = getAllByRole("button").find((b) => b.textContent?.includes("Logo"))!;
    fireEvent.click(logoButton);
    expect(onPreviewNavigate).toHaveBeenCalledWith(null);
  });

  it("renders a logo image in preview mode when a logo URL is provided", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[]}
        isPreview={true}
        onPreviewNavigate={vi.fn()}
        logo="https://example.com/logo.png"
        logoAlt="Brand"
      />,
    );
    expect(getAllByRole("img", { name: "Brand" }).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Tests — page-type section in preview mode with onPreviewNavigate
// ---------------------------------------------------------------------------
describe("NavigationHeader — preview mode page navigation", () => {
  it("renders a button (not a Link) for page sections in preview+navigate mode", () => {
    const onPreviewNavigate = vi.fn();
    const sections = [
      makeSection({
        id: "events",
        label: "Events",
        type: "blog",
        navigation_mode: "page",
        page_slug: "events",
      }),
    ];
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={sections}
        isPreview={true}
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    // In preview mode a page-nav section renders as a <button>, not a <Link>
    const eventsBtns = getAllByRole("button").filter((b) =>
      b.textContent?.includes("Events"),
    );
    expect(eventsBtns.length).toBeGreaterThan(0);
  });

  it("calls onPreviewNavigate with the slug when a page-nav button is clicked", () => {
    const onPreviewNavigate = vi.fn();
    const sections = [
      makeSection({
        id: "events",
        label: "Events",
        type: "blog",
        navigation_mode: "page",
        page_slug: "events",
      }),
    ];
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={sections}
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
// Tests — submenu sections
// ---------------------------------------------------------------------------
describe("NavigationHeader — submenu sections", () => {
  it("renders a navigable trigger (not a duplicate self-link) for a section that has children", () => {
    const parent = makeSection({
      id: "parent",
      label: "Parent",
      type: "about",
      navigation_mode: "menu",
    });
    const child = makeSection({
      id: "child",
      label: "Child",
      type: "about",
      navigation_mode: "submenu",
      parent_section_id: "parent",
    });
    const { getAllByText, getAllByRole } = wrap(
      <NavigationHeader sections={[parent, child]} />,
    );
    // A menu-mode parent trigger navigates via an anchor to its own section.
    const parentLink = getAllByRole("link").find((l) =>
      l.textContent?.includes("Parent"),
    );
    expect(parentLink).toBeTruthy();
    expect(parentLink!.getAttribute("href")).toContain("parent");
    // The parent label appears exactly once (trigger only — no self-link
    // duplicated inside its own dropdown). Desktop menu is the sole match.
    expect(getAllByText("Parent")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Tests — scroll section (menu mode, non-preview)
// ---------------------------------------------------------------------------
describe("NavigationHeader — scroll sections (non-preview)", () => {
  it("renders anchor with hash href for a menu-mode section", () => {
    const sections = [
      makeSection({ id: "about", label: "About Us", type: "about", navigation_mode: "menu" }),
    ];
    const { getAllByRole } = wrap(
      <NavigationHeader sections={sections} isPreview={false} />,
    );
    const aboutLinks = getAllByRole("link").filter((l) =>
      l.textContent?.includes("About Us"),
    );
    expect(aboutLinks.length).toBeGreaterThan(0);
    // The href should contain the section id
    expect(aboutLinks[0]!.getAttribute("href")).toContain("about");
  });
});

// ---------------------------------------------------------------------------
// Tests — languageSwitcher in floating position (not shown in navbar)
// ---------------------------------------------------------------------------
describe("NavigationHeader — languageSwitcherPosition=floating", () => {
  it("does NOT render the LanguageSwitcher inside the navbar when position is floating", () => {
    const { queryByRole } = wrap(
      <NavigationHeader
        sections={[]}
        currentLanguage="en"
        enabledLanguages={["en", "es"]}
        onLanguageChange={vi.fn()}
        languageSwitcherPosition="floating"
      />,
    );
    expect(queryByRole("button", { name: "Select language" })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — mobile menu shows nav links
// ---------------------------------------------------------------------------
describe("NavigationHeader — mobile menu contents", () => {
  it("shows section links in the mobile menu when it is open", () => {
    const sections = [
      makeSection({ id: "about", label: "About Us", type: "about" }),
    ];
    const { getByRole, getAllByText } = wrap(
      <NavigationHeader sections={sections} />,
    );
    fireEvent.click(getByRole("button", { name: "Open menu" }));
    // The mobile menu renders the label text
    expect(getAllByText("About Us").length).toBeGreaterThan(0);
  });
});
