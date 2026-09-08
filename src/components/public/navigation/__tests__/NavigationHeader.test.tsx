import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { SiteNavigateProvider } from "@/components/public/SiteNavigateContext";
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

const SECTIONS: Section[] = [
  makeSection({ id: "about", label: "About", type: "about" }),
  makeSection({ id: "gallery", label: "Gallery", type: "enhanced_gallery" }),
];

describe("NavigationHeader — renders nav links", () => {
  it("renders an anchor for each visible scroll section", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader sections={SECTIONS} />,
    );
    // Both desktop and mobile versions exist in the DOM (mobile hidden via CSS)
    const links = getAllByRole("link");
    const aboutLinks = links.filter((l) => l.textContent === "About");
    expect(aboutLinks.length).toBeGreaterThan(0);
  });

  it("does not render nav items for hidden sections", () => {
    const sections = [
      makeSection({ id: "about", label: "About", type: "about", show: false }),
    ];
    const { queryByText } = wrap(
      <NavigationHeader sections={sections} />,
    );
    expect(queryByText("About")).toBeNull();
  });

  it("does not render nav items for sections with navigation_mode = hidden", () => {
    const sections = [
      makeSection({
        id: "about",
        label: "About",
        type: "about",
        navigation_mode: "hidden",
      }),
    ];
    const { queryByText } = wrap(
      <NavigationHeader sections={sections} />,
    );
    expect(queryByText("About")).toBeNull();
  });
});

describe("NavigationHeader — logo", () => {
  it("renders the logo text when no logo image is provided", () => {
    const { getAllByText } = wrap(
      <NavigationHeader sections={[]} />,
    );
    expect(getAllByText("Logo").length).toBeGreaterThan(0);
  });

  it("renders an img when a logo url is provided", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader sections={[]} logo="https://example.com/logo.png" logoAlt="My Logo" />,
    );
    const logos = getAllByRole("img", { name: "My Logo" });
    expect(logos.length).toBeGreaterThan(0);
  });
});

describe("NavigationHeader — mobile menu toggle", () => {
  it("shows the Open menu button when the mobile menu is closed", () => {
    const { getByRole } = wrap(
      <NavigationHeader sections={SECTIONS} />,
    );
    expect(getByRole("button", { name: "Open menu" })).toBeTruthy();
  });

  it("opens the mobile menu when the hamburger button is clicked", () => {
    const { getByRole, queryByRole } = wrap(
      <NavigationHeader sections={SECTIONS} />,
    );
    // Before click: mobile menu is closed, so Close menu button doesn't exist
    expect(queryByRole("button", { name: "Close menu" })).toBeNull();
    fireEvent.click(getByRole("button", { name: "Open menu" }));
    expect(getByRole("button", { name: "Close menu" })).toBeTruthy();
  });

  it("closes the mobile menu when the close button is clicked", () => {
    const { getByRole, queryByRole } = wrap(
      <NavigationHeader sections={SECTIONS} />,
    );
    fireEvent.click(getByRole("button", { name: "Open menu" }));
    fireEvent.click(getByRole("button", { name: "Close menu" }));
    expect(queryByRole("button", { name: "Close menu" })).toBeNull();
  });
});

describe("NavigationHeader — language switcher", () => {
  it("renders the LanguageSwitcher when enabledLanguages has more than one entry", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={[]}
        currentLanguage="en"
        enabledLanguages={["en", "es"]}
        onLanguageChange={vi.fn()}
        languageSwitcherPosition="navbar"
      />,
    );
    // The nav renders the language switcher twice: once in the desktop menu and
    // once in the mobile controls row — both are in the DOM.
    const btns = getAllByRole("button", { name: "Select language" });
    expect(btns.length).toBeGreaterThan(0);
  });

  it("does not render the LanguageSwitcher when only one language is enabled", () => {
    const { queryByRole } = wrap(
      <NavigationHeader
        sections={[]}
        currentLanguage="en"
        enabledLanguages={["en"]}
        onLanguageChange={vi.fn()}
        languageSwitcherPosition="navbar"
      />,
    );
    expect(queryByRole("button", { name: "Select language" })).toBeNull();
  });
});

describe("NavigationHeader — page-type sections", () => {
  it("renders a Link for a page-type section (non-preview)", () => {
    const sections = [
      makeSection({
        id: "blog",
        label: "Blog",
        type: "blog",
        navigation_mode: "page",
        page_slug: "blog",
      }),
    ];
    const { getAllByRole } = wrap(
      <NavigationHeader sections={sections} />,
    );
    const blogLinks = getAllByRole("link").filter((l) => l.textContent?.includes("Blog"));
    expect(blogLinks.length).toBeGreaterThan(0);
  });
});

describe("NavigationHeader — client-side scroll navigation", () => {
  it("without a SiteNavigate provider, a scroll link keeps native navigation", () => {
    const { getAllByRole } = wrap(<NavigationHeader sections={SECTIONS} />);
    const link = getAllByRole("link").find((l) => l.textContent === "About");
    expect(link).toBeTruthy();
    // fireEvent.click returns true when the default action was NOT prevented.
    const notPrevented = fireEvent.click(link as HTMLElement);
    expect(notPrevented).toBe(true);
  });

  it("with a SiteNavigate provider, a scroll link is handled client-side (default prevented)", () => {
    const navigate = vi.fn();
    const { getAllByRole } = render(
      <MemoryRouter>
        <SiteNavigateProvider value={navigate}>
          <NavigationHeader sections={SECTIONS} />
        </SiteNavigateProvider>
      </MemoryRouter>,
    );
    const link = getAllByRole("link").find((l) => l.textContent === "About");
    expect(link).toBeTruthy();
    const notPrevented = fireEvent.click(link as HTMLElement);
    expect(notPrevented).toBe(false);
  });
});
