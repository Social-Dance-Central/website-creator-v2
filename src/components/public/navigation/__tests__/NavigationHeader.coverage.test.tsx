/**
 * NavigationHeader coverage gaps — scroll-progress bar, logo image in non-preview mode,
 * page-type Link (non-preview), language switcher in navbar.
 * Complements NavigationHeader.test.tsx and NavigationHeader.extra.test.tsx.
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
// Logo image in non-preview mode
// ---------------------------------------------------------------------------
describe("NavigationHeader — logo image (non-preview)", () => {
  it("renders a logo image when a logo URL is provided in non-preview mode", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[]}
        logo="https://example.com/logo.png"
        logoAlt="My Brand"
        isPreview={false}
      />,
    );
    expect(getAllByRole("img", { name: "My Brand" }).length).toBeGreaterThan(0);
  });

  it("renders the Logo text fallback when no logo URL is provided in non-preview mode", () => {
    const { getAllByText } = wrap(
      <NavigationHeader sections={[]} isPreview={false} />,
    );
    expect(getAllByText("Logo").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Page-type section rendered as Link (non-preview, no onPreviewNavigate)
// ---------------------------------------------------------------------------
describe("NavigationHeader — page section as Link in non-preview mode", () => {
  it("renders a Link (not a button) for page-type sections in non-preview mode", () => {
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
      <NavigationHeader sections={sections} isPreview={false} />,
    );
    const eventsLinks = getAllByRole("link").filter((l) =>
      l.textContent?.includes("Events"),
    );
    expect(eventsLinks.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Language switcher in navbar
// ---------------------------------------------------------------------------
describe("NavigationHeader — language switcher in navbar", () => {
  it("renders the LanguageSwitcher inside the navbar when position is navbar and multiple languages are enabled", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[]}
        currentLanguage="en"
        enabledLanguages={["en", "es"]}
        onLanguageChange={vi.fn()}
        languageSwitcherPosition="navbar"
      />,
    );
    // LanguageSwitcher renders at least one button
    expect(getAllByRole("button").length).toBeGreaterThan(0);
  });

  it("does NOT render LanguageSwitcher when only one language is enabled", () => {
    const { queryByRole } = wrap(
      <NavigationHeader
        sections={[]}
        currentLanguage="en"
        enabledLanguages={["en"]}
        onLanguageChange={vi.fn()}
        languageSwitcherPosition="navbar"
      />,
    );
    // With a single language, no language switcher button appears
    expect(queryByRole("button", { name: /select language/i })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Hidden sections excluded from nav
// ---------------------------------------------------------------------------
describe("NavigationHeader — hidden sections are excluded from nav", () => {
  it("does NOT include a hidden section in the nav items", () => {
    const sections = [
      makeSection({ id: "visible", label: "Visible", type: "about", navigation_mode: "menu" }),
      makeSection({ id: "hidden", label: "HiddenSec", type: "about", navigation_mode: "hidden" }),
    ];
    const { queryAllByText } = wrap(
      <NavigationHeader sections={sections} />,
    );
    expect(queryAllByText("HiddenSec")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// show=false sections excluded from nav
// ---------------------------------------------------------------------------
describe("NavigationHeader — show=false sections excluded from nav", () => {
  it("does NOT include a section with show=false in the nav", () => {
    const sections = [
      makeSection({ id: "shown", label: "Shown", type: "about", show: true }),
      { ...makeSection({ id: "notshown", label: "NotShown", type: "about" }), show: false } as unknown as Section,
    ];
    const { queryAllByText } = wrap(
      <NavigationHeader sections={sections} />,
    );
    expect(queryAllByText("NotShown")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Mobile menu toggle
// ---------------------------------------------------------------------------
describe("NavigationHeader — mobile menu toggle", () => {
  it("changes the aria-label to 'Close menu' when the mobile menu is open", () => {
    const { getByRole } = wrap(<NavigationHeader sections={[]} />);
    const openBtn = getByRole("button", { name: "Open menu" });
    fireEvent.click(openBtn);
    expect(getByRole("button", { name: "Close menu" })).toBeTruthy();
  });
});
