import { describe, it, expect } from "vitest";
import type { Section } from "@/types";
import {
  getProjection,
  computeDropOrder,
  orderTree,
  getIndentTargetId,
  getOutdentTarget,
  MAX_DEPTH,
  type FlatItem,
} from "@/lib/editor/page-tree";

// A flattened 5-deep chain a>b>c>d>e plus a loose top-level row `x` to drag.
const chain: FlatItem[] = [
  { id: "a", depth: 0, parentId: null },
  { id: "b", depth: 1, parentId: "a" },
  { id: "c", depth: 2, parentId: "b" },
  { id: "d", depth: 3, parentId: "c" },
  { id: "e", depth: 4, parentId: "d" },
  { id: "x", depth: 0, parentId: null },
];

describe("getProjection", () => {
  it("caps nesting at MAX_DEPTH (5 levels: depth 0..4)", () => {
    // Drag `x` onto the deepest row with a large rightward offset.
    const proj = getProjection(chain, "x", "e", 1000);
    expect(proj).not.toBeNull();
    expect(proj!.depth).toBe(MAX_DEPTH);
    expect(MAX_DEPTH).toBe(4); // guards the "5 levels" contract
  });

  it("allows nesting one level deeper than the row above", () => {
    // `x` dropped at `b`'s slot lands directly beneath `a` → depth 1, parent `a`.
    const proj = getProjection(chain, "x", "b", 100);
    expect(proj).toEqual({ depth: 1, parentId: "a" });
  });

  it("returns null when dropping a node inside its own subtree (no cycle)", () => {
    // Dragging `a` onto its descendant `c` must be rejected.
    expect(getProjection(chain, "a", "c", 500)).toBeNull();
  });

  it("un-nests to top level with a large leftward offset", () => {
    const proj = getProjection(chain, "x", "a", -1000);
    expect(proj).toEqual({ depth: 0, parentId: null });
  });

  it("never nests under a leaf row (external link) even with a large rightward offset", () => {
    // Two top-level rows: `ext` is a leaf (external link), `x` is dropped after it.
    const flat: FlatItem[] = [
      { id: "ext", depth: 0, parentId: null },
      { id: "x", depth: 0, parentId: null },
    ];
    const leafIds = new Set(["ext"]);
    const proj = getProjection(flat, "x", "ext", 1000, leafIds);
    // Without the guard this would be { depth: 1, parentId: "ext" }.
    expect(proj).toEqual({ depth: 0, parentId: null });
  });
});

describe("orderTree", () => {
  const mk = (id: string, parent?: string, order = 0): Section =>
    ({
      id,
      type: "metadata",
      label: id,
      show: true,
      sort_order: order,
      layout: "card",
      content: {},
      navigation_mode: parent ? "submenu" : "page",
      parent_section_id: parent,
    }) as Section;

  it("assigns increasing depth down a nesting chain (unbounded)", () => {
    const nodes = [mk("a"), mk("b", "a"), mk("c", "b"), mk("d", "c"), mk("e", "d")];
    const tree = orderTree(nodes);
    expect(tree.map((t) => [t.node.id, t.depth])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
      ["d", 3],
      ["e", 4],
    ]);
  });

  it("keeps cycle-orphaned nodes at the root without infinite looping", () => {
    // a and b point at each other — neither is a real root.
    const a = mk("a", "b");
    const b = mk("b", "a");
    const tree = orderTree([a, b]);
    expect(tree).toHaveLength(2);
  });
});

describe("computeDropOrder (drop resolution + adoption)", () => {
  // Visible tree: R(0) › A(1) › B(2) › C(3), plus a spare top-level row N to drop.
  const base: FlatItem[] = [
    { id: "R", depth: 0, parentId: null },
    { id: "A", depth: 1, parentId: "R" },
    { id: "B", depth: 2, parentId: "A" },
    { id: "C", depth: 3, parentId: "B" },
    { id: "N", depth: 0, parentId: null },
  ];
  const parentOf = (flat: { id: string; parentId: string | null }[] | null, id: string) =>
    flat?.find((f) => f.id === id)?.parentId;

  it("adopts the following subtree when dropped one level shallower (L2)", () => {
    // Drop N into the gap above B at depth 1 (a sibling of A) → B (and C) nest under N.
    const flat = computeDropOrder(base, "N", "B", 14); // +1 indent step → depth 1
    expect(parentOf(flat, "N")).toBe("R"); // sibling of A
    expect(parentOf(flat, "B")).toBe("N"); // adopted
    expect(parentOf(flat, "C")).toBe("B"); // subtree stays intact
  });

  it("nests under the parent (no adoption) when dropped at the child's depth (L3)", () => {
    // Same gap, but pushed one more step right → depth 2, a sibling of B under A.
    const flat = computeDropOrder(base, "N", "B", 28); // +2 indent steps → depth 2
    expect(parentOf(flat, "N")).toBe("A");
    expect(parentOf(flat, "B")).toBe("A"); // unchanged
  });

  it("moves a whole subtree and keeps it intact", () => {
    // Drag A (carrying B, C) far left onto N → A becomes top-level, subtree follows.
    const flat = computeDropOrder(base, "A", "N", -100);
    expect(parentOf(flat, "A")).toBeNull(); // promoted to root
    expect(parentOf(flat, "B")).toBe("A"); // still under A
    expect(parentOf(flat, "C")).toBe("B"); // still under B
  });

  it("rejects dropping a row onto its own descendant", () => {
    expect(computeDropOrder(base, "A", "C", 0)).toBeNull();
  });

  it("does not reparent a dropped row under a leaf (external link)", () => {
    // ext(0) is a leaf; drop N after it with a rightward offset that would otherwise
    // nest N under ext.
    const flat: FlatItem[] = [
      { id: "ext", depth: 0, parentId: null },
      { id: "N", depth: 0, parentId: null },
    ];
    const out = computeDropOrder(flat, "N", "ext", 100, new Set(["ext"]));
    expect(out?.find((f) => f.id === "N")?.parentId).toBeNull();
  });
});

describe("indent / outdent targets (arrow controls)", () => {
  const mk = (id: string, parent?: string): Section =>
    ({
      id, type: "metadata", label: id, show: true, sort_order: 0, layout: "card",
      content: {}, navigation_mode: parent ? "submenu" : "page",
      parent_section_id: parent,
    }) as Section;

  it("indents a row under its previous sibling", () => {
    // a(0), b(0), c(0) all top-level. b can indent under a; a (first) cannot.
    const nodes = [mk("a"), mk("b"), mk("c")];
    const tree = orderTree(nodes);
    expect(getIndentTargetId(tree, 0)).toBeNull(); // first row → no sibling above
    expect(getIndentTargetId(tree, 1)).toBe("a"); // b nests under a
    expect(getIndentTargetId(tree, 2)).toBe("b"); // c nests under b
  });

  it("does not indent a first child (no same-depth sibling above)", () => {
    // a(0) › b(1): b is a's only child, so it has no sibling to nest under.
    const nodes = [mk("a"), mk("b", "a")];
    const tree = orderTree(nodes); // [a@0, b@1]
    expect(getIndentTargetId(tree, 1)).toBeNull();
  });

  it("does not indent past MAX_DEPTH", () => {
    // Build a max-depth chain a>b>c>d>e (depths 0..4) plus a sibling of e at depth 4.
    const nodes = [
      mk("a"), mk("b", "a"), mk("c", "b"), mk("d", "c"), mk("e", "d"), mk("e2", "d"),
    ];
    const tree = orderTree(nodes); // e and e2 are both depth-4 children of d
    const e2Index = tree.findIndex((t) => t.node.id === "e2");
    expect(getIndentTargetId(tree, e2Index)).toBeNull(); // already at MAX_DEPTH
  });

  it("refuses to indent under a leaf previous sibling (external link)", () => {
    // ext(0), p(0): p's previous sibling `ext` is a leaf → p cannot indent under it.
    const nodes = [mk("ext"), mk("p")];
    const tree = orderTree(nodes);
    const leafIds = new Set(["ext"]);
    const pIndex = tree.findIndex((t) => t.node.id === "p");
    expect(getIndentTargetId(tree, pIndex)).toBe("ext"); // without the guard
    expect(getIndentTargetId(tree, pIndex, leafIds)).toBeNull(); // with the guard
  });

  it("outdents to the grandparent, or top level, and refuses at depth 0", () => {
    const a = mk("a");
    const b = mk("b", "a");
    const c = mk("c", "b");
    const nodes = [a, b, c];
    expect(getOutdentTarget(a, nodes)).toBeNull(); // already top level
    expect(getOutdentTarget(b, nodes)).toEqual({ parentId: null }); // parent a is root → top level
    expect(getOutdentTarget(c, nodes)).toEqual({ parentId: "a" }); // grandparent a
  });
});
