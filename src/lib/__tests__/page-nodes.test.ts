import { describe, it, expect } from "vitest";
import type { Section } from "@/types";
import {
  MAIN_PAGE_ID,
  isPageNodeSection,
  pageNodeKind,
  getParentCandidates,
  getDescendantIds,
  sectionOwnsPageUrl,
  newPageNodeOverrides,
  assignToMainPatch,
  assignToPageNodePatch,
  getSectionAssignment,
  groupContentByPage,
  hiddenAncestor,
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

// ── Route rules (mirror of the DB trigger `validate_page_navigation`) ─────────
import {
  getSubtreeHeight,
  routeSlugsOf,
  sectionRequiresValidSlug,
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

describe("depth cap in getParentCandidates", () => {
  const chain = [
    mk({ id: "l1", navigation_mode: "page" }),
    mk({ id: "l2", navigation_mode: "page", parent_section_id: "l1" }),
    mk({ id: "l3", navigation_mode: "page", parent_section_id: "l2" }),
    mk({ id: "l4", navigation_mode: "page", parent_section_id: "l3" }),
    mk({ id: "l5", navigation_mode: "page", parent_section_id: "l4" }),
  ];

  it("measures subtree height", () => {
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

describe("hiddenAncestor", () => {
  it("returns the nearest hidden page a node is nested under", () => {
    const all = [
      mk({ id: "info", show: false }),
      mk({ id: "venue", parent_section_id: "info" }),
      mk({ id: "parking", parent_section_id: "venue" }),
    ];
    expect(hiddenAncestor(all[2]!, all)?.id).toBe("info");
    expect(hiddenAncestor(all[0]!, all)).toBeUndefined();
  });

  it("is undefined for a top-level page and cycle-safe", () => {
    const a = mk({ id: "a", parent_section_id: "b" });
    const b = mk({ id: "b", parent_section_id: "a" });
    expect(hiddenAncestor(a, [a, b])).toBeUndefined();
    expect(hiddenAncestor(mk({ id: "top" }), [])).toBeUndefined();
  });
});

// ── Changing a page's kind ─────────────────────────────────────────────────────
import { pageKindChoices, pageKindOwnsUrl, planPageKindChange, type PageNodeKind } from "@/lib/page-nodes";

describe("pageKindChoices", () => {
  it("lets a page node be any kind, in the Add page order", () => {
    const node = mk({ id: "n", type: "metadata", navigation_mode: "hidden", hidden_location: "page" });
    expect(pageKindChoices(node)).toEqual(["page", "submenu", "external", "hidden"]);
  });

  it("keeps a legacy anchor (content that renders itself) between the kinds that own a URL", () => {
    expect(pageKindChoices(mk({ id: "a", navigation_mode: "page", page_slug: "about" }))).toEqual(["page", "hidden"]);
    expect(
      pageKindChoices(mk({ id: "b", navigation_mode: "hidden", hidden_location: "page", page_slug: "promo" })),
    ).toEqual(["page", "hidden"]);
  });

  it("gives a legacy submenu (content on the home page) no other kind", () => {
    expect(pageKindChoices(mk({ id: "s", navigation_mode: "submenu" }))).toEqual(["submenu"]);
  });
});

describe("planPageKindChange", () => {
  /** A content section placed on page node `nodeId`. */
  const placedOn = (nodeId: string) =>
    mk({ id: `on-${nodeId}`, navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: nodeId });

  it("turns a hidden page into a sub-page in place: only the navigation fields change", () => {
    const hidden = mk({
      id: "n", type: "metadata", label: "Promo", navigation_mode: "hidden", hidden_location: "page",
      page_slug: "promo", content: { seo_title: "Promo" },
    });
    // The slug, the settings in `content` and the sections placed on it are not in
    // the patch, so they stay as they are.
    expect(planPageKindChange(hidden, "page", [hidden, placedOn("n")])).toStrictEqual({
      patches: [{ id: "n", patch: { navigation_mode: "page", hidden_location: undefined, hidden_parent_id: undefined } }],
      movedUpIds: [],
    });
  });

  it("turns a sub-page into a hidden page: it leaves the menu tree and its nested pages move up to its parent", () => {
    const top = mk({ id: "top", type: "metadata", navigation_mode: "page", page_slug: "top" });
    const info = mk({ id: "n", type: "metadata", navigation_mode: "page", page_slug: "info", parent_section_id: "top" });
    const venue = mk({ id: "venue", type: "metadata", navigation_mode: "page", page_slug: "venue", parent_section_id: "n" });
    const faq = mk({ id: "faq", type: "metadata", navigation_mode: "submenu", parent_section_id: "n" });
    const elsewhere = mk({ id: "other", type: "metadata", navigation_mode: "page", page_slug: "other", parent_section_id: "top" });

    expect(planPageKindChange(info, "hidden", [top, info, venue, faq, elsewhere, placedOn("n")])).toStrictEqual({
      patches: [
        {
          id: "n",
          patch: { navigation_mode: "hidden", hidden_location: "page", hidden_parent_id: undefined, parent_section_id: undefined },
        },
        { id: "venue", patch: { parent_section_id: "top" } },
        { id: "faq", patch: { parent_section_id: "top" } },
      ],
      movedUpIds: ["venue", "faq"],
    });
  });

  it("moves nested pages to the top level when a top-level page becomes an external link", () => {
    const menu = mk({ id: "n", type: "metadata", navigation_mode: "submenu" });
    const kid = mk({ id: "kid", type: "metadata", navigation_mode: "page", page_slug: "kid", parent_section_id: "n" });
    expect(planPageKindChange(menu, "external", [menu, kid])).toStrictEqual({
      patches: [
        {
          id: "n",
          patch: { navigation_mode: "external", hidden_location: undefined, hidden_parent_id: undefined, page_slug: undefined },
        },
        { id: "kid", patch: { parent_section_id: undefined } },
      ],
      movedUpIds: ["kid"],
    });
  });

  it("keeps the nested pages and the parent of a sub-page that becomes a submenu, and drops its URL", () => {
    const page = mk({ id: "n", type: "metadata", navigation_mode: "page", page_slug: "team", parent_section_id: "top" });
    const kid = mk({ id: "kid", type: "metadata", navigation_mode: "page", page_slug: "kid", parent_section_id: "n" });
    expect(planPageKindChange(page, "submenu", [page, kid])).toStrictEqual({
      patches: [
        {
          id: "n",
          patch: { navigation_mode: "submenu", hidden_location: undefined, hidden_parent_id: undefined, page_slug: undefined },
        },
      ],
      movedUpIds: [],
    });
  });

  it("refuses a kind with no page of its own while sections are placed on the node", () => {
    const hidden = mk({ id: "n", type: "metadata", navigation_mode: "hidden", hidden_location: "page", page_slug: "promo" });
    expect(planPageKindChange(hidden, "submenu", [hidden, placedOn("n")])).toBeNull();
    expect(planPageKindChange(hidden, "external", [hidden, placedOn("n")])).toBeNull();
    // Sections placed on another page don't count, and an empty page can change.
    expect(planPageKindChange(hidden, "submenu", [hidden, placedOn("other")])).not.toBeNull();
    expect(planPageKindChange(hidden, "external", [hidden])).not.toBeNull();
  });

  it("is null for the kind the node already is", () => {
    const page = mk({ id: "n", type: "metadata", navigation_mode: "page", page_slug: "team" });
    expect(planPageKindChange(page, "page", [page])).toBeNull();
  });

  it("only moves a legacy anchor between sub-page and hidden page", () => {
    const legacy = mk({ id: "n", type: "about", navigation_mode: "page", page_slug: "about" });
    expect(planPageKindChange(legacy, "hidden", [legacy])?.patches[0]?.patch).toMatchObject({
      navigation_mode: "hidden",
      hidden_location: "page",
    });
    expect(planPageKindChange(legacy, "submenu", [legacy])).toBeNull();
    expect(planPageKindChange(legacy, "external", [legacy])).toBeNull();
    const legacySubmenu = mk({ id: "s", type: "about", navigation_mode: "submenu", parent_section_id: "n" });
    expect(planPageKindChange(legacySubmenu, "page", [legacy, legacySubmenu])).toBeNull();
  });

  const KINDS: PageNodeKind[] = ["page", "submenu", "external", "hidden"];
  const transitions = KINDS.flatMap((from) => KINDS.filter((to) => to !== from).map((to) => [from, to] as const));

  it.each(transitions)("%s → %s leaves the node with the navigation fields of a new %s", (from, to) => {
    const node = mk({
      id: "n", type: "metadata", ...newPageNodeOverrides(from, { label: "Info", slug: "info" }),
    } as Partial<Section> & { id: string });
    const plan = planPageKindChange(node, to, [node]);
    const after = { ...node, ...plan?.patches[0]?.patch } as Section;
    const fresh = newPageNodeOverrides(to, { label: "Info" });

    expect(pageNodeKind(after)).toBe(to);
    expect(after.navigation_mode).toBe(fresh.navigation_mode);
    expect(after.hidden_location).toBe(fresh.hidden_location);
    // The database only checks a slug on a kind that owns a URL; the others carry none.
    expect(sectionRequiresValidSlug(after)).toBe(pageKindOwnsUrl(to));
    expect(after.page_slug).toBe(pageKindOwnsUrl(from) && pageKindOwnsUrl(to) ? "info" : undefined);
  });
});

// ── Dropping a row on the Pages tab's other list ───────────────────────────────
import { pageListOf, planPageListDrop } from "@/lib/page-nodes";

describe("planPageListDrop", () => {
  const page = (id: string, parent?: string) =>
    mk({ id, type: "metadata", navigation_mode: "page", page_slug: id, parent_section_id: parent });
  const hidden = (id: string) =>
    mk({ id, type: "metadata", navigation_mode: "hidden", hidden_location: "page", page_slug: id });

  it("sorts page nodes into the menu tree or the hidden list", () => {
    expect(pageListOf(page("a"))).toBe("tree");
    expect(pageListOf(mk({ id: "s", type: "metadata", navigation_mode: "submenu" }))).toBe("tree");
    expect(pageListOf(mk({ id: "e", type: "metadata", navigation_mode: "external" }))).toBe("tree");
    expect(pageListOf(hidden("h"))).toBe("hidden");
  });

  it("makes a hidden page a sub-page beside the row it is dropped on", () => {
    const all = [page("info"), page("venue", "info"), page("faq", "info"), hidden("promo")];
    // Just before FAQ: right after Venue in the section order.
    expect(planPageListDrop(all[3]!, "tree", all, { id: "faq", parentId: "info" })).toEqual({
      kind: "page", parentId: "info", after: "venue", movedUpIds: [],
    });
    expect(planPageListDrop(all[3]!, "tree", all, { id: "faq", parentId: "info", after: true })).toMatchObject({
      parentId: "info", after: "faq",
    });
    // Beside a top-level row it is top level too.
    expect(planPageListDrop(all[3]!, "tree", all, { id: "info", parentId: null })?.parentId).toBeUndefined();
  });

  it("lands where the row is SHOWN, not under a parent the list does not show", () => {
    // A search shows only Venue, at the top level: Info, its stored parent, is filtered
    // out (and unpublished, so nesting the page under it would take it off the site).
    const all = [mk({ ...page("info"), show: false }), page("venue", "info"), hidden("promo")];
    const drop = planPageListDrop(all[2]!, "tree", all, { id: "venue", parentId: null });
    expect(drop?.parentId).toBeUndefined();
    expect(drop?.after).toBe("info");
  });

  it("makes a row of the tree a hidden page and reports the nested pages that move up", () => {
    const all = [page("info"), page("venue", "info"), hidden("promo")];
    expect(planPageListDrop(all[0]!, "hidden", all, { id: "promo", after: true })).toEqual({
      kind: "hidden", parentId: undefined, after: "promo", movedUpIds: ["venue"],
    });
    // A hidden page never takes a parent, whatever the row says.
    expect(planPageListDrop(all[1]!, "hidden", all, { id: "promo", parentId: "info" })?.parentId).toBeUndefined();
  });

  it("puts the node first in the list when no row is given, or last when the list is empty", () => {
    const all = [mk({ id: "about" }), page("info"), hidden("promo"), hidden("old")];
    // Before Info, the tree's first row: right after the About section.
    expect(planPageListDrop(all[3]!, "tree", all)?.after).toBe("about");
    // Before Promo, the hidden list's first row. Info itself is not counted as its own neighbour.
    expect(planPageListDrop(all[1]!, "hidden", all)?.after).toBe("about");
    const noHidden = [page("info"), page("venue")];
    expect(planPageListDrop(noHidden[0]!, "hidden", noHidden)?.after).toBe("venue");
    // Nothing before it: it becomes the first section.
    const onlyPages = [page("info"), hidden("promo")];
    expect(planPageListDrop(onlyPages[1]!, "tree", onlyPages)?.after).toBeNull();
  });

  it("is null for the node's own list, a row that is not in the list, and a kind that can't change", () => {
    const content = mk({ id: "about" });
    const legacySubmenu = mk({ id: "salsa", type: "about", navigation_mode: "submenu", parent_section_id: "info" });
    const all = [content, page("info"), page("venue"), legacySubmenu, hidden("promo")];
    expect(planPageListDrop(all[1]!, "tree", all, { id: "venue" })).toBeNull();
    expect(planPageListDrop(all[4]!, "hidden", all)).toBeNull();
    // A content section and a row of the node's own list are not rows of the target list.
    expect(planPageListDrop(all[4]!, "tree", all, { id: "about" })).toBeNull();
    expect(planPageListDrop(all[1]!, "hidden", all, { id: "venue" })).toBeNull();
    expect(planPageListDrop(all[1]!, "hidden", all, { id: "missing" })).toBeNull();
    expect(planPageListDrop(legacySubmenu, "hidden", all, { id: "promo" })).toBeNull();
  });

  it("refuses a row whose level would push the node's subtree past five levels", () => {
    const chain = [page("l1"), page("l2", "l1"), page("l3", "l2"), page("l4", "l3"), page("l5", "l4")];
    // A hidden page with a page nested under it carries a two-level subtree.
    const all = [...chain, hidden("promo"), page("kid", "promo")];
    const promo = all[5]!;
    expect(planPageListDrop(promo, "tree", all, { id: "l4", parentId: "l3" })?.parentId).toBe("l3");
    // Beside l5 it could not be nested, and landing anywhere else is not what is shown.
    expect(planPageListDrop(promo, "tree", all, { id: "l5", parentId: "l4" })).toBeNull();
  });

  it("refuses a row that is one of the node's own nested pages", () => {
    // Kid is nested under the hidden page, so the tree shows it at the top level. Once
    // Promo is in the tree, Kid is drawn under it: Promo can't land below Kid.
    const all = [hidden("promo"), page("kid", "promo"), page("grandkid", "kid"), page("info")];
    expect(planPageListDrop(all[0]!, "tree", all, { id: "kid", parentId: null })).toBeNull();
    expect(planPageListDrop(all[0]!, "tree", all, { id: "kid", parentId: null, after: true })).toBeNull();
    expect(planPageListDrop(all[0]!, "tree", all, { id: "grandkid", parentId: "kid" })).toBeNull();
    // Any other row, or the list's title, takes it with its nested pages.
    expect(planPageListDrop(all[0]!, "tree", all, { id: "info", parentId: null })).toMatchObject({ kind: "page", after: "grandkid" });
    expect(planPageListDrop(all[0]!, "tree", all)).toMatchObject({ kind: "page" });
  });
});
