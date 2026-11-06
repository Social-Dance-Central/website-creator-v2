/**
 * Pure Yjs materialization layer for a {@link Page} (C1a).
 *
 * This is the TYPED editor-facing re-export: the implementation is single-sourced
 * in `server/shared/page-ydoc.ts` (`@shared/page-ydoc`) so the client and the
 * server collab/persistence layer share ONE materialization — the C1a
 * digest-parity invariant then holds for both, with no drift. The shared module
 * is intentionally loosely typed (`Record<string, unknown>`) so it compiles under
 * the server's `server/`-rooted tsc build (no `@/` alias); these thin wrappers
 * re-apply the `Page`/`Section` contract for editor importers (materialize.ts,
 * editor-store.yjs.ts, and this module's tests).
 *
 * See `@shared/page-ydoc` for the full schema + determinism rules.
 */
import type * as Y from "yjs";

import {
  applyPageToYDoc as sharedApplyPageToYDoc,
  pageToYDoc as sharedPageToYDoc,
  sectionToYMap as sharedSectionToYMap,
  setStructuredMapValue,
  structuredRecordToYMap,
  syncSectionYMap as sharedSyncSectionYMap,
  syncStructuredMap,
  yValueToJson,
  yDocToPage as sharedYDocToPage,
  yMapToSection as sharedYMapToSection,
} from "@shared/page-ydoc";

import type { Page, Section } from "@/types";

export { COLLAB_YDOC_SCHEMA_VERSION } from "@shared/page-ydoc";

/**
 * Build a fresh `Y.Doc` from a `Page`.
 * @internal typed test-side wrapper of the shared materializer (the app builds docs through applyPageToYDoc).
 */
export function pageToYDoc(page: Page): Y.Doc {
  return sharedPageToYDoc(page as Record<string, unknown>);
}

/**
 * Apply a `Page` INTO an existing doc: clear the `meta` map + `sections` array and
 * repopulate them from `page`, all in a single transaction.
 */
export function applyPageToYDoc(doc: Y.Doc, page: Page): void {
  sharedApplyPageToYDoc(doc, page as Record<string, unknown>);
}

/** Read one section `Y.Map` back to a `Section`. */
export function yMapToSection(sy: Y.Map<unknown>): Section {
  return sharedYMapToSection(sy) as unknown as Section;
}

export function sectionToYMap(section: Section): Y.Map<unknown> {
  return sharedSectionToYMap(section as unknown as Record<string, unknown>);
}

export function syncSectionYMap(sy: Y.Map<unknown>, section: Section): void {
  sharedSyncSectionYMap(sy, section as unknown as Record<string, unknown>);
}

export { setStructuredMapValue, structuredRecordToYMap, syncStructuredMap, yValueToJson };

/** Read the whole `Page` back out of a doc. */
export function yDocToPage(doc: Y.Doc): Page {
  return sharedYDocToPage(doc) as unknown as Page;
}
