import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";

/**
 * Rewrite stored rich-text HTML so that hard breaks (`<br>`) inside a list item
 * become separate list items — one bullet per line. Runs on the raw string
 * BEFORE it enters the editor, so existing/legacy content shows correct bullets
 * immediately on load (no flash, no spurious "unsaved changes"). No-ops when
 * there is nothing to split, and is skipped where there is no DOM (e.g. the
 * static-export path), where the content is re-normalized on next edit anyway.
 */
export function splitListItemHardBreaksHtml(html: string): string {
  if (!html || !html.includes("<li") || !html.includes("<br")) return html;
  if (typeof DOMParser === "undefined") return html;

  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  let changed = false;

  for (const li of Array.from(doc.querySelectorAll("li"))) {
    // The item's own line is its first block child (Tiptap emits <li><p>…</p>);
    // fall back to the <li> itself for import-style <li>text</li>.
    const firstP = Array.from(li.children).find((c) => c.tagName === "P");
    const host = firstP ?? li;

    const hasTopLevelBr = Array.from(host.childNodes).some(
      (n) => n.nodeType === 1 && (n as Element).tagName === "BR",
    );
    if (!hasTopLevelBr) continue;

    // Split the host's children into per-line groups on each top-level <br>.
    let current: Node[] = [];
    const groups: Node[][] = [current];
    for (const child of Array.from(host.childNodes)) {
      if (child.nodeType === 1 && (child as Element).tagName === "BR") {
        current = [];
        groups.push(current);
      } else {
        current.push(child);
      }
    }

    // First group stays in the original item; later groups become new bullets
    // inserted right after it, preserving order.
    const [first = [], ...rest] = groups;
    host.replaceChildren(...first);
    let anchor: Element = li;
    for (const group of rest) {
      const newLi = doc.createElement("li");
      if (firstP) {
        const p = doc.createElement("p");
        p.replaceChildren(...group);
        newLi.appendChild(p);
      } else {
        newLi.replaceChildren(...group);
      }
      anchor.after(newLi);
      anchor = newLi;
    }
    changed = true;
  }

  return changed ? doc.body.innerHTML : html;
}

/**
 * Build a transaction that removes the FIRST hardBreak found inside a list item
 * and splits the item there, so the text after the break becomes its own bullet.
 * Returns null when there is no such hardBreak. Splitting one break per call
 * keeps the position math simple; callers re-run until it returns null.
 */
function splitFirstListHardBreak(state: EditorState): Transaction | null {
  const listItem = state.schema.nodes.listItem;
  const hardBreak = state.schema.nodes.hardBreak;
  if (!listItem || !hardBreak) return null;

  let target = -1;
  state.doc.descendants((node, pos) => {
    if (target !== -1) return false;
    if (node.type !== hardBreak) return undefined;
    const $pos = state.doc.resolve(pos);
    for (let depth = $pos.depth; depth > 0; depth -= 1) {
      if ($pos.node(depth).type === listItem) {
        target = pos;
        return false;
      }
    }
    return undefined;
  });

  if (target === -1) return null;

  // Drop the <br>, then split the paragraph + list item at that spot (depth 2 ==
  // paragraph boundary + listItem boundary; existing node types are reused).
  const tr = state.tr.delete(target, target + 1);
  if (tr.doc.resolve(target).depth < 2) return null;
  tr.split(target, 2);
  return tr.docChanged ? tr : null;
}

/**
 * Keeps hard breaks from piling multiple lines under one bullet. Plain Enter
 * already splits list items into new bullets; this makes the toolbar line-break
 * button, Shift+Enter, and pasted multi-line text behave the same inside a list,
 * by converting any hardBreak that lands in a list item into a new list item.
 * Non-list paragraphs are untouched, so the line-break button still inserts a
 * soft break in ordinary rich text. Pair with {@link splitListItemHardBreaksHtml}
 * for content that is already stored with in-bullet breaks.
 */
export const SplitListItemOnHardBreak = Extension.create({
  name: "splitListItemOnHardBreak",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((t) => t.docChanged)) return null;
          return splitFirstListHardBreak(newState);
        },
      }),
    ];
  },
});
