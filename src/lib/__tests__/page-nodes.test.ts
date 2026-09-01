import { describe, it, expect } from "vitest";
import type { Section } from "@/types";
import {
  MAIN_PAGE_ID,
  isPageNodeSection,
  pageNodeKind,
  getParentCandidates,
  getHiddenParentCandidates,
  newPageNodeOverrides,
  assignToMainPatch,
  assignToPageNodePatch,
  getSectionAssignment,
  groupContentByPage,
  ensurePageNodes,
} from "@/lib/page-nodes";

function mk(partial: Partial<Section> & { id: string }): Section {
  return {
    label: "Section",
    show: true,
    sort_order: 0,
    layout: "card",
    type: "about",
    content: {},
    ...partial,
  } as Section;
}

describe("isPageNodeSection", () => {
  it("treats every metadata section as a page node", () => {
    expect(isPageNodeSection(mk({ id: "a", type: "metadata" }))).toBe(true);
  });

  it("auto-adopts legacy anchors by navigation_mode", () => {
    expect(isPageNodeSection(mk({ id: "a", navigation_mode: "page" }))).toBe(true);
    expect(isPageNodeSection(mk({ id: "b", navigation_mode: "submenu" }))).toBe(true);
    expect(
      isPageNodeSection(mk({ id: "c", navigation_mode: "hidden", hidden_location: "page" })),
    ).toBe(true);
  });

  it("does not treat plain content or hidden-on-main as a page node", () => {
    expect(isPageNodeSection(mk({ id: "a", navigation_mode: "menu" }))).toBe(false);
    expect(
      isPageNodeSection(mk({ id: "b", navigation_mode: "hidden", hidden_location: "main" })),
    ).toBe(false);
    expect(
      isPageNodeSection(mk({ id: "c", navigation_mode: "hidden", hidden_location: "parent" })),
    ).toBe(false);
  });
});

describe("pageNodeKind", () => {
  it("derives kind from navigation_mode", () => {
    expect(pageNodeKind(mk({ id: "a", type: "metadata", navigation_mode: "page" }))).toBe("page");
    expect(pageNodeKind(mk({ id: "b", type: "metadata", navigation_mode: "submenu" }))).toBe("submenu");
    expect(pageNodeKind(mk({ id: "c", type: "metadata", navigation_mode: "hidden" }))).toBe("hidden");
  });
});

describe("parent candidates", () => {
  const self = mk({ id: "self", navigation_mode: "page" });
  const menu = mk({ id: "menu", navigation_mode: "menu" });
  const submenu = mk({ id: "sub", navigation_mode: "submenu" });
  const child = mk({ id: "child", navigation_mode: "page", parent_section_id: "self" });
  const all = [self, menu, submenu, child];

  it("excludes self, submenus, and own children (no cycles)", () => {
    const ids = getParentCandidates(self, all).map((s) => s.id);
    expect(ids).toContain("menu");
    expect(ids).not.toContain("self");
    expect(ids).not.toContain("sub");
    expect(ids).not.toContain("child");
  });

  it("hidden-parent candidates must own a slug", () => {
    const withSlug = mk({ id: "p", navigation_mode: "page", page_slug: "events" });
    const noSlug = mk({ id: "q", navigation_mode: "page" });
    const ids = getHiddenParentCandidates(self, [withSlug, noSlug]).map((s) => s.id);
    expect(ids).toEqual(["p"]);
  });
});

describe("field-patch builders", () => {
  it("newPageNodeOverrides sets the right nav fields per kind", () => {
    expect(newPageNodeOverrides("page", { label: "Events", slug: "events" })).toMatchObject({
      navigation_mode: "page",
      page_slug: "events",
      label: "Events",
    });
    expect(newPageNodeOverrides("submenu", { label: "Team", parentId: "p1" })).toMatchObject({
      navigation_mode: "submenu",
      parent_section_id: "p1",
    });
    expect(newPageNodeOverrides("hidden", { label: "Secret" })).toMatchObject({
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "",
    });
  });

  it("assignToMainPatch toggles nav visibility and clears attachment", () => {
    expect(assignToMainPatch(true)).toMatchObject({ navigation_mode: "menu", hidden_parent_id: undefined });
    expect(assignToMainPatch(false)).toMatchObject({
      navigation_mode: "hidden",
      hidden_location: "main",
    });
  });

  it("assignToPageNodePatch attaches under a node", () => {
    expect(assignToPageNodePatch("node-1")).toMatchObject({
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "node-1",
    });
  });
});

describe("assignment + grouping", () => {
  it("getSectionAssignment reads the current attachment", () => {
    expect(getSectionAssignment(mk({ id: "a", navigation_mode: "menu" }))).toEqual({
      target: MAIN_PAGE_ID,
      inNav: true,
    });
    expect(
      getSectionAssignment(mk({ id: "b", navigation_mode: "hidden", hidden_location: "main" })),
    ).toEqual({ target: MAIN_PAGE_ID, inNav: false });
    expect(
      getSectionAssignment(
        mk({ id: "c", navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "n1" }),
      ),
    ).toEqual({ target: "n1", inNav: false });
  });

  it("groupContentByPage splits content by page, excluding page nodes", () => {
    const node = mk({ id: "n1", type: "metadata", navigation_mode: "page", page_slug: "events", sort_order: 0 });
    const onMain = mk({ id: "m1", navigation_mode: "menu", sort_order: 1 });
    const onNode = mk({
      id: "c1",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "n1",
      sort_order: 2,
    });
    const grouped = groupContentByPage([node, onMain, onNode]);
    expect(grouped.main.map((s) => s.id)).toEqual(["m1"]);
    expect(grouped.byNodeId.get("n1")?.map((s) => s.id)).toEqual(["c1"]);
    // The metadata node itself is not content.
    expect(grouped.main).not.toContainEqual(node);
  });
});

describe("ensurePageNodes (legacy migration)", () => {
  it("returns the same array unchanged when there are no legacy anchors", () => {
    const sections = [
      mk({ id: "a", navigation_mode: "menu" }),
      mk({ id: "n", type: "metadata", navigation_mode: "page", page_slug: "events" }),
    ];
    expect(ensurePageNodes(sections)).toBe(sections);
  });

  it("splits a legacy page anchor into a metadata node + hidden content child", () => {
    const anchor = mk({
      id: "terms",
      type: "about",
      label: "Terms",
      navigation_mode: "page",
      page_slug: "terms",
      content: { text: "Legal text" },
    });
    const out = ensurePageNodes([anchor]);
    expect(out).toHaveLength(2);
    const [node, child] = out;
    // New structure node owns the URL + nav, renders no content.
    expect(node?.type).toBe("metadata");
    expect(node?.navigation_mode).toBe("page");
    expect(node?.page_slug).toBe("terms");
    expect(node?.label).toBe("Terms");
    // Old anchor is demoted to a hidden child of the node, content preserved.
    expect(child?.id).toBe("terms");
    expect(child?.type).toBe("about");
    expect(child?.navigation_mode).toBe("hidden");
    expect(child?.hidden_location).toBe("parent");
    expect(child?.hidden_parent_id).toBe(node?.id);
    expect(child?.page_slug).toBeUndefined();
    expect(child?.show_title).toBe(false);
    expect((child?.content as { text?: string }).text).toBe("Legal text");
  });

  it("carries title-presentation fields (incl. a hidden title) onto the metadata node", () => {
    const anchor = mk({
      id: "terms",
      type: "about",
      label: "Terms",
      description: "<p>Fine print</p>",
      navigation_mode: "page",
      page_slug: "terms",
      show_title: false,
      show_subtitle: false,
      title_alignment: "center",
      title_color: "#123456",
      subtitle_color: "#654321",
    });
    const node = ensurePageNodes([anchor]).find((s) => s.type === "metadata");
    // Regression (#254): the migrated node must honour the anchor's hidden title
    // instead of defaulting to visible.
    expect(node?.show_title).toBe(false);
    expect(node?.show_subtitle).toBe(false);
    expect(node?.description).toBe("<p>Fine print</p>");
    expect(node?.title_alignment).toBe("center");
    expect(node?.title_color).toBe("#123456");
    expect(node?.subtitle_color).toBe("#654321");
  });

  it("re-points sections attached to the old anchor to the new node", () => {
    const anchor = mk({ id: "events", navigation_mode: "page", page_slug: "events" });
    const attached = mk({
      id: "lineup",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "events",
    });
    const out = ensurePageNodes([anchor, attached]);
    const node = out.find((s) => s.type === "metadata");
    const child = out.find((s) => s.id === "lineup");
    expect(child?.hidden_parent_id).toBe(node?.id);
  });

  it("is idempotent — a second pass makes no further changes", () => {
    const anchor = mk({ id: "terms", navigation_mode: "page", page_slug: "terms" });
    const once = ensurePageNodes([anchor]);
    expect(ensurePageNodes(once)).toBe(once);
  });
});
