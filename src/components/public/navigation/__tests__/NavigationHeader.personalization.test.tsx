import { describe, it, expect, vi, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { buildNavbarProps } from "@/lib/public/navbar-config";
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

function makeSection(id: string, label: string): Section {
  return {
    id,
    label,
    type: "about",
    show: true,
    navigation_mode: "menu",
    layout: "card",
    background_type: "default",
    content: {},
  } as unknown as Section;
}

const SECTIONS: Section[] = [makeSection("about", "About")];

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

/** The scroll-progress bar is a class-only element (no role) — locate it by class. */
const progressBar = (root: HTMLElement) => root.querySelector(".bg-white\\/10");

describe("NavigationHeader — personalisation props", () => {
  it("defaults reproduce the pre-personalisation look (sticky, border, progress bar)", () => {
    const { container } = wrap(<NavigationHeader sections={SECTIONS} />);
    const nav = container.querySelector("nav");
    expect(nav?.className).toContain("sticky");
    expect(nav?.className).toContain("border-b");
    expect(progressBar(container)).not.toBeNull();
  });

  it("navSticky=false drops the sticky positioning", () => {
    const { container } = wrap(<NavigationHeader sections={SECTIONS} navSticky={false} />);
    expect(container.querySelector("nav")?.className).not.toContain("sticky");
  });

  it("navShowBorder=false drops the bottom border", () => {
    const { container } = wrap(<NavigationHeader sections={SECTIONS} navShowBorder={false} />);
    expect(container.querySelector("nav")?.className).not.toContain("border-b");
  });

  it("navShowProgress=false hides the scroll-progress bar", () => {
    const { container } = wrap(<NavigationHeader sections={SECTIONS} navShowProgress={false} />);
    expect(progressBar(container)).toBeNull();
  });

  it("navHeight sets the bar height inline", () => {
    const { container } = wrap(<NavigationHeader sections={SECTIONS} navHeight={80} />);
    const bar = container.querySelector<HTMLElement>("nav > div > div");
    expect(bar?.style.height).toBe("80px");
  });

  it("navLinkUppercase + weight apply to nav links", () => {
    const { getAllByText } = wrap(
      <NavigationHeader sections={SECTIONS} navLinkUppercase navLinkWeight={700} />,
    );
    const [link] = getAllByText("About");
    expect(link).toBeDefined();
    expect(link?.style.textTransform).toBe("uppercase");
    expect(link?.style.fontWeight).toBe("700");
  });

  it("injects a scoped hover-colour rule with !important (beats inline link colour)", () => {
    const { container } = wrap(
      <NavigationHeader sections={SECTIONS} navLinkHoverColor="#ff0066" />,
    );
    const style = container.querySelector("nav style");
    expect(style).not.toBeNull();
    const css = style?.textContent ?? "";
    expect(css).toContain("[data-nav-links]");
    expect(css).toContain(":hover");
    // Must be !important, else each link's inline `style={{color}}` wins and the
    // hover colour never shows. The colour itself is a custom property on the nav.
    expect(css).toContain("color:var(--nav-hover) !important");
    expect(container.querySelector("nav")?.style.getPropertyValue("--nav-hover")).toBe("#ff0066");
  });

  // SEC-PUB-1: a stored hover colour must never reach CSS text, so it cannot close
  // the rule and add global CSS on the editor origin or the exported site.
  it("never puts the hover colour into the <style> text (CSS break-out payload)", () => {
    const payload = "red}body{background:url(https://attacker.example/p.png)}a{color:red";
    const { container } = wrap(
      <NavigationHeader sections={SECTIONS} navLinkHoverColor={payload} />,
    );
    const css = container.querySelector("nav style")?.textContent ?? "";
    expect(css).not.toContain("attacker.example");
    expect(css).not.toContain("body{");
    // Exactly one rule: the static scoped hover rule.
    expect(css.split("{").length - 1).toBe(1);
  });

  it("buildNavbarProps drops the break-out payload (the page never reaches the navbar)", () => {
    const payload = "red}body{background:url(https://attacker.example/p.png)}a{color:red";
    const { container } = wrap(
      <NavigationHeader
        sections={SECTIONS}
        {...buildNavbarProps({ color_nav_hover: payload } as Page)}
      />,
    );
    expect(container.querySelector("nav style")).toBeNull();
    expect(container.innerHTML).not.toContain("attacker.example");
  });

  it("injects no hover-colour style when none is set", () => {
    const { container } = wrap(<NavigationHeader sections={SECTIONS} />);
    expect(container.querySelector("nav style")).toBeNull();
  });

  it("renders a CTA button when enabled with a label and target", () => {
    const { getAllByText } = wrap(
      <NavigationHeader
        sections={SECTIONS}
        navShowCta
        navCtaLabel="Get tickets"
        navCtaType="url"
        navCtaTarget="https://example.com/tickets"
      />,
    );
    const [cta] = getAllByText("Get tickets");
    expect(cta).toBeDefined();
    // Rendered as a real anchor to the target.
    const anchor = cta?.closest("a");
    expect(anchor?.getAttribute("href")).toBe("https://example.com/tickets");
  });

  it("does not render a CTA when enabled but no label/target is set", () => {
    const { queryByText } = wrap(<NavigationHeader sections={SECTIONS} navShowCta />);
    expect(queryByText("Get tickets")).toBeNull();
  });
});

describe("buildNavbarProps", () => {
  it("returns the pre-personalisation defaults for an empty/undefined page", () => {
    expect(buildNavbarProps(undefined)).toMatchObject({
      navSticky: true,
      navBackgroundOpacity: 90,
      navHeight: 64,
      navLogoHeight: 40,
      navShowBorder: true,
      navFullWidth: false,
      navLinkWeight: 500,
      navLinkSize: 16,
      navShowProgress: true,
      navShowCta: false,
    });
  });

  it("maps the enum + numeric fields to resolved render values", () => {
    const page = {
      nav_sticky: false,
      nav_height: "tall",
      nav_width: "full",
      nav_link_weight: "bold",
      nav_show_progress: false,
      nav_show_cta: true,
      nav_cta_style: "outline",
      nav_font: "  ",
    } as unknown as Page;
    expect(buildNavbarProps(page)).toMatchObject({
      navSticky: false,
      navHeight: 80,
      navFullWidth: true,
      navLinkWeight: 700,
      navShowProgress: false,
      navShowCta: true,
      navCtaStyle: "outline",
      navFont: undefined, // whitespace-only → unset
    });
  });
});

describe("NavigationHeader — --nav-offset (anchor jumps clear the real navbar height)", () => {
  const navOffset = () => document.documentElement.style.getPropertyValue("--nav-offset");

  it("publishes the sticky navbar's measured height on the document root", () => {
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      height: 185, top: 0, bottom: 185, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    const { unmount } = wrap(<NavigationHeader sections={SECTIONS} navLayout="stacked" />);
    expect(navOffset()).toBe("185px");
    unmount();
    // Removed on unmount so a stale offset never outlives the navbar.
    expect(navOffset()).toBe("");
    spy.mockRestore();
  });

  it("publishes 0 for a non-sticky navbar (it scrolls away, covering nothing)", () => {
    wrap(<NavigationHeader sections={SECTIONS} navSticky={false} />);
    expect(navOffset()).toBe("0px");
  });
});
