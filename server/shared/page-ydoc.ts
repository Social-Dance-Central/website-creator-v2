/**
 * @file server/shared/page-ydoc.ts
 * @description SINGLE SOURCE OF TRUTH for the pure Page↔Y.Doc materialization
 *   (C1a). Shared by BOTH the editor (src, Vite build, via the typed re-export
 *   in `src/lib/editor/yjs/page-ydoc.ts`) and the server collab/persistence
 *   layer (server, tsc build). Keeping the transform here means there is exactly
 *   ONE implementation — no drift between client and server, so the C1a
 *   digest-parity invariant holds for both.
 *
 * Converts a `Page` to/from a `Y.Doc`. The doc is a plain in-memory CRDT
 * snapshot; this layer never encodes/decodes, subscribes, or wraps the doc in
 * immer. `yjs` is isomorphic, so this module runs unchanged in the browser and
 * in Node.
 *
 * NOTE: This module is intentionally loosely typed — it operates on
 * `Record<string, unknown>` rather than importing `Page`/`Section` from
 * `@/types`, so it stays usable from the server's `server/`-rooted tsc build
 * (which has no `@/` alias — the same reason page-adapter.ts is typeless). The
 * editor re-applies the typed `Page`/`Section` contract via thin wrappers in
 * `src/lib/editor/yjs/page-ydoc.ts`.
 *
 * ## Schema
 * - `doc.getMap('meta')` — every own Page field except `sections`.
 *   `translations` is recursively represented by nested Y.Maps so independent
 *   locale/section/field edits merge instead of replacing one opaque object.
 * - `doc.getArray('sections')` — one stable `Y.Map` per Section. `content` is a
 *   nested Y.Map; logical display order comes from each map's `sort_order`.
 *
 * ## Determinism (mirrors `appPageToDbWrites` in `src/lib/supabase/adapters.ts`,
 * whose output defines the server md5 no-op-guard identity):
 * 1. An `undefined`-valued key is NEVER set into any Y.Map — absent-in-doc ⇒
 *    absent-in-Page (mirrors the `val !== undefined` skips in adapters.ts).
 * 2. Section order is `sort_order`, with Y.Array position as a tie-breaker.
 * 3. Structured records are nested Y.Maps; arrays remain ordered JSON values.
 * 4. `null` is preserved (JSON null); only `undefined` is dropped.
 * 5. `yDocToPage` reconstructs the plain shape `setPage` receives — it is NOT
 *    re-validated through Zod.
 * 6. All writes happen in a single `doc.transact(...)`.
 *
 * Quarantined sections (`__quarantined` + `__rawSection`) are NOT special-cased:
 * iterating every own-enumerable key verbatim carries their extra keys through
 * losslessly.
 */
import * as Y from "yjs";
export { normalizePageForYDoc } from "./page-normalization.js";

/** A `Page`, loosely typed for the `server/`-rooted build (see file note). */
export type PageLike = Record<string, unknown>;
/** A `Section`, loosely typed for the `server/`-rooted build (see file note). */
export type SectionLike = Record<string, unknown>;

const META_KEY = "meta" as const;
const SECTIONS_KEY = "sections" as const;
const STRUCTURED_META_KEYS = new Set(["translations"]);
const STRUCTURED_SECTION_KEYS = new Set(["content"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function valuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

/** Convert nested Y values back to the plain JSON shape consumed by Page. */
export function yValueToJson(value: unknown): unknown {
  if (value instanceof Y.Map) {
    return Object.fromEntries([...value.entries()].map(([key, child]) => [key, yValueToJson(child)]));
  }
  if (value instanceof Y.Array) return value.toArray().map(yValueToJson);
  return value;
}

export function structuredRecordToYMap(value: Record<string, unknown>): Y.Map<unknown> {
  const map = new Y.Map<unknown>();
  // Detached Y types may be written but not read. Build them directly; the
  // reconcile helper below is reserved for already-integrated maps.
  for (const [key, child] of Object.entries(value)) {
    if (child === undefined) continue;
    map.set(key, isRecord(child) ? structuredRecordToYMap(child) : child);
  }
  return map;
}

/**
 * Reconcile a JSON record into a Y.Map without rewriting unchanged leaves.
 * Independent peers editing different translation/content fields therefore
 * produce independent CRDT operations instead of competing whole-object sets.
 */
export function syncStructuredMap(map: Y.Map<unknown>, value: Record<string, unknown>): void {
  for (const key of [...map.keys()]) {
    if (!(key in value) || value[key] === undefined) map.delete(key);
  }
  for (const [key, next] of Object.entries(value)) {
    if (next === undefined) continue;
    const current = map.get(key);
    if (isRecord(next)) {
      if (current instanceof Y.Map) syncStructuredMap(current, next);
      else map.set(key, structuredRecordToYMap(next));
      continue;
    }
    if (!valuesEqual(yValueToJson(current), next)) map.set(key, next);
  }
}

function setMapValue(
  map: Y.Map<unknown>,
  key: string,
  value: unknown,
  structuredKeys: Set<string>,
): void {
  if (value === undefined) {
    map.delete(key);
    return;
  }
  if (structuredKeys.has(key) && isRecord(value)) {
    const current = map.get(key);
    if (current instanceof Y.Map) syncStructuredMap(current, value);
    else map.set(key, structuredRecordToYMap(value));
    return;
  }
  if (!valuesEqual(yValueToJson(map.get(key)), value)) map.set(key, value);
}

/** Reconcile a section into its existing Y.Map, preserving its CRDT identity. */
export function syncSectionYMap(sy: Y.Map<unknown>, section: SectionLike): void {
  for (const key of [...sy.keys()]) {
    if (!(key in section) || section[key] === undefined) sy.delete(key);
  }
  for (const [key, value] of Object.entries(section)) {
    setMapValue(sy, key, value, STRUCTURED_SECTION_KEYS);
  }
}

/** Build a fresh `Y.Doc` from a `Page`. */
export function pageToYDoc(page: PageLike): Y.Doc {
  const doc = new Y.Doc();
  applyPageToYDoc(doc, page);
  return doc;
}

/**
 * Apply a `Page` INTO an existing doc: clear the `meta` map + `sections` array and
 * repopulate them from `page`, all in a single transaction. Used later for
 * hydration / `replacePage`.
 */
export function applyPageToYDoc(doc: Y.Doc, page: PageLike): void {
  const meta = doc.getMap(META_KEY);
  const sections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);

  doc.transact(() => {
    meta.clear();
    if (sections.length > 0) {
      sections.delete(0, sections.length);
    }

    for (const [key, value] of Object.entries(page)) {
      // `sections` lives in the Y.Array, not the meta map (granularity line).
      if (key === SECTIONS_KEY) continue;
      // Rule 1: never materialize an undefined-valued key.
      if (value === undefined) continue;
      setMapValue(meta, key, value, STRUCTURED_META_KEYS);
    }

    const pageSections = page[SECTIONS_KEY];
    if (Array.isArray(pageSections)) {
      for (const section of pageSections) {
        sections.push([sectionToYMap(section as SectionLike)]);
      }
    }
  });
}

/** Build one detached `Y.Map` from a `Section` (own keys, undefined skipped). */
export function sectionToYMap(section: SectionLike): Y.Map<unknown> {
  const sy = new Y.Map<unknown>();
  for (const [key, value] of Object.entries(section)) {
    if (value === undefined) continue;
    sy.set(
      key,
      STRUCTURED_SECTION_KEYS.has(key) && isRecord(value) ? structuredRecordToYMap(value) : value,
    );
  }
  return sy;
}

/** Read one section `Y.Map` back to a `Section`. */
export function yMapToSection(sy: Y.Map<unknown>): SectionLike {
  const section: Record<string, unknown> = {};
  for (const [key, value] of sy.entries()) {
    section[key] = yValueToJson(value);
  }
  // Rule 5: reconstruct the plain shape setPage receives; not re-validated.
  return section;
}

/** Read the whole `Page` back out of a doc. */
export function yDocToPage(doc: Y.Doc): PageLike {
  const meta = doc.getMap(META_KEY);
  const sections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);

  const page: Record<string, unknown> = {};
  for (const [key, value] of meta.entries()) {
    page[key] = yValueToJson(value);
  }
  // `sections` is always emitted as an array: the store's setPage always receives
  // one (rpcResponseToAppPage never omits it), and an absent-vs-empty sections
  // list is digest-identical under appPageToDbWrites (`appPage.sections ?? []`).
  page[SECTIONS_KEY] = sections
    .map((sy, index) => ({ section: yMapToSection(sy), index }))
    .sort((a, b) => {
      const aOrder = typeof a.section.sort_order === "number" ? a.section.sort_order : a.index;
      const bOrder = typeof b.section.sort_order === "number" ? b.section.sort_order : b.index;
      return aOrder - bOrder || a.index - b.index;
    })
    .map(({ section }) => section);

  // Rule 5: reconstruct the plain shape setPage receives; not re-validated.
  return page;
}
