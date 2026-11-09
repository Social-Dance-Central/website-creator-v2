import { describe, it, expect } from "vitest";
import { hiddenPageSectionIds, type PageVisibilitySection } from "../page-visibility.js";

const page = (id: string, extra: Partial<PageVisibilitySection> = {}): PageVisibilitySection => ({
  id, type: "metadata", show: true, navigation_mode: "page", ...extra,
});
const onPage = (id: string, pageId: string, extra: Partial<PageVisibilitySection> = {}): PageVisibilitySection => ({
  id, type: "about", show: true, navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: pageId, ...extra,
});

describe("hiddenPageSectionIds", () => {
  it("is empty when no page is hidden", () => {
    expect(hiddenPageSectionIds([page("a"), onPage("a1", "a")]).size).toBe(0);
  });

  it("takes a hidden page, its nested pages at any depth and the sections on them", () => {
    const ids = hiddenPageSectionIds([
      page("info", { show: false }),
      onPage("info-text", "info"),
      page("venue", { parent_section_id: "info" }),
      onPage("venue-map", "venue"),
      page("parking", { parent_section_id: "venue" }),
      page("other"),
      onPage("other-text", "other"),
    ]);
    expect([...ids].sort()).toEqual(["info", "info-text", "parking", "venue", "venue-map"]);
  });

  it("hides every kind of page node: submenu, hidden page, external link and legacy anchors", () => {
    const ids = hiddenPageSectionIds([
      page("menu", { navigation_mode: "submenu", show: false }),
      page("child", { parent_section_id: "menu" }),
      page("secret", { navigation_mode: "hidden", hidden_location: "page", show: false }),
      page("tickets", { navigation_mode: "external", show: false }),
      { id: "legacy", type: "about", show: false, navigation_mode: "page" },
      onPage("legacy-child", "legacy"),
    ]);
    expect([...ids].sort()).toEqual(["child", "legacy", "legacy-child", "menu", "secret", "tickets"]);
  });

  it("leaves home-page content alone, even hidden or listed under a hidden page", () => {
    const ids = hiddenPageSectionIds([
      page("info", { show: false }),
      { id: "faq", type: "faq", show: true, navigation_mode: "submenu", parent_section_id: "info" },
      { id: "off", type: "about", show: false, navigation_mode: "menu" },
    ]);
    // A content submenu under a page renders on the home page; it is not page structure.
    expect([...ids]).toEqual(["info"]);
  });

  it("is cycle-safe", () => {
    const ids = hiddenPageSectionIds([
      page("a", { show: false, parent_section_id: "b" }),
      page("b", { parent_section_id: "a" }),
    ]);
    expect([...ids].sort()).toEqual(["a", "b"]);
  });
});
