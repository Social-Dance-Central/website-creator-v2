import * as Y from "yjs";

import type { Page, Section } from "@/types";

/**
 * Pure Yjs materialization layer for a {@link Page} (C1a).
 *
 * Converts a `Page` to/from a `Y.Doc` with ZERO wiring into any runtime path —
 * nothing in the app imports this module yet (only its tests). The doc is a plain
 * in-memory CRDT snapshot; this layer never encodes/decodes, subscribes, or wraps
 * the doc in immer.
 *
 * ## Schema (granularity line at the SECTION boundary)
 * - `doc.getMap('meta')` — every own Page field EXCEPT `sections`. Scalars stored
 *   as-is; array/record fields (`social_links`, `translations`, …) stored as ONE
 *   OPAQUE plain-JSON value each (NOT nested Y types in C1).
 * - `doc.getArray('sections')` — one `Y.Map` per {@link Section}, in order. Each own
 *   key whose value `!== undefined` is set verbatim; `content` is stored as ONE
 *   OPAQUE plain-JSON value (the whole jsonb blob, by reference).
 *
 * ## Determinism (mirrors `appPageToDbWrites` in `src/lib/supabase/adapters.ts`,
 * whose output defines the server md5 no-op-guard identity):
 * 1. An `undefined`-valued key is NEVER set into any Y.Map — absent-in-doc ⇒
 *    absent-in-Page (mirrors the `val !== undefined` skips in adapters.ts).
 * 2. `sections` order = `Y.Array` order.
 * 3. Opaque values are stored/read BY REFERENCE, so element order and nested key
 *    order are preserved exactly (jsonb byte-identity).
 * 4. `null` is preserved (JSON null); only `undefined` is dropped.
 * 5. `yDocToPage` reconstructs the plain shape `setPage` receives — it is NOT
 *    re-validated through Zod.
 * 6. All writes happen in a single `doc.transact(...)`.
 *
 * Quarantined sections (`__quarantined` + `__rawSection`) are NOT special-cased:
 * iterating every own-enumerable key verbatim carries their extra keys through
 * losslessly.
 */

const META_KEY = "meta" as const;
const SECTIONS_KEY = "sections" as const;

/** Build a fresh `Y.Doc` from a `Page`. */
export function pageToYDoc(page: Page): Y.Doc {
  const doc = new Y.Doc();
  applyPageToYDoc(doc, page);
  return doc;
}

/**
 * Apply a `Page` INTO an existing doc: clear the `meta` map + `sections` array and
 * repopulate them from `page`, all in a single transaction. Used later for
 * hydration / `replacePage`.
 */
export function applyPageToYDoc(doc: Y.Doc, page: Page): void {
  const meta = doc.getMap(META_KEY);
  const sections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);

  doc.transact(() => {
    meta.clear();
    if (sections.length > 0) {
      sections.delete(0, sections.length);
    }

    // Cast to a plain record (as adapters.ts does) so the `!== undefined` guard is
    // a real runtime check — under exactOptionalPropertyTypes the typed value would
    // otherwise be narrowed to exclude undefined.
    for (const [key, value] of Object.entries(page as Record<string, unknown>)) {
      // `sections` lives in the Y.Array, not the meta map (granularity line).
      if (key === SECTIONS_KEY) continue;
      // Rule 1: never materialize an undefined-valued key.
      if (value === undefined) continue;
      meta.set(key, value);
    }

    const pageSections = page.sections;
    if (pageSections) {
      for (const section of pageSections) {
        sections.push([sectionToYMap(section)]);
      }
    }
  });
}

/** Build one detached `Y.Map` from a `Section` (own keys, undefined skipped). */
function sectionToYMap(section: Section): Y.Map<unknown> {
  const sy = new Y.Map<unknown>();
  // Cast to a plain record (as adapters.ts does) so the `!== undefined` guard is a
  // real runtime check under exactOptionalPropertyTypes.
  for (const [key, value] of Object.entries(section as Record<string, unknown>)) {
    // Rule 1: never materialize an undefined-valued key. `content` and any
    // array/record field flow through here verbatim as one opaque value.
    if (value === undefined) continue;
    sy.set(key, value);
  }
  return sy;
}

/** Read one section `Y.Map` back to a `Section`. */
export function yMapToSection(sy: Y.Map<unknown>): Section {
  const section: Record<string, unknown> = {};
  for (const [key, value] of sy.entries()) {
    section[key] = value;
  }
  // Rule 5: reconstruct the plain shape setPage receives; not re-validated.
  return section as unknown as Section;
}

/** Read the whole `Page` back out of a doc. */
export function yDocToPage(doc: Y.Doc): Page {
  const meta = doc.getMap(META_KEY);
  const sections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);

  const page: Record<string, unknown> = {};
  for (const [key, value] of meta.entries()) {
    page[key] = value;
  }
  // `sections` is always emitted as an array: the store's setPage always receives
  // one (rpcResponseToAppPage never omits it), and an absent-vs-empty sections
  // list is digest-identical under appPageToDbWrites (`appPage.sections ?? []`).
  page[SECTIONS_KEY] = sections.map((sy) => yMapToSection(sy));

  // Rule 5: reconstruct the plain shape setPage receives; not re-validated.
  return page as unknown as Page;
}
