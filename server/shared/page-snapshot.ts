/**
 * @file server/shared/page-snapshot.ts
 * @description Shared helper for the Phase 3 published-version history
 *   (`page_snapshots`). Both writers use it: the export worker (on a SUCCESSFUL
 *   publish) and the collab restore path (the auto-snapshot of the current draft
 *   taken before a restore). Keeping the insert + retention prune in one place
 *   means the two writers can never disagree on the row shape or the retention
 *   window.
 *
 * CONTENT SHAPE. `content` is the assembled app `Page` (the `rpcResponseToAppPage`
 * output — exactly what the worker feeds to the generator and to
 * `serializeFullPageExport`'s `page` field). That shape restores cleanly:
 * `buildSaveFullPagePayload(content, currentBaseline)` turns it into the precise
 * `save_full_page_service` write (including the tombstone-diff deletions against
 * the live rows), reusing the collab projection's serializer end to end.
 *
 * WRITES ARE SERVICE-ROLE ONLY. `page_snapshots` RLS denies client writes; the
 * service-role client passed in bypasses RLS. See the 20260918000000 migration.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { FULL_PAGE_EXPORT_KIND } from "./page-adapter.js";
import { getLogger } from "./logger.js";

/** Snapshots older than this window are pruned at insert time (no scheduler exists). */
export const PAGE_SNAPSHOT_RETENTION_DAYS = 30;

/**
 * Hard cap on retained snapshots PER PAGE, enforced at insert time alongside the
 * age-based prune. Bounds a high-frequency publisher that would otherwise
 * accumulate unboundedly within the 30-day window. Best-effort (like the age
 * prune): a failure to enforce it never fails an already-successful insert.
 */
export const PAGE_SNAPSHOT_MAX_PER_PAGE = 100;

const PAGE_SNAPSHOTS_TABLE = "page_snapshots";

export interface InsertPageSnapshotParams {
  /** The page whose published content this snapshot captures. */
  pageId: string;
  /** The user who triggered the publish/restore, if known (nullable column). */
  createdBy?: string | null;
  /** `pages_v2.version` at capture time (informational; nullable). */
  version?: number | null;
  /** The assembled app `Page` (restorable via buildSaveFullPagePayload). */
  content: unknown;
  /** When the content shipped. Defaults to now(). */
  publishedAt?: string;
}

/**
 * Insert one immutable snapshot row for a page, then enforce retention for that
 * same page — the whole snapshot-insert path in one call. Uses the SERVICE-ROLE
 * client (bypasses RLS). ONLY a failed INSERT is fatal and throws (the caller
 * decides whether to swallow it — a failed snapshot must never fail an
 * already-successful publish). Both retention steps run AFTER a successful insert
 * and are strictly BEST-EFFORT: a prune failure is logged and swallowed, never
 * thrown, so it cannot abort an already-landed snapshot (or, in restore, the
 * whole restore).
 */
export async function insertPageSnapshot(
  client: SupabaseClient,
  params: InsertPageSnapshotParams,
  signal?: AbortSignal,
): Promise<void> {
  const publishedAt = params.publishedAt ?? new Date().toISOString();

  let insertQuery = client.from(PAGE_SNAPSHOTS_TABLE).insert({
    page_id: params.pageId,
    created_by: params.createdBy ?? null,
    published_at: publishedAt,
    version: params.version ?? null,
    content: params.content,
  });
  if (signal) insertQuery = insertQuery.abortSignal(signal);
  const { error } = await insertQuery;
  if (error) {
    throw new Error(`Failed to insert page snapshot for ${params.pageId}: ${error.message}`);
  }

  // Retention runs only after the insert above landed, so any failure below is
  // best-effort: log and continue, never throw.
  const log = getLogger();

  // 1. Age-based prune: drop this page's snapshots older than the window.
  const cutoff = new Date(
    Date.now() - PAGE_SNAPSHOT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  let pruneQuery = client
    .from(PAGE_SNAPSHOTS_TABLE)
    .delete()
    .eq("page_id", params.pageId)
    .lt("created_at", cutoff);
  if (signal) pruneQuery = pruneQuery.abortSignal(signal);
  const { error: pruneError } = await pruneQuery;
  if (pruneError) {
    log.error(
      { pageId: params.pageId, err: pruneError.message },
      "page-snapshot: age-based retention prune failed (best-effort) — snapshot already inserted",
    );
  }

  // 2. Count cap: keep only the newest N snapshots for this page. Bounds a
  //    high-frequency publisher within the 30-day window. Scoped per page_id.
  try {
    let keepQuery = client
      .from(PAGE_SNAPSHOTS_TABLE)
      .select("id")
      .eq("page_id", params.pageId)
      .order("created_at", { ascending: false })
      .limit(PAGE_SNAPSHOT_MAX_PER_PAGE);
    if (signal) keepQuery = keepQuery.abortSignal(signal);
    const { data: keepRows, error: keepError } = await keepQuery;
    if (keepError) {
      log.error(
        { pageId: params.pageId, err: keepError.message },
        "page-snapshot: count-cap read failed (best-effort) — snapshot already inserted",
      );
    } else if (keepRows.length === PAGE_SNAPSHOT_MAX_PER_PAGE) {
      // A full page of keepers means there MAY be older rows beyond the cap.
      const keepIds = (keepRows as Array<{ id: string }>).map((row) => row.id);
      let capQuery = client
        .from(PAGE_SNAPSHOTS_TABLE)
        .delete()
        .eq("page_id", params.pageId)
        .not("id", "in", `(${keepIds.join(",")})`);
      if (signal) capQuery = capQuery.abortSignal(signal);
      const { error: capError } = await capQuery;
      if (capError) {
        log.error(
          { pageId: params.pageId, err: capError.message },
          "page-snapshot: per-page count-cap prune failed (best-effort) — snapshot already inserted",
        );
      }
    }
  } catch (err) {
    log.error(
      { pageId: params.pageId, err: err instanceof Error ? err.message : String(err) },
      "page-snapshot: per-page count-cap prune threw (best-effort) — snapshot already inserted",
    );
  }
}

/**
 * Parse a repository export's `full-page.json` (the recovery artifact,
 * {@link serializeFullPageExport} shape) into the snapshot content + version.
 * Returns `null` when the payload is not a recognizable full-page envelope, so a
 * malformed artifact skips the snapshot rather than throwing on the publish path.
 */
export function parseFullPageSnapshotContent(
  fullPageJson: string,
): { content: unknown; version: number | null } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fullPageJson);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;
  const envelope = parsed as { kind?: unknown; page?: unknown };
  if (envelope.kind !== FULL_PAGE_EXPORT_KIND) return null;
  const page = envelope.page;
  if (page === null || typeof page !== "object") return null;
  const rawVersion = (page as { version?: unknown }).version;
  const version =
    typeof rawVersion === "number" && Number.isSafeInteger(rawVersion) ? rawVersion : null;
  return { content: page, version };
}
