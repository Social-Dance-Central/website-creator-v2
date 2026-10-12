import { describe, it, expect } from "vitest";
import { buildAppMenuItems, buildNavItems } from "../build-nav-items";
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
