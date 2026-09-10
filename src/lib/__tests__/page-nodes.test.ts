import { describe, it, expect } from "vitest";
import type { Section } from "@/types";
import {
  MAIN_PAGE_ID,
  isPageNodeSection,
  pageNodeKind,
  getParentCandidates,
  getDescendantIds,
  getHiddenParentCandidates,
  sectionOwnsPageUrl,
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
    expect(pageNodeKind(mk({ id: "d", type: "metadata", navigation_mode: "external" }))).toBe("external");
  });
});

describe("parent candidates", () => {
  const self = mk({ id: "self", navigation_mode: "page" });
  const menu = mk({ id: "menu", navigation_mode: "menu" });
  const submenu = mk({ id: "sub", navigation_mode: "submenu" });
  const child = mk({ id: "child", navigation_mode: "page", parent_section_id: "self" });
  const all = [self, menu, submenu, child];

  it("excludes self, submenus, external links, and own children (no cycles)", () => {
    const external = mk({ id: "ext", navigation_mode: "external" });
    const ids = getParentCandidates(self, [...all, external]).map((s) => s.id);
    expect(ids).toContain("menu");
    expect(ids).not.toContain("self");
    expect(ids).not.toContain("sub");
    expect(ids).not.toContain("child");
    // An external link is a leaf — nothing can nest under it.
    expect(ids).not.toContain("ext");
  });

  it("excludes transitive descendants, not just direct children (5-level safe)", () => {
    // self → child → grandchild → greatgrand (a 4-deep chain under `self`).
    const grandchild = mk({ id: "gc", navigation_mode: "page", parent_section_id: "child" });
    const greatgrand = mk({ id: "ggc", navigation_mode: "page", parent_section_id: "gc" });
    const deep = [self, menu, child, grandchild, greatgrand];
    const ids = getParentCandidates(self, deep).map((s) => s.id);
    // None of self's descendants may be offered as its parent (would form a cycle).
    expect(ids).not.toContain("child");
    expect(ids).not.toContain("gc");
    expect(ids).not.toContain("ggc");
    expect(ids).toContain("menu");
  });

  it("getDescendantIds walks the whole subtree", () => {
    const grandchild = mk({ id: "gc", navigation_mode: "page", parent_section_id: "child" });
    const unrelated = mk({ id: "other", navigation_mode: "page" });
    const set = getDescendantIds("self", [self, child, grandchild, unrelated]);
    expect([...set].sort()).toEqual(["child", "gc"]);
    expect(set.has("self")).toBe(false);
    expect(set.has("other")).toBe(false);
  });

  it("hidden-parent candidates are route-owning page nodes, slug or not (draft pages hold content)", () => {
    const withSlug = mk({ id: "p", navigation_mode: "page", page_slug: "events" });
    const draft = mk({ id: "q", type: "metadata", navigation_mode: "hidden", hidden_location: "page", page_slug: "" });
    const onMain = mk({ id: "r", navigation_mode: "hidden", hidden_location: "main" });
    const ids = getHiddenParentCandidates(self, [withSlug, draft, onMain]).map((s) => s.id);
    expect(ids).toEqual(["p", "q"]);
  });
});

describe("sectionOwnsPageUrl", () => {
  it("is true for a page-mode section with a slug", () => {
    expect(sectionOwnsPageUrl(mk({ id: "a", navigation_mode: "page", page_slug: "about" }))).toBe(true);
  });

  it("is true for a hidden page pinned to its own slug", () => {
    expect(
      sectionOwnsPageUrl(mk({ id: "b", navigation_mode: "hidden", hidden_location: "page", page_slug: "promo" })),
    ).toBe(true);
  });

  it("is false for a hidden section that lives on a parent's sub-page", () => {
    expect(
      sectionOwnsPageUrl(mk({ id: "c", navigation_mode: "hidden", hidden_location: "parent", page_slug: "x" })),
    ).toBe(false);
  });

  it("is false when there is no slug", () => {
    expect(sectionOwnsPageUrl(mk({ id: "d", navigation_mode: "page" }))).toBe(false);
    expect(sectionOwnsPageUrl(mk({ id: "e", navigation_mode: "menu" }))).toBe(false);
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
    expect(newPageNodeOverrides("external", { label: "Online", parentId: "p1" })).toMatchObject({
      navigation_mode: "external",
      parent_section_id: "p1",
      content: { external_url: "", external_new_tab: true },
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
    // The child keeps its own title settings; the metadata node is title-less and its
    // <h1> is always sr-only, so the visible title comes from the content child.
    expect((child?.content as { text?: string }).text).toBe("Legal text");
  });

  it("keeps the anchor's title settings on the content child, not on the metadata node", () => {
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
    const out = ensurePageNodes([anchor]);
    const node = out.find((s) => s.type === "metadata");
    const child = out.find((s) => s.id === "terms");
    // Metadata node is structural-only: no title-presentation fields (its <h1> is
    // always sr-only regardless).
    expect(node?.show_title).toBeUndefined();
    expect(node?.description).toBeUndefined();
    // The content child retains the anchor's title intent (a hidden title stays hidden).
    expect(child?.show_title).toBe(false);
    expect(child?.show_subtitle).toBe(false);
    expect(child?.description).toBe("<p>Fine print</p>");
    expect(child?.title_alignment).toBe("center");
    expect(child?.title_color).toBe("#123456");
    expect(child?.subtitle_color).toBe("#654321");
  });

  it("keeps a visible anchor title visible on the content child after migration", () => {
    const anchor = mk({
      id: "about",
      type: "about",
      label: "About Us",
      navigation_mode: "page",
      page_slug: "about",
      // show_title unset → visible
    });
    const child = ensurePageNodes([anchor]).find((s) => s.id === "about");
    // Not force-hidden: the content section still renders its own visible title.
    expect(child?.show_title).toBeUndefined();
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

// ── Route rules (mirror of the DB trigger `validate_page_navigation`) ─────────
import {
  getAncestorCount,
  getSubtreeHeight,
  routeSlugsOf,
  sectionRequiresValidSlug,
  validatePageRoutes,
} from "@/lib/page-nodes";

describe("sectionRequiresValidSlug (DB route-owning predicate)", () => {
  it("is mode-based and ignores whether a slug is set", () => {
    expect(sectionRequiresValidSlug({ navigation_mode: "page" })).toBe(true);
    expect(sectionRequiresValidSlug({ navigation_mode: "hidden", hidden_location: "page" })).toBe(true);
    expect(sectionRequiresValidSlug({ navigation_mode: "hidden", hidden_location: "main" })).toBe(false);
    expect(sectionRequiresValidSlug({ navigation_mode: "hidden", hidden_location: "parent" })).toBe(false);
    expect(sectionRequiresValidSlug({ navigation_mode: "menu" })).toBe(false);
    expect(sectionRequiresValidSlug({ navigation_mode: "submenu" })).toBe(false);
  });
});

describe("routeSlugsOf", () => {
  it("collects non-empty slugs of every route-owning section, excluding one id", () => {
    const all = [
      mk({ id: "a", type: "metadata", navigation_mode: "page", page_slug: "festival" }),
      mk({ id: "b", type: "countdown", navigation_mode: "hidden", hidden_location: "page", page_slug: "legacy" }),
      mk({ id: "c", type: "metadata", navigation_mode: "hidden", hidden_location: "page", page_slug: "" }),
      mk({ id: "d", navigation_mode: "menu", page_slug: "stale" }),
    ];
    expect(routeSlugsOf(all)).toEqual(["festival", "legacy"]);
    expect(routeSlugsOf(all, "a")).toEqual(["legacy"]);
  });
});

describe("validatePageRoutes", () => {
  const festival = mk({ id: "festival", type: "metadata", label: "Festival", navigation_mode: "page", page_slug: "festival" });

  it("accepts the Bachata Sphere shapes: hidden own-page sections with no URL", () => {
    const sections = [
      festival,
      mk({ id: "countdown", type: "countdown", label: "Countdown", navigation_mode: "hidden", hidden_location: "page" }),
      mk({ id: "contest", type: "metadata", label: "Contest", navigation_mode: "hidden", hidden_location: "page", page_slug: "" }),
      mk({ id: "rules", label: "Rules", navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "contest" }),
    ];
    expect(validatePageRoutes(sections)).toEqual([]);
  });

  it("accepts a nav-visible page without a slug (draft page)", () => {
    expect(validatePageRoutes([mk({ id: "p", type: "metadata", label: "Draft", navigation_mode: "page", page_slug: "" })])).toEqual([]);
  });

  it.each(["Próximos_Eventos", "contacto--", "-x", "a--b", "Upper", "edit", "p"])(
    "names the page for an invalid or reserved slug %j",
    (slug) => {
      const problems = validatePageRoutes([
        mk({ id: "bad", type: "metadata", label: "Bad page", navigation_mode: "page", page_slug: slug }),
      ]);
      expect(problems).toHaveLength(1);
      expect(problems[0]?.id).toBe("bad");
      expect(problems[0]?.message).toContain('Page "Bad page"');
      expect(problems[0]?.message).toContain(`"/${slug}"`);
    },
  );

  it("does not check slugs on sections that do not own a route", () => {
    expect(validatePageRoutes([mk({ id: "m", navigation_mode: "menu", page_slug: "Not Checked" })])).toEqual([]);
  });

  it("rejects the second use of a slug (exact match) and lets empties coexist", () => {
    const problems = validatePageRoutes([
      festival,
      mk({ id: "dup", type: "metadata", label: "Dup", navigation_mode: "hidden", hidden_location: "page", page_slug: "festival" }),
      mk({ id: "e1", type: "metadata", label: "E1", navigation_mode: "hidden", hidden_location: "page", page_slug: "" }),
      mk({ id: "e2", type: "metadata", label: "E2", navigation_mode: "hidden", hidden_location: "page" }),
    ]);
    expect(problems.map((p) => p.id)).toEqual(["dup"]);
    expect(problems[0]?.message).toContain("already used by another page");
  });

  it("rejects parents that are self or not on this page", () => {
    const problems = validatePageRoutes([
      mk({ id: "a", type: "metadata", label: "A", navigation_mode: "page", parent_section_id: "a" }),
      mk({ id: "b", label: "B", navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "ghost" }),
    ]);
    expect(problems.map((p) => p.id).sort()).toEqual(["a", "b"]);
    expect(problems[0]?.message).toMatch(/parent page that doesn't exist/);
  });

  it("allows five nesting levels and rejects a sixth (and cycles)", () => {
    const chain = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        mk({
          id: `l${String(i + 1)}`,
          type: "metadata",
          label: `Level ${String(i + 1)}`,
          navigation_mode: "page",
          page_slug: `level-${String(i + 1)}`,
          parent_section_id: i === 0 ? undefined : `l${String(i)}`,
        }),
      );
    expect(validatePageRoutes(chain(5))).toEqual([]);
    const six = validatePageRoutes(chain(6));
    expect(six.map((p) => p.id)).toEqual(["l6"]);
    expect(six[0]?.message).toMatch(/deeper than 5 levels/);

    const loop = validatePageRoutes([
      mk({ id: "x", type: "metadata", label: "X", navigation_mode: "page", parent_section_id: "y" }),
      mk({ id: "y", type: "metadata", label: "Y", navigation_mode: "page", parent_section_id: "x" }),
    ]);
    expect(loop.map((p) => p.id).sort()).toEqual(["x", "y"]);
  });
});

describe("depth cap in getParentCandidates", () => {
  const chain = [
    mk({ id: "l1", navigation_mode: "page" }),
    mk({ id: "l2", navigation_mode: "page", parent_section_id: "l1" }),
    mk({ id: "l3", navigation_mode: "page", parent_section_id: "l2" }),
    mk({ id: "l4", navigation_mode: "page", parent_section_id: "l3" }),
    mk({ id: "l5", navigation_mode: "page", parent_section_id: "l4" }),
  ];

  it("measures ancestors and subtree height", () => {
    expect(getAncestorCount("l1", chain)).toBe(0);
    expect(getAncestorCount("l5", chain)).toBe(4);
    expect(getSubtreeHeight("l1", chain)).toBe(4);
    expect(getSubtreeHeight("l5", chain)).toBe(0);
  });

  it("never offers a parent that would push the moved subtree past five levels", () => {
    const leaf = mk({ id: "leaf", navigation_mode: "page" });
    const ids = getParentCandidates(leaf, [...chain, leaf]).map((s) => s.id);
    // Under l4 the leaf sits at level 5 (ok); under l5 it would be level 6.
    expect(ids).toContain("l4");
    expect(ids).not.toContain("l5");

    // A node carrying a two-level subtree can go at most under l2 (2+1+2 = 5).
    const top = mk({ id: "top", navigation_mode: "page" });
    const mid = mk({ id: "mid", navigation_mode: "page", parent_section_id: "top" });
    const bottom = mk({ id: "bottom", navigation_mode: "page", parent_section_id: "mid" });
    const withTree = getParentCandidates(top, [...chain, top, mid, bottom]).map((s) => s.id);
    expect(withTree).toContain("l2");
    expect(withTree).not.toContain("l3");
  });
});
