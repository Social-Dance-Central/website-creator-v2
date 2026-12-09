/**
 * @file visibility-storage.ts
 * @description What the Search & AI visibility panel keeps in this browser's localStorage, keyed by
 * page id: the last result read for a page, which stored result was already taken over, and when
 * "Apply all" was last pressed. Never in the page itself: the page document is published with the
 * site, and a result names the business's competitors. A stored result is validated again on
 * every read, so a stale or hand-edited entry is dropped instead of trusted.
 */
import { getStorageItem, readStorageString, removeStorageItem, setStorageItem, writeStorageString } from "@/lib/storage";
import { visibilityReportSchema, type VisibilityReport } from "./visibility-report";
import { visibilityReportKey as reportKey } from "./visibility-summary";

const adoptedKey = (pageId: string) => `editor:visibility:${pageId}:adopted`;
const appliedKey = (pageId: string) => `editor:visibility:${pageId}:applied`;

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

/**
 * The `answered_at` of the last answer this browser took over from the Claude connector. Each
 * stored result is taken over, and announced, once.
 */
export function loadAdoptedAnswer(pageId: string): string | null {
  return readStorageString(adoptedKey(pageId));
}

export function storeAdoptedAnswer(pageId: string, answeredAt: string): void {
  writeStorageString(adoptedKey(pageId), answeredAt);
}
