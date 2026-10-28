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
 * 3. Structured records are nested Y.Maps and arrays are nested Y.Arrays.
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
/** Wire/storage schema shared by the browser and collaboration service. */
export const COLLAB_YDOC_SCHEMA_VERSION = 6;

/** The Y.Map holding every own Page field except `sections`. */
export const META_KEY = "meta" as const;
const SECTIONS_KEY = "sections" as const;
const STRUCTURED_META_KEYS = new Set(["translations"]);
const STRUCTURED_SECTION_KEYS = new Set(["content"]);
const ARRAY_ORDER_KEY = "__collab_order";
const ARRAY_PRIMITIVE_ID_KEY = "__collab_primitive_id";
const ARRAY_PRIMITIVE_VALUE_KEY = "__collab_primitive_value";
// Kept as a global symbol so the dependency-free editor helper can preserve
// wrapper identities without importing this Yjs module into the flag-off
// bundle. Symbol properties are deliberately non-enumerable/JSON-invisible.
const PRIMITIVE_ARRAY_IDENTITIES = Symbol.for("website-creator.collab-primitive-identities");
const PROTECTED_PAGE_FIELDS = new Set(["github_repo_name"]);

type PrimitiveArrayWithIdentities = unknown[] & {
  [PRIMITIVE_ARRAY_IDENTITIES]?: readonly (string | undefined)[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function valuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if ((left === null || typeof left !== "object")
    && (right === null || typeof right !== "object")) return false;
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

/** Recognize the internal identity-bearing representation of one scalar list item. */
function isPrimitiveWrapper(value: unknown): boolean {
  return value instanceof Y.Map
    && typeof value.get(ARRAY_PRIMITIVE_ID_KEY) === "string"
    && value.has(ARRAY_PRIMITIVE_VALUE_KEY);
}

/** Wrap one scalar list item with a stable CRDT identity and logical order. */
function primitiveToYMap(value: unknown, order: number): Y.Map<unknown> {
  const map = new Y.Map<unknown>();
  map.set(ARRAY_PRIMITIVE_ID_KEY, crypto.randomUUID());
  map.set(ARRAY_PRIMITIVE_VALUE_KEY, value);
  map.set(ARRAY_ORDER_KEY, order);
  return map;
}

/** Return a record list only when every item carries a unique stable string ID. */
function normalizeRecordArray(value: unknown[]): Record<string, unknown>[] | null {
  if (!value.every(isRecord)) return null;
  const usedIds = new Set<string>();
  for (const child of value) {
    const id = typeof child.id === "string" && child.id.trim() && !usedIds.has(child.id)
      ? child.id
      : null;
    if (!id) return null;
    usedIds.add(id);
  }
  return value;
}

/** Convert nested Y values back to the plain JSON shape consumed by Page. */
export function yValueToJson(value: unknown): unknown {
  if (value instanceof Y.Map) {
    if (isPrimitiveWrapper(value)) {
      return yValueToJson(value.get(ARRAY_PRIMITIVE_VALUE_KEY));
    }
    return Object.fromEntries(
      [...value.entries()]
        .filter(([key]) => key !== ARRAY_ORDER_KEY
          && key !== ARRAY_PRIMITIVE_ID_KEY
          && key !== ARRAY_PRIMITIVE_VALUE_KEY)
        .map(([key, child]) => [key, yValueToJson(child)]),
    );
  }
  if (value instanceof Y.Array) {
    const ordered = (value.toArray() as unknown[])
      .map((child, index) => {
        const storedOrder = child instanceof Y.Map
          ? child.get(ARRAY_ORDER_KEY) as unknown
          : undefined;
        return {
          child,
          index,
          order: typeof storedOrder === "number" ? storedOrder : index,
        };
      })
      .sort((left, right) => left.order - right.order || left.index - right.index);
    const materialized = ordered.map(({ child }) => yValueToJson(child));
    if (ordered.every(({ child }) => isPrimitiveWrapper(child))) {
      Object.defineProperty(materialized, PRIMITIVE_ARRAY_IDENTITIES, {
        configurable: false,
        enumerable: false,
        writable: false,
        value: ordered.map(({ child }) => (child as Y.Map<unknown>)
          .get(ARRAY_PRIMITIVE_ID_KEY) as string),
      });
    }
    return materialized;
  }
  return value;
}

function jsonValueToYValue(value: unknown): unknown {
  if (isRecord(value)) return structuredRecordToYMap(value);
  if (Array.isArray(value)) return structuredArrayToYArray(value);
  return value;
}

/** Convert a JSON array into a detached nested Y.Array. */
export function structuredArrayToYArray(value: unknown[]): Y.Array<unknown> {
  const array = new Y.Array<unknown>();
  const records = normalizeRecordArray(value);
  const normalized = records ?? value;
  array.push(normalized.map((child, index) => {
    if (!records && !isRecord(child) && !Array.isArray(child)) {
      return primitiveToYMap(child, index);
    }
    const converted = jsonValueToYValue(child);
    if (converted instanceof Y.Map) converted.set(ARRAY_ORDER_KEY, index);
    return converted;
  }));
  return array;
}

export function structuredRecordToYMap(value: Record<string, unknown>): Y.Map<unknown> {
  const map = new Y.Map<unknown>();
  // Detached Y types may be written but not read. Build them directly; the
  // reconcile helper below is reserved for already-integrated maps.
  for (const [key, child] of Object.entries(value)) {
    if (child === undefined) continue;
    map.set(key, jsonValueToYValue(child));
  }
  return map;
}

function syncStructuredArray(array: Y.Array<unknown>, value: unknown[]): void {
  const records = normalizeRecordArray(value);
  if (records) {
    const desiredIds = new Set(records.map((child) => String(child.id)));
    for (let index = array.length - 1; index >= 0; index -= 1) {
      const current = array.get(index);
      const id = current instanceof Y.Map ? current.get("id") as unknown : undefined;
      if (typeof id !== "string" || !desiredIds.has(id)) array.delete(index, 1);
    }
    const existing = new Map<string, Y.Map<unknown>>();
    for (const child of array.toArray()) {
      const childId = child instanceof Y.Map ? child.get("id") as unknown : undefined;
      if (child instanceof Y.Map && typeof childId === "string") {
        existing.set(childId, child);
      }
    }
    records.forEach((record, index) => {
      const current = existing.get(String(record.id));
      if (current) {
        syncStructuredMap(current, record);
        if (current.get(ARRAY_ORDER_KEY) !== index) current.set(ARRAY_ORDER_KEY, index);
      } else {
        const inserted = structuredRecordToYMap(record);
        inserted.set(ARRAY_ORDER_KEY, index);
        array.push([inserted]);
      }
    });
    return;
  }

  const primitives = value.every((child) => !isRecord(child) && !Array.isArray(child));
  if (primitives) {
    // Schema-v5+ documents store primitive list entries in identity-bearing maps.
    // Upgrade any legacy raw values in-place before reconciling this edit.
    for (let index = array.length - 1; index >= 0; index -= 1) {
      const current = array.get(index);
      if (!isPrimitiveWrapper(current)) {
        const materialized = yValueToJson(current);
        array.delete(index, 1);
        array.insert(index, [primitiveToYMap(materialized, index)]);
      }
    }

    const existing = array.toArray()
      .map((child, physicalIndex) => ({
        map: child as Y.Map<unknown>,
        physicalIndex,
        value: yValueToJson(child),
        order: typeof (child as Y.Map<unknown>).get(ARRAY_ORDER_KEY) === "number"
          ? (child as Y.Map<unknown>).get(ARRAY_ORDER_KEY) as number
          : physicalIndex,
      }))
      .sort((left, right) => left.order - right.order || left.physicalIndex - right.physicalIndex);
    const unused = new Set(existing.map((_, index) => index));
    const assignments = new Map<number, number>();
    const desiredIdentities = (value as PrimitiveArrayWithIdentities)[PRIMITIVE_ARRAY_IDENTITIES];

    // Editor list operations carry the exact surviving wrapper IDs on a hidden
    // sidecar. Apply those first: this disambiguates deleting/editing one of two
    // equal scalar values, which plain string[] values cannot express.
    if (desiredIdentities?.length === value.length) {
      const existingById = new Map(existing.map(({ map }, index) => [
        map.get(ARRAY_PRIMITIVE_ID_KEY) as string,
        index,
      ]));
      desiredIdentities.forEach((identity, desiredIndex) => {
        if (!identity) return;
        const existingIndex = existingById.get(identity);
        if (existingIndex === undefined || !unused.has(existingIndex)) return;
        assignments.set(desiredIndex, existingIndex);
        unused.delete(existingIndex);
      });
    }

    // Match values that are unique on BOTH sides first. This recognizes true
    // reorders without letting an equal duplicate steal another duplicate's
    // identity. Duplicate values are then anchored to the same logical slot,
    // which is the only observable identity available to the plain Page model.
    // Remaining pairs represent edits at those slots.
    const existingCount = (candidate: unknown): number => existing
      .filter(({ value: current }) => valuesEqual(current, candidate)).length;
    const desiredCount = (candidate: unknown): number => value
      .filter((current) => valuesEqual(current, candidate)).length;
    value.forEach((next, desiredIndex) => {
      if (assignments.has(desiredIndex)) return;
      if (existingCount(next) !== 1 || desiredCount(next) !== 1) return;
      const match = [...unused].find((index) => valuesEqual(existing[index]?.value, next));
      if (match !== undefined) {
        assignments.set(desiredIndex, match);
        unused.delete(match);
      }
    });
    value.forEach((next, desiredIndex) => {
      if (assignments.has(desiredIndex) || !unused.has(desiredIndex)) return;
      if (valuesEqual(existing[desiredIndex]?.value, next)) {
        assignments.set(desiredIndex, desiredIndex);
        unused.delete(desiredIndex);
      }
    });
    const unmatchedDesired = value.map((_, index) => index)
      .filter((index) => !assignments.has(index));
    const unmatchedExisting = [...unused];
    const pairedCount = Math.min(unmatchedDesired.length, unmatchedExisting.length);
    for (let index = 0; index < pairedCount; index += 1) {
      const desiredIndex = unmatchedDesired[index];
      const existingIndex = unmatchedExisting[index];
      if (desiredIndex === undefined || existingIndex === undefined) continue;
      assignments.set(desiredIndex, existingIndex);
      unused.delete(existingIndex);
    }

    const deletedPhysicalIndexes = [...unused]
      .flatMap((index) => existing[index]?.physicalIndex ?? [])
      .sort((left, right) => right - left);
    for (const index of deletedPhysicalIndexes) array.delete(index, 1);

    value.forEach((next, desiredIndex) => {
      const existingIndex = assignments.get(desiredIndex);
      if (existingIndex === undefined) {
        array.push([primitiveToYMap(next, desiredIndex)]);
        return;
      }
      const current = existing[existingIndex]?.map;
      if (!current) return;
      if (!valuesEqual(yValueToJson(current), next)) {
        current.set(ARRAY_PRIMITIVE_VALUE_KEY, next);
      }
      if (current.get(ARRAY_ORDER_KEY) !== desiredIndex) {
        current.set(ARRAY_ORDER_KEY, desiredIndex);
      }
    });
    return;
  }

  const sharedLength = Math.min(array.length, value.length);
  for (let index = 0; index < sharedLength; index += 1) {
    const current = array.get(index);
    const next = value[index];
    if (current instanceof Y.Map && isRecord(next)) {
      syncStructuredMap(current, next);
      if (current.get(ARRAY_ORDER_KEY) !== index) current.set(ARRAY_ORDER_KEY, index);
    } else if (current instanceof Y.Array && Array.isArray(next)) {
      syncStructuredArray(current, next);
    } else if (!valuesEqual(yValueToJson(current), next)) {
      array.delete(index, 1);
      array.insert(index, [jsonValueToYValue(next)]);
    }
  }
  if (array.length > value.length) array.delete(value.length, array.length - value.length);
  if (value.length > array.length) {
    array.push(value.slice(array.length).map(jsonValueToYValue));
  }
}

/**
 * Reconcile a JSON record into a Y.Map without rewriting unchanged leaves.
 * Independent peers editing different translation/content fields therefore
 * produce independent CRDT operations instead of competing whole-object sets.
 */
export function syncStructuredMap(map: Y.Map<unknown>, value: Record<string, unknown>): void {
  for (const key of [...map.keys()]) {
    // Internal ordering metadata belongs to the containing Y.Array reconciler,
    // not to the user-visible object. Preserve it while syncing item fields so
    // an unrelated edit does not race with a concurrent reorder.
    if (key === ARRAY_ORDER_KEY) continue;
    if (!(key in value) || value[key] === undefined) map.delete(key);
  }
  for (const [key, next] of Object.entries(value)) {
    if (next === undefined) continue;
    const current = map.get(key);
    if (Array.isArray(next)) {
      if (current instanceof Y.Array) syncStructuredArray(current, next);
      else map.set(key, structuredArrayToYArray(next));
      continue;
    }
    if (isRecord(next)) {
      if (current instanceof Y.Map) syncStructuredMap(current, next);
      else map.set(key, structuredRecordToYMap(next));
      continue;
    }
    if (!valuesEqual(yValueToJson(current), next)) map.set(key, next);
  }
}

export function setStructuredMapValue(
  map: Y.Map<unknown>,
  key: string,
  value: unknown,
): void {
  if (value === undefined) {
    map.delete(key);
    return;
  }
  if (Array.isArray(value)) {
    const current = map.get(key);
    if (current instanceof Y.Array) syncStructuredArray(current, value);
    else map.set(key, structuredArrayToYArray(value));
    return;
  }
  if (isRecord(value)) {
    const current = map.get(key);
    if (current instanceof Y.Map) syncStructuredMap(current, value);
    else map.set(key, structuredRecordToYMap(value));
    return;
  }
  if (!valuesEqual(yValueToJson(map.get(key)), value)) map.set(key, value);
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
  if (Array.isArray(value)) {
    const current = map.get(key);
    if (current instanceof Y.Array) syncStructuredArray(current, value);
    else map.set(key, structuredArrayToYArray(value));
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
 * Apply a `Page` INTO an existing doc by reconciling its meta and stable section
 * identities in one transaction. Used for hydration / `replacePage` without
 * destroying CRDT objects that may carry concurrent edits.
 */
export function applyPageToYDoc(doc: Y.Doc, page: PageLike): void {
  const meta = doc.getMap(META_KEY);
  const sections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);

  doc.transact(() => {
    for (const key of [...meta.keys()]) {
      if (key === ARRAY_ORDER_KEY || PROTECTED_PAGE_FIELDS.has(key)
        || !(key in page) || page[key] === undefined) meta.delete(key);
    }

    for (const [key, value] of Object.entries(page)) {
      // `sections` lives in the Y.Array, not the meta map (granularity line).
      if (key === SECTIONS_KEY || PROTECTED_PAGE_FIELDS.has(key)) continue;
      // Rule 1: never materialize an undefined-valued key.
      if (value === undefined) continue;
      setMapValue(meta, key, value, STRUCTURED_META_KEYS);
    }

    const pageSections = Array.isArray(page[SECTIONS_KEY]) ? page[SECTIONS_KEY] as SectionLike[] : [];
    const desiredIds = new Set(pageSections.map((section) => String(section.id)));
    for (let index = sections.length - 1; index >= 0; index -= 1) {
      if (!desiredIds.has(String(sections.get(index).get("id")))) sections.delete(index, 1);
    }
    const existing = new Map(
      sections.toArray().map((section) => [String(section.get("id")), section]),
    );
    pageSections.forEach((section) => {
      const normalized = { ...section };
      const current = existing.get(String(section.id));
      if (current) syncSectionYMap(current, normalized);
      else sections.push([sectionToYMap(normalized)]);
    });
  });
}

/** Build one detached `Y.Map` from a `Section` (own keys, undefined skipped). */
export function sectionToYMap(section: SectionLike): Y.Map<unknown> {
  const sy = new Y.Map<unknown>();
  for (const [key, value] of Object.entries(section)) {
    if (value === undefined) continue;
    sy.set(
      key,
      Array.isArray(value)
        ? structuredArrayToYArray(value)
        : STRUCTURED_SECTION_KEYS.has(key) && isRecord(value)
          ? structuredRecordToYMap(value)
          : value,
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
  const orderedSections = sections
    .map((sy, index) => ({ section: yMapToSection(sy), index }))
    .sort((a, b) => {
      const aOrder = typeof a.section.sort_order === "number" ? a.section.sort_order : a.index;
      const bOrder = typeof b.section.sort_order === "number" ? b.section.sort_order : b.index;
      return aOrder - bOrder || a.index - b.index;
    });
  const needsIntegerRanks = orderedSections.some(({ section }) =>
    typeof section.sort_order !== "number" || !Number.isInteger(section.sort_order));
  // Fractional collaboration ranks never cross the persistence boundary. Keep
  // already-integral legacy ranks byte-for-byte stable for digest parity.
  page[SECTIONS_KEY] = orderedSections.map(({ section }, sortOrder) =>
    needsIntegerRanks ? { ...section, sort_order: sortOrder } : section);

  // Rule 5: reconstruct the plain shape setPage receives; not re-validated.
  return page;
}
