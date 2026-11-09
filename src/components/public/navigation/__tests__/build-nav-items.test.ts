import { describe, it, expect } from "vitest";
import { PAGE_MENU_TOP, buildAppMenuItems, buildNavItems, buildPageMenuItems, pageMenuParentId } from "../build-nav-items";
import type { Section } from "@/types";

function s(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "metadata",
    label: overrides.id,
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "page",
    content: {},
    ...overrides,
  } as unknown as Section;
}

describe("buildNavItems", () => {
  it("nests child pages under their parent and prepends the optional Home item", () => {
    const items = buildNavItems(
      [
        s({ id: "info", page_slug: "info" }),
        s({ id: "venue", page_slug: "venue", parent_section_id: "info" }),
      ],
      { showHomeNavLink: true, homeNavLabel: " " },
    );
    expect(items.map((i) => i.label)).toEqual(["Home", "info"]);
    expect(items[1]?.children?.map((c) => c.target)).toEqual(["/venue"]);
  });

  it("drops hidden sections and slug-less pages without children", () => {
    const items = buildNavItems([
      s({ id: "draft" }),
      s({ id: "secret", page_slug: "secret", navigation_mode: "hidden" }),
      s({ id: "off", page_slug: "off", show: false }),
    ]);
    expect(items).toEqual([]);
  });

  it("drops the pages nested under a hidden page instead of promoting them", () => {
    const items = buildNavItems([
      s({ id: "info", page_slug: "info", show: false }),
      s({ id: "venue", page_slug: "venue", parent_section_id: "info" }),
      s({ id: "tickets", navigation_mode: "external", parent_section_id: "info", content: { external_url: "https://t.example" } }),
      s({ id: "faq", page_slug: "faq" }),
    ]);
    expect(items.map((i) => i.id)).toEqual(["faq"]);
  });
});

describe("buildAppMenuItems", () => {
  it("flattens pages depth-first and keeps external links, skipping scroll, Home and draft parents", () => {
    const nav = buildNavItems(
      [
        s({ id: "about", type: "about", navigation_mode: "menu" }),
        s({ id: "program" }), // slug-less parent: dropdown only, no destination
        s({ id: "workshops", page_slug: "workshops", parent_section_id: "program" }),
        s({ id: "parties", page_slug: "parties", parent_section_id: "program" }),
        s({ id: "venue", page_slug: "venue" }),
        s({ id: "tickets", navigation_mode: "external", content: { external_url: "https://t.example" } }),
      ],
      { showHomeNavLink: true },
    );
    expect(buildAppMenuItems(nav).map((i) => i.id)).toEqual([
      "workshops",
      "parties",
      "venue",
      "tickets",
    ]);
  });
});

describe("buildPageMenuItems", () => {
  const nav = buildNavItems([
    s({ id: "about", type: "about", navigation_mode: "menu" }),
    s({ id: "info", page_slug: "info" }),
    s({ id: "venue", page_slug: "venue", parent_section_id: "info" }),
    s({ id: "faq", page_slug: "faq", parent_section_id: "info" }),
    s({ id: "parking", page_slug: "parking", parent_section_id: "venue" }),
    s({ id: "program" }), // slug-less dropdown container
    s({ id: "workshops", page_slug: "workshops", parent_section_id: "program" }),
    s({ id: "draft", parent_section_id: "info" }), // no URL, no children → not in nav
    s({ id: "tickets", navigation_mode: "external", content: { external_url: "https://t.example" } }),
  ]);

  it("lists only the top level, looking through URL-less containers", () => {
    expect(buildPageMenuItems(nav, null).map((i) => i.id)).toEqual(["info", "workshops", "tickets"]);
  });

  it("lists a page's direct sub-pages without flattening grandchildren", () => {
    expect(buildPageMenuItems(nav, "info").map((i) => i.id)).toEqual(["venue", "faq"]);
    expect(buildPageMenuItems(nav, "venue").map((i) => i.id)).toEqual(["parking"]);
    expect(buildPageMenuItems(nav, "info").every((i) => i.children?.length === 0)).toBe(true);
  });

  it("is empty for a leaf or unknown page", () => {
    expect(buildPageMenuItems(nav, "faq")).toEqual([]);
    expect(buildPageMenuItems(nav, "nope")).toEqual([]);
  });
});

describe("pageMenuParentId", () => {
  const onSubPage = { id: "pm", navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "info" } as const;
  const onHome = { id: "pm", navigation_mode: "menu" } as const;

  it("defaults to the page the section sits on (top level on home)", () => {
    expect(pageMenuParentId(onSubPage, "")).toBe("info");
    expect(pageMenuParentId(onHome, undefined)).toBeNull();
    expect(pageMenuParentId({ id: "legacy", navigation_mode: "page" }, "")).toBe("legacy");
  });

  it("honours an explicit top-level or page source", () => {
    expect(pageMenuParentId(onSubPage, PAGE_MENU_TOP)).toBeNull();
    expect(pageMenuParentId(onHome, "venue")).toBe("venue");
  });
});
