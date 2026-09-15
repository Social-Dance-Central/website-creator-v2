/**
 * @file richtext-fragment.ts
 * @description Pure HTML ↔ `Y.XmlFragment` bridge for rich-text-at-rest (C2 slice 1).
 *
 * Rich text is stored as opaque HTML strings today. Moving it to a Yjs
 * `Y.XmlFragment` (for character-level co-editing) requires that existing stored
 * HTML survives an `HTML → Y.XmlFragment → HTML` round-trip through the editor's
 * EXACT ProseMirror schema *stably* — otherwise C1a's digest-parity contract
 * (`appPageToDbWrites(yDocToPage(pageToYDoc(p)))` deep-equals `appPageToDbWrites(p)`)
 * breaks and published output could change.
 *
 * This module is PURE and NOT wired into the live editor. It exists to power the
 * fidelity harness in `__tests__/richtext-fragment.test.ts`.
 *
 * ## Schema source of truth
 * The schema is built from {@link createRichTextExtensions} — the same factory the
 * live `RichTextEditor` feeds to `useEditor` — so the harness and the editor can
 * never diverge.
 *
 * ## Whitespace caveat
 * `generateJSON` parses with ProseMirror's DEFAULT whitespace handling, whereas the
 * live editor mounts with `parseOptions: { preserveWhitespace: "full" }`. The two
 * agree for all structural markup (tags, attrs, marks); they can differ only for
 * runs of collapsible whitespace (multiple spaces / literal newlines) in text. Do
 * not treat this bridge as whitespace-authoritative for such content.
 */
import { generateHTML, generateJSON, getSchema } from "@tiptap/core";
import {
  prosemirrorJSONToYXmlFragment,
  yXmlFragmentToProseMirrorRootNode,
} from "y-prosemirror";
import type * as Y from "yjs";

import { createRichTextExtensions } from "@/components/editor/shared/richtext-extensions";

// One extension set / schema instance for the whole module. `getSchema` derives a
// ProseMirror `Schema` from the extensions; both halves of the round-trip use it so
// node/mark parsing and serialization stay symmetric.
const extensions = createRichTextExtensions();
const schema = getSchema(extensions);

/**
 * Parse stored rich-text `html` into a `Y.XmlFragment` under `doc`'s `key`, going
 * HTML → ProseMirror-JSON (TipTap `generateJSON`) → Y.XmlFragment (y-prosemirror).
 *
 * The fragment is created via `doc.getXmlFragment(key)` so it is attached to the
 * doc (required for the Yjs write transaction and for a later read-back).
 */
export function htmlToYXmlFragment(html: string, doc: Y.Doc, key: string): Y.XmlFragment {
  const pmJSON = generateJSON(html, extensions);
  const fragment = doc.getXmlFragment(key);
  // Populates `fragment` in place from the ProseMirror doc JSON.
  prosemirrorJSONToYXmlFragment(schema, pmJSON, fragment);
  return fragment;
}

/**
 * Serialize a `Y.XmlFragment` back to HTML, going Y.XmlFragment → ProseMirror root
 * node (y-prosemirror) → ProseMirror-JSON → HTML (TipTap `generateHTML`), through
 * the same schema. `generateHTML` uses the exact serializer `editor.getHTML()` does.
 */
export function yXmlFragmentToHtml(fragment: Y.XmlFragment): string {
  const rootNode = yXmlFragmentToProseMirrorRootNode(fragment, schema);
  return generateHTML(rootNode.toJSON() as Record<string, unknown>, extensions);
}
