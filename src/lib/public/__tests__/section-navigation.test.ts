import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { goToSection } from "@/lib/public/section-navigation";
import type { Section } from "@/types";

const inlineSection = { id: "abc", navigation_mode: "menu", page_slug: null } as unknown as Section;
const pageSection = { id: "p1", navigation_mode: "page", page_slug: "about" } as unknown as Section;
const sections = [inlineSection, pageSection];

/** Replace window.location with a writable stub so we can observe `href` sets. */
function stubLocation(pathname: string) {
  const loc = { pathname, hash: "", href: `https://site.com${pathname}` };
  Object.defineProperty(window, "location", { value: loc, writable: true, configurable: true });
  return loc;
}

describe("goToSection", () => {
  const originalLocation = window.location;

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { value: originalLocation, configurable: true });
    vi.restoreAllMocks();
  });

  it("page-mode target navigates to the route (production)", () => {
    const loc = stubLocation("/");
    goToSection("p1", { sections, doc: document, isPreview: false });
    expect(loc.href).toBe("/about");
  });

  it("page-mode target switches the preview pane (editor)", () => {
    stubLocation("/");
    const onPreviewNavigate = vi.fn();
    goToSection("p1", { sections, doc: document, isPreview: true, onPreviewNavigate });
    expect(onPreviewNavigate).toHaveBeenCalledWith("about");
  });

  it("production on a subpage defers an inline target to the home-page hash", () => {
    const loc = stubLocation("/eventos");
    goToSection("abc", { sections, doc: document, isPreview: false });
    expect(loc.href).toBe("/#section-abc");
  });

  it("production on the home page scrolls to the in-page element", () => {
    stubLocation("/");
    const el = document.createElement("div");
    el.id = "section-abc";
    const scrollIntoView = vi.fn();
    el.scrollIntoView = scrollIntoView;
    document.body.appendChild(el);
    goToSection("abc", { sections, doc: document, isPreview: false });
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("preview without a nav callback and no element falls back to real navigation", () => {
    // Reproduces the published-subpage bug: a 'preview' render with no preview
    // iframe / callback must not dead-end — it navigates home for real.
    const loc = stubLocation("/eventos");
    goToSection("abc", { sections, doc: document, isPreview: true });
    expect(loc.href).toBe("/#section-abc");
  });

  it("preview with a present element scrolls inside the previewed doc", () => {
    stubLocation("/");
    const el = document.createElement("div");
    el.id = "section-abc";
    const scrollIntoView = vi.fn();
    el.scrollIntoView = scrollIntoView;
    document.body.appendChild(el);
    goToSection("abc", { sections, doc: document, isPreview: true });
    expect(scrollIntoView).toHaveBeenCalled();
  });
});
