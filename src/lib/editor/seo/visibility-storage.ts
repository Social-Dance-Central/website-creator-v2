/**
 * @file visibility-storage.ts
 * @description Where the Search & AI visibility check keeps its two pieces of state: the last
 * answer read for a page and the owner's edited list of searches. Both live in this browser's
 * localStorage, keyed by page id, and never in the page itself: the page document is published
 * with the site, and an answer names the business's competitors. A stored answer is validated
 * again on every read, so a stale or hand-edited entry is dropped instead of trusted.
 */
import { getStorageItem, readStorageString, removeStorageItem, setStorageItem, writeStorageString } from "@/lib/storage";
import { visibilityReportSchema, type VisibilityReport } from "./visibility-report";
import { visibilityReportKey as reportKey } from "./visibility-summary";

const queriesKey = (pageId: string) => `editor:visibility:${pageId}:queries`;
const adoptedKey = (pageId: string) => `editor:visibility:${pageId}:adopted`;
const appliedKey = (pageId: string) => `editor:visibility:${pageId}:applied`;
const countryKey = (pageId: string) => `editor:visibility:${pageId}:country`;

/** The country chosen for this page's searches, or null while the default (from the language) applies. */
export function loadStoredCountry(pageId: string): string | null {
  const code = readStorageString(countryKey(pageId));
  return code && /^[A-Z]{2}$/.test(code) ? code : null;
}

export function storeCountry(pageId: string, code: string): void {
  writeStorageString(countryKey(pageId), code);
}

export function loadStoredReport(pageId: string): VisibilityReport | null {
  return getStorageItem(reportKey(pageId), visibilityReportSchema);
}

/** When "Apply all" last wrote an answer's suggestions into this page (ms), or null when never. */
export function loadAppliedAt(pageId: string): number | null {
  const at = Number(readStorageString(appliedKey(pageId)));
  return Number.isFinite(at) && at > 0 ? at : null;
}

export function storeAppliedAt(pageId: string, at: number): void {
  writeStorageString(appliedKey(pageId), String(at));
}

/** Stores the answer, or removes it when `report` is null. */
export function storeReport(pageId: string, report: VisibilityReport | null): void {
  if (report) setStorageItem(reportKey(pageId), report);
  else removeStorageItem(reportKey(pageId));
}

/** The owner's own list of searches, or null while they have not changed the suggested one. */
export function loadStoredQueries(pageId: string): string | null {
  return readStorageString(queriesKey(pageId));
}

/** Stores the edited list, or goes back to the suggested one when `text` is null. */
export function storeQueries(pageId: string, text: string | null): void {
  if (text === null) removeStorageItem(queriesKey(pageId));
  else writeStorageString(queriesKey(pageId), text);
}

/**
 * The `answered_at` of the last answer this browser took over from the Claude connector. Each
 * stored answer is taken over once, so an answer pasted by hand afterwards is not replaced by
 * the older one that is still on the server.
 */
export function loadAdoptedAnswer(pageId: string): string | null {
  return readStorageString(adoptedKey(pageId));
}

export function storeAdoptedAnswer(pageId: string, answeredAt: string): void {
  writeStorageString(adoptedKey(pageId), answeredAt);
}
