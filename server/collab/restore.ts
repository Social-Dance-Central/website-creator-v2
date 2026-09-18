/**
 * @file server/collab/restore.ts
 * @description Phase 3 (B1) — restore a page to a past published version.
 *
 * The write half of "Restore to a published version". Given a `page_snapshots`
 * row id, it overwrites the normalized `pages_v2` / sections / `*_translations`
 * rows so they match that snapshot, first auto-snapshotting the CURRENT draft so
 * the restore is itself reversible. The collab {@link makeRestoreHandler} runs
 * this under the per-page serialize lock and then calls
 * `deactivate_page_collaboration`; the epoch bump re-seeds every connected client
 * from the just-restored `pages_v2` (Phase 0 re-session).
 *
 * ORDERING (must not race a live Save): the collab server holds the per-page lock
 * across BOTH this write AND the deactivate, so a queued /api/flush can never
 * interleave — it runs afterwards against the deactivated epoch and 409s.
 *
 * SERIALIZATION SINGLE-SOURCE. Like the C4a projection, the snapshot content (an
 * app `Page`) is turned into the exact `save_full_page_service` payload by the
 * shared {@link buildSaveFullPagePayload} — including the tombstone-diff deletions
 * against the CURRENT rows, so sections added since the snapshot are removed.
 * Writes go through the service-role `save_full_page_service` (never
 * `save_full_page_v2`, which is blocked while collaboration is active).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { rpcResponseToAppPage, type RpcFullPage } from "../shared/page-adapter.js";
import {
  appPageToDbWrites,
  buildSaveFullPagePayload,
  type SerializePageFn,
} from "../shared/save-full-page-payload.js";
import { insertPageSnapshot } from "../shared/page-snapshot.js";
import { createServiceRoleClient } from "./document-persistence.js";
import { getLogger } from "../shared/logger.js";

const DATA_PLANE_TIMEOUT_MS = 10_000;

type AbortableQuery<T> = PromiseLike<T> & {
  abortSignal?: (signal: AbortSignal) => PromiseLike<T>;
};

/** Execute a Supabase RPC with a real abort deadline; tolerate simple test doubles. */
async function executeRpc<T>(query: AbortableQuery<T>, signal: AbortSignal): Promise<T> {
  return await (query.abortSignal ? query.abortSignal(signal) : query);
}

/**
 * Outcome of a restore. `restored` carries the new `pages_v2.version`; the
 * discriminated failures mirror {@link ProjectionResult} so the HTTP handler can
 * turn each into the right status.
 */
export type RestoreResult =
  | { status: "restored"; version: number }
  | { status: "aborted"; reason: "snapshot-not-found" | "page-not-found" | "empty-sections" }
  | { status: "error"; reason: "load-failed" | "snapshot-failed" | "save-failed"; message: string };

/**
 * Restore `pageId` to the content stored in `page_snapshots.id = snapshotId`.
 * Steps (order matters):
 *   1. Read the snapshot row; reject a missing row or a cross-page id.
 *   2. Read the CURRENT normalized rows as the baseline (for the deletion diff).
 *   3. AUTO-SNAPSHOT the current draft first, so the restore is reversible.
 *   4. Overwrite `pages_v2` from the snapshot via `save_full_page_service`.
 * NEVER throws for an expected DB failure — returns a discriminated result the
 * caller acts on (the collab server then deactivates to re-seed clients).
 *
 * BASELINE = TRUE CURRENT STATE. The baseline read in step 2 is `pages_v2`, so it
 * only reflects live-but-unsaved edits if those were flushed first. The collab
 * {@link makeRestoreHandler} guarantees this by FORCE-FLUSHING the live Y.Doc into
 * `pages_v2` under the same per-page lock BEFORE calling this function, so the
 * reversibility auto-snapshot in step 3 captures the true current draft (not just
 * the last Save). Callers that invoke this directly are themselves responsible for
 * that guarantee.
 */
export async function restorePageFromSnapshot(
  pageId: string,
  snapshotId: string,
  client: SupabaseClient = createServiceRoleClient(),
  serialize: SerializePageFn = appPageToDbWrites,
  signal: AbortSignal = AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS),
): Promise<RestoreResult> {
  const log = getLogger();

  // 1. Load the snapshot; it must exist AND belong to this page.
  const snapshotRead = await client
    .from("page_snapshots")
    .select("content, page_id, version")
    .eq("id", snapshotId)
    .abortSignal(signal)
    .maybeSingle();
  if (snapshotRead.error) {
    log.error({ pageId, snapshotId, err: snapshotRead.error.message }, "restore: snapshot read failed");
    return { status: "error", reason: "load-failed", message: snapshotRead.error.message };
  }
  const snapshotRow = snapshotRead.data as { content: unknown; page_id: string; version: number | null } | null;
  if (!snapshotRow || snapshotRow.page_id !== pageId) {
    log.error({ pageId, snapshotId }, "restore: snapshot not found for this page");
    return { status: "aborted", reason: "snapshot-not-found" };
  }

  // 2. Baseline = the CURRENT normalized rows (via the ungated service-role RPC),
  //    used for the deletion diff (baseline sections absent from the snapshot).
  const { data: fullPage, error: rpcError } = await executeRpc(
    client.rpc("get_full_page_service", { p_page_id: pageId }),
    signal,
  ) as { data: unknown; error: { message: string } | null };
  if (rpcError) {
    log.error({ pageId, err: rpcError.message }, "restore: get_full_page_service failed");
    return { status: "error", reason: "load-failed", message: rpcError.message };
  }
  if (!fullPage) {
    log.error({ pageId }, "restore: page not found");
    return { status: "aborted", reason: "page-not-found" };
  }
  const rpc: RpcFullPage = { ...(fullPage as RpcFullPage), blog_posts: [] };
  const baseline = rpcResponseToAppPage(rpc);

  // 3. Auto-snapshot the CURRENT draft FIRST so the restore is reversible.
  try {
    await insertPageSnapshot(
      client,
      {
        pageId,
        createdBy: null,
        version: typeof baseline.version === "number" ? baseline.version : null,
        content: baseline,
      },
      signal,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log.error({ pageId, err: message }, "restore: pre-restore auto-snapshot failed — aborting");
    return { status: "error", reason: "snapshot-failed", message };
  }

  // 4. Build the SAME payload a client save would, then overwrite via the
  //    service-role RPC. buildSaveFullPagePayload diffs the snapshot against the
  //    baseline, so sections added since the snapshot are tombstoned.
  const snapshotPage = snapshotRow.content as Record<string, unknown>;
  const payload = buildSaveFullPagePayload(snapshotPage, baseline, serialize);
  // A-21: never wipe sections. A snapshot with real sections that serialized to
  // none signals corruption — abort rather than blank the page.
  if (payload.liveSectionCount > 0 && payload.serializedSectionCount === 0) {
    log.error(
      { pageId, snapshotId, liveSectionCount: payload.liveSectionCount },
      "restore ABORTED (A-21): snapshot sections serialized to none — refusing to wipe rows",
    );
    return { status: "aborted", reason: "empty-sections" };
  }

  const { data, error: saveError } = await executeRpc(client.rpc("save_full_page_service", {
    p_page_id: pageId,
    p_page: payload.pagePayload,
    p_settings: payload.settings,
    p_sections: payload.sections,
    p_translations: payload.translations,
    p_deletions: payload.deletions,
  }), signal) as { data: unknown; error: { code?: string; message: string } | null };
  if (saveError) {
    log.error({ pageId, snapshotId, code: saveError.code, err: saveError.message }, "restore: save_full_page_service rejected");
    return { status: "error", reason: "save-failed", message: saveError.message };
  }
  const version = typeof data === "number" ? data : -1;
  log.info({ pageId, snapshotId, version, sections: payload.sections.length }, "restore: pages_v2 overwritten from snapshot");
  return { status: "restored", version };
}
