/**
 * @file page-tree.ts
 * @description Pure tree helpers for the Pages panel's drag-to-nest interaction —
 * extracted from PagesPanel so they can be unit-tested and so the panel module keeps
 * Fast Refresh (a component module that also exports plain functions loses it).
 *
 * The panel stores page hierarchy as an adjacency list on `parent_section_id`
 * (no depth/path column). `orderTree` renders that into an indented, depth-carrying
 * list; `getProjection` converts a horizontal drag offset into a target depth +
 * parent, capped at MAX_DEPTH. INDENT_WIDTH MUST equal ObjectRow's INDENT_PX so the
 * drag lines up with the rendered indentation.
 */

import { arrayMove } from "@dnd-kit/sortable";
import type { Section } from "@/types";

/** Per-level indent (px). Keep equal to ObjectRow's INDENT_PX. */
export const INDENT_WIDTH = 14;

/** Deepest allowed nesting level (0-indexed): 0..4 → five levels total. */
export const MAX_DEPTH = 4;

export interface FlatItem {
  id: string;
  depth: number;
  parentId: string | null;
}

/**
 * Orders page nodes as a tree: each parent is immediately followed by its children
 * (nested under `parent_section_id`), carrying a depth for indentation. Unbounded
 * depth; cycle-safe (anything unreachable from a root is appended at depth 0).
 */
export function orderTree(nodes: Section[]): { node: Section; depth: number }[] {
  const idSet = new Set(nodes.map((n) => n.id));
  const childrenOf = new Map<string, Section[]>();
  const roots: Section[] = [];
  for (const n of nodes) {
    const pid = n.parent_section_id;
    if (pid && idSet.has(pid)) {
      const arr = childrenOf.get(pid) ?? [];
      arr.push(n);
      childrenOf.set(pid, arr);
    } else {
      roots.push(n);
    }
  }
  const byOrder = (a: Section, b: Section) => a.sort_order - b.sort_order;
  const out: { node: Section; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (n: Section, depth: number) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    out.push({ node: n, depth });
    for (const k of (childrenOf.get(n.id) ?? []).slice().sort(byOrder)) walk(k, depth + 1);
  };
  for (const r of roots.slice().sort(byOrder)) walk(r, 0);
  // Cycle safety: append anything not reached at the root level.
  for (const n of nodes) if (!seen.has(n.id)) out.push({ node: n, depth: 0 });
  return out;
}

function clampDepth(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Resolve a drag drop into the full new visible tree. Moves the dragged row (and its
 * whole subtree) to the drop slot at the projected depth, then RE-DERIVES every row's
 * parent from the resulting flat order + depths (`parent = nearest preceding row at
 * depth-1`). Re-derivation is what gives "adoption": dropping a row one level shallower
 * in the gap above a nested subtree makes that subtree nest under the dropped row.
 * Returns the new flat order (`{id, depth, parentId}` in render order), or null when the
 * drop is invalid (row not found, or dropped onto its own descendant).
 */
export function computeDropOrder(
  items: FlatItem[],
  activeId: string,
  overId: string,
  dragOffset: number,
  /** Ids of rows that can never be a parent (leaf nodes, e.g. external links). */
  leafIds?: ReadonlySet<string>,
): { id: string; depth: number; parentId: string | null }[] | null {
  const proj = getProjection(items, activeId, overId, dragOffset, leafIds);
  if (!proj) return null;

  const activeItem = items.find((i) => i.id === activeId);
  if (!activeItem) return null;

  // Collapse the dragged subtree to a single row for the move (same as getProjection),
  // then splice the descendants back in right after it, shifting their depth so the
  // subtree keeps its internal shape at the new location.
  const descendants = collectDescendants(items, activeId);
  const collapsed = items.filter((i) => i.id === activeId || !descendants.has(i.id));
  const descList = items.filter((i) => descendants.has(i.id)); // preserves render order
  const ai = collapsed.findIndex((i) => i.id === activeId);
  const oi = collapsed.findIndex((i) => i.id === overId);
  if (ai === -1 || oi === -1) return null;

  const moved = arrayMove(collapsed, ai, oi);
  const shift = proj.depth - activeItem.depth;

  const flat: { id: string; depth: number }[] = [];
  for (const it of moved) {
    if (it.id === activeId) {
      flat.push({ id: activeId, depth: proj.depth });
      for (const d of descList) flat.push({ id: d.id, depth: d.depth + shift });
    } else {
      flat.push({ id: it.id, depth: it.depth });
    }
  }

  // Re-derive each row's parent = nearest preceding row exactly one level shallower.
  return flat.map((it, idx) => {
    let parentId: string | null = null;
    if (it.depth > 0) {
      for (let j = idx - 1; j >= 0; j--) {
        const cand = flat[j];
        if (cand && cand.depth === it.depth - 1) {
          parentId = cand.id;
          break;
        }
        if (cand && cand.depth < it.depth - 1) break; // no valid parent in this branch
      }
    }
    return { id: it.id, depth: it.depth, parentId };
  });
}

/**
 * Target parent for INDENTING a row (the ← / → arrows, equivalent to dragging right):
 * a row nests under its nearest preceding sibling at the same depth. Returns that
 * sibling's id, or null when the row can't indent — it is the first child (nothing to
 * nest under) or already at MAX_DEPTH.
 */
export function getIndentTargetId(
  tree: { node: Section; depth: number }[],
  index: number,
  /** Ids of rows that can never be a parent (leaf nodes, e.g. external links). */
  leafIds?: ReadonlySet<string>,
): string | null {
  const cur = tree[index];
  if (!cur || cur.depth >= MAX_DEPTH) return null;
  for (let i = index - 1; i >= 0; i--) {
    const t = tree[i];
    if (!t) continue;
    if (t.depth === cur.depth) {
      // Indenting nests `cur` under this previous sibling — refuse when the sibling
      // is a leaf (external link) that can hold no children.
      return leafIds?.has(t.node.id) ? null : t.node.id;
    }
    if (t.depth < cur.depth) return null; // reached the parent → cur is the first child
  }
  return null;
}

/**
 * New parent for OUTDENTING a row (equivalent to dragging left): it moves up to sit
 * beside its current parent, i.e. re-parents to its grandparent. Returns
 * `{ parentId }` where `parentId` is the grandparent id (or null = top level), or null
 * when the row is already at the top level and can't outdent.
 */
export function getOutdentTarget(
  cur: Section,
  nodes: Section[],
): { parentId: string | null } | null {
  const parentId = cur.parent_section_id;
  if (!parentId) return null; // already top level
  const parent = nodes.find((s) => s.id === parentId);
  return { parentId: parent?.parent_section_id ?? null };
}

/** Ids of every descendant of `activeId` within the flat list (children, grand-
 *  children, …). Used to remove the dragged subtree from the projection so a node
 *  can never be dropped inside itself. */
function collectDescendants(items: FlatItem[], activeId: string): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const i of items) {
    if (!i.parentId) continue;
    const arr = childrenOf.get(i.parentId) ?? [];
    arr.push(i.id);
    childrenOf.set(i.parentId, arr);
  }
  const out = new Set<string>();
  const stack = [...(childrenOf.get(activeId) ?? [])];
  while (stack.length > 0) {
    const id = stack.pop();
    if (!id || out.has(id)) continue;
    out.add(id);
    for (const c of childrenOf.get(id) ?? []) stack.push(c);
  }
  return out;
}

/**
 * Horizontal-offset projection (dnd-kit "sortable tree" pattern): quantise the
 * pointer's horizontal travel into indentation steps to decide the dragged row's
 * projected depth + parent. Depth is capped at MAX_DEPTH (five levels). Returns null
 * when the drop is invalid (e.g. onto the row's own descendant → cycle).
 */
export function getProjection(
  items: FlatItem[],
  activeId: string,
  overId: string,
  dragOffset: number,
  /** Ids of rows that can never be a parent (leaf nodes, e.g. external links). A drop
   *  can sit beside such a row but never one level deeper (which would nest under it). */
  leafIds?: ReadonlySet<string>,
): { depth: number; parentId: string | null } | null {
  // Collapse the dragged item's own subtree out of the list first: its descendants
  // move with it and must not be candidate parents (that would create a cycle). If
  // `overId` is one of those descendants it drops out here → overIndex -1 → null.
  const descendants = collectDescendants(items, activeId);
  const items2 = items.filter((i) => i.id === activeId || !descendants.has(i.id));

  const overIndex = items2.findIndex((i) => i.id === overId);
  const activeIndex = items2.findIndex((i) => i.id === activeId);
  if (overIndex === -1 || activeIndex === -1) return null;
  const activeItem = items2[activeIndex];
  if (!activeItem) return null;

  const newItems = arrayMove(items2, activeIndex, overIndex);
  const previousItem = newItems[overIndex - 1];
  const nextItem = newItems[overIndex + 1];

  const dragDepth = Math.round(dragOffset / INDENT_WIDTH);
  const projectedDepth = activeItem.depth + dragDepth;
  // A leaf row (external link) can't accept children, so the dragged row may only
  // reach the leaf's OWN depth (a sibling beside it), never one level deeper.
  const prevIsLeaf = !!previousItem && (leafIds?.has(previousItem.id) ?? false);
  const maxDepth = previousItem
    ? Math.min(previousItem.depth + (prevIsLeaf ? 0 : 1), MAX_DEPTH)
    : 0;
  // Allow one level SHALLOWER than the row below (was `nextItem.depth`): dropping in
  // the gap above a nested subtree can land a level up, and that subtree then adopts
  // under the dropped row (see computeDropOrder). One shallower keeps the drop visually
  // adjacent — going further would jump the row out of the subtree entirely.
  const minDepth = nextItem ? Math.max(0, nextItem.depth - 1) : 0;
  const depth = clampDepth(projectedDepth, minDepth, maxDepth);

  const parentId = ((): string | null => {
    if (depth === 0 || !previousItem) return null;
    if (depth === previousItem.depth) return previousItem.parentId;
    if (depth > previousItem.depth) return previousItem.id;
    // depth < previousItem.depth: reuse the parent of the closest prior item at depth.
    return (
      newItems
        .slice(0, overIndex)
        .reverse()
        .find((i) => i.depth === depth)?.parentId ?? null
    );
  })();

  return { depth, parentId };
}
