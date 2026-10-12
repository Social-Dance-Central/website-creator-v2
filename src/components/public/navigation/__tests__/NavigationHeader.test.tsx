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

describe("NavigationHeader — external link items", () => {
  it("renders an external link as an <a> pointing at its URL, opening a new tab by default", () => {
    const sections = [
      makeSection({
        id: "online",
        label: "Clínica Ando Online",
        type: "metadata",
        navigation_mode: "external",
        content: { external_url: "https://clinicaando.uscreen.io/join" },
      }),
    ];
    const { getAllByText } = wrap(<NavigationHeader sections={sections} />);
    const links = getAllByText("Clínica Ando Online").map(
      (n) => n.closest("a") as HTMLAnchorElement,
    );
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) {
      expect(a).not.toBeNull();
      expect(a.getAttribute("href")).toBe("https://clinicaando.uscreen.io/join");
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toContain("noopener");
    }
  });

  it("keeps an external link in the same tab when external_new_tab is false", () => {
    const sections = [
      makeSection({
        id: "online",
        label: "Same Tab",
        type: "metadata",
        navigation_mode: "external",
        content: { external_url: "https://example.com", external_new_tab: false },
      }),
    ];
    const { getAllByText } = wrap(<NavigationHeader sections={sections} />);
    const a = getAllByText("Same Tab")[0]?.closest("a") as HTMLAnchorElement;
    expect(a.getAttribute("href")).toBe("https://example.com");
    expect(a.getAttribute("target")).toBeNull();
  });

  it("prepends https:// to a bare-domain external URL (matches Footer Links)", () => {
    const sections = [
      makeSection({
        id: "online",
        label: "Bare",
        type: "metadata",
        navigation_mode: "external",
        content: { external_url: "example.com/path" },
      }),
    ];
    const { getAllByText } = wrap(<NavigationHeader sections={sections} />);
    const a = getAllByText("Bare")[0]?.closest("a") as HTMLAnchorElement;
    expect(a.getAttribute("href")).toBe("https://example.com/path");
  });

  it("neutralises a javascript: external URL instead of executing it", () => {
    const sections = [
      makeSection({
        id: "online",
        label: "Evil",
        type: "metadata",
        navigation_mode: "external",
        content: { external_url: "javascript:alert(1)" },
      }),
    ];
    const { getAllByText } = wrap(<NavigationHeader sections={sections} />);
    const a = getAllByText("Evil")[0]?.closest("a") as HTMLAnchorElement;
    expect(a.getAttribute("href")).toBe("https://javascript:alert(1)");
  });

  it("skips an external link with no URL set", () => {
    const sections = [
      makeSection({
        id: "online",
        label: "Empty",
        type: "metadata",
        navigation_mode: "external",
        content: { external_url: "" },
      }),
    ];
    const { queryByText } = wrap(<NavigationHeader sections={sections} />);
    expect(queryByText("Empty")).toBeNull();
  });

  it("nests an external link under its parent submenu/page", () => {
    const sections = [
      makeSection({ id: "training", label: "Training", type: "about", navigation_mode: "page", page_slug: "training" }),
      makeSection({
        id: "online",
        label: "Online",
        type: "metadata",
        navigation_mode: "external",
        parent_section_id: "training",
        content: { external_url: "https://example.com/join" },
      }),
    ];
    const { getAllByText } = wrap(<NavigationHeader sections={sections} />);
    // The child external anchor is rendered inside the parent's flyout.
    const a = getAllByText("Online")[0]?.closest("a") as HTMLAnchorElement;
    expect(a.getAttribute("href")).toBe("https://example.com/join");
  });
});

describe("NavigationHeader — Home link", () => {
  it("does not render a Home link by default", () => {
    const { queryByText } = wrap(<NavigationHeader sections={SECTIONS} />);
    expect(queryByText("Home")).toBeNull();
  });

  it("renders a leftmost Home link pointing at / when enabled", () => {
    const { getAllByRole } = wrap(
      <NavigationHeader sections={SECTIONS} showHomeNavLink />,
    );
    const homeLinks = getAllByRole("link").filter((l) => l.textContent === "Home");
    expect(homeLinks.length).toBeGreaterThan(0);
    for (const a of homeLinks) {
      expect(a.getAttribute("href")).toBe("/");
    }
    // First desktop nav item is the Home link (leftmost). Since the navbar layouts
    // (#545) the desktop bar also holds the logo, so scope to the links list.
    const nav = document.querySelector(".hidden.md\\:flex [data-nav-links]");
    const firstLink = nav?.querySelector("a, button");
    expect(firstLink?.textContent).toBe("Home");
  });

  it("uses a custom label, falling back to 'Home' when blank", () => {
    const { getAllByText } = wrap(
      <NavigationHeader sections={SECTIONS} showHomeNavLink homeNavLabel="Start" />,
    );
    expect(getAllByText("Start").length).toBeGreaterThan(0);

    const { getAllByText: getBlank } = wrap(
      <NavigationHeader sections={SECTIONS} showHomeNavLink homeNavLabel="   " />,
    );
    expect(getBlank("Home").length).toBeGreaterThan(0);
  });

  it("in preview, clicking Home resets the pane to the main page (prevents default)", () => {
    const onPreviewNavigate = vi.fn();
    const { getAllByRole } = wrap(
      <NavigationHeader
        sections={SECTIONS}
        showHomeNavLink
        isPreview
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    // In preview the Home item renders as a <button>.
    const homeBtn = getAllByRole("button").find((b) => b.textContent === "Home");
    expect(homeBtn).toBeTruthy();
    fireEvent.click(homeBtn as HTMLElement);
    expect(onPreviewNavigate).toHaveBeenCalledWith(null);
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
