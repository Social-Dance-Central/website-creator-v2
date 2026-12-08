/**
 * @file visibility-summary.ts
 * @description The one thing the Analytics tab needs from a stored Search & AI visibility answer
 * before its group is opened: the date it was made, for the group's summary line. It reads that
 * date straight from this browser's storage without the answer's schema, so the tab's startup
 * code does not carry the check's reading and scoring code (that loads with the group, see
 * `VisibilityCheckPanel`). The answer itself is always read through `visibility-storage.ts`,
 * which validates it.
 */
import { readStorageString } from "@/lib/storage";

/** Where a page's last answer is kept in this browser (shared with `visibility-storage.ts`). */
export const visibilityReportKey = (pageId: string): string => `editor:visibility:${pageId}:report`;

/** The `checked_at` of the page's stored answer, or null when there is none. */
export function storedCheckDate(pageId: string): string | null {
  const raw = readStorageString(visibilityReportKey(pageId));
  if (!raw) return null;
  try {
    const stored: unknown = JSON.parse(raw);
    const date = typeof stored === "object" && stored !== null ? (stored as { checked_at?: unknown }).checked_at : null;
    return typeof date === "string" && date !== "" ? date : null;
  } catch {
    return null;
  }
}
