/**
 * @file server/collab/projection.ts
 * @description C4a — the SERVER-SIDE projection of the authoritative Y.Doc BACK
 *   into the normalized `pages_v2` / `sections` / `*_translations` rows.
 *
 * This is the reverse of C3a hydration. C3a seeds a page's Y.Doc from the
 * normalized data on first open; C4a keeps the normalized data current from the
 * Y.Doc, so `get_full_page_service` (which the publish/preview/export pipeline
 * reads) always reflects the latest collaborative edits. The collab service's
 * debounced `onStoreDocument` calls this AFTER persisting the Y.Doc binary.
 *
 * SINGLE SOURCE. The doc → payload serialization + guards are single-sourced in
 * `@shared/save-full-page-payload` (`buildSaveFullPagePayload`) — the EXACT same
 * function the editor client's `savePage` uses — so the projection can never fork
 * the client's serialization, enum/quarantine hold-outs, or deletion diff.
 *
 * AUTHORITY MODEL. The Y.Doc is authoritative, so the write goes through the
 * service-role `save_full_page_service` RPC with no optimistic lock
 * (last-projection-wins). This
 * projection is BEST-EFFORT and continuous: the Y.Doc binary is already durably
 * persisted before we run, so a failed projection is simply retried on the next
 * store (or force-flushed at publish — C4b). It NEVER throws out of the store
 * hook, and it NEVER wipes sections (A-21 abort).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type * as Y from "yjs";

import { rpcResponseToAppPage, type RpcFullPage } from "../shared/page-adapter.js";
import {
  appPageToDbWrites,
  buildSaveFullPagePayload,
  type SerializePageFn,
} from "../shared/save-full-page-payload.js";
import { yDocToPage } from "../shared/page-ydoc.js";
import { createServiceRoleClient } from "./document-persistence.js";
import { getLogger } from "../shared/logger.js";
import { captureCollabOnce } from "./telemetry.js";

// 30s so a large page's normalized projection (upserting many sections) can
// finish; a tighter deadline aborted mid-write and left pages_v2 silently stale.
const DATA_PLANE_TIMEOUT_MS = 30_000;

type AbortableQuery<T> = PromiseLike<T> & {
  abortSignal?: (signal: AbortSignal) => PromiseLike<T>;
};

/** Execute a Supabase RPC with a real abort deadline; tolerate simple test doubles. */
async function executeRpc<T>(query: AbortableQuery<T>, signal: AbortSignal): Promise<T> {
  return await (query.abortSignal
    ? query.abortSignal(signal)
    : query);
}

/**
 * Outcome of a projection — surfaced so a synchronous caller (the C4b publish
 * barrier / force-flush) can distinguish "normalized rows are current" from a
 * transient failure worth retrying, or an A-21 abort worth alarming on.
 */
export type ProjectionResult =
  | { status: "written"; version: number }
  | { status: "aborted"; reason: "empty-sections" | "page-not-found" }
  | { status: "error"; reason: "load-failed" | "save-failed"; message: string };

/**
 * Project the authoritative Y.Doc for `pageId` into the normalized rows via
 * `save_full_page_service` (service role, no optimistic lock). Returns a
 * {@link ProjectionResult}; NEVER throws for an expected DB failure so the collab
 * store hook cannot be crashed by it. Structured so the C4b publish barrier can
 * `await` it synchronously and act on the outcome.
 */
export async function projectYDocToNormalized(
  pageId: string,
  doc: Y.Doc,
  client: SupabaseClient = createServiceRoleClient(),
  serialize: SerializePageFn = appPageToDbWrites,
  signal: AbortSignal = AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS),
): Promise<ProjectionResult> {
  const log = getLogger();

  // 1. Materialize the authoritative doc → app Page (the same shape setPage receives).
  const page = yDocToPage(doc);

  // 2. Baseline = the CURRENT normalized state (the last-projected rows). The deletion
  //    diff is "baseline sections not in the doc", so read what is live in the tables
  //    now — via the ungated service-role RPC the export worker / hydration also use.
  const { data: fullPage, error: rpcError } = await executeRpc(
    client.rpc("get_full_page_service", { p_page_id: pageId }),
    signal,
  ) as { data: unknown; error: { message: string } | null };
  if (rpcError) {
    log.error(
      { pageId, err: rpcError.message },
      "collab projection: get_full_page_service failed — skipping (retried on next store)",
    );
    return { status: "error", reason: "load-failed", message: rpcError.message };
  }
  if (!fullPage) {
    log.error({ pageId }, "collab projection: page not found — skipping");
    return { status: "aborted", reason: "page-not-found" };
  }
  // Blog data is not part of the editable Y.Doc; keep it empty like the worker/hydrate.
  const rpc: RpcFullPage = { ...(fullPage as RpcFullPage), blog_posts: [] };
  const baseline = rpcResponseToAppPage(rpc);

  // 3. Build the SAME payload the client save would (single-sourced serializer + guards).
  const payload = buildSaveFullPagePayload(page, baseline, serialize);

  // 4. A-21: never wipe live sections. Abort (do NOT write) if an upstream regression is
  //    about to destroy a section the user did NOT delete — detected two ways:
  //      a) the serializer dropped one or more live sections (serializedSectionCount <
  //         liveSectionCount) — catches a total OR partial serializer failure; and
  //      b) the deletion diff would tombstone an id that is STILL a live doc section
  //         (wrongfulDeletionCount > 0) — catches a bad diff even with a total serializer.
  //    A legitimately-emptied page (liveSectionCount === 0) passes. With a correct
  //    serializer both are 0, so this only fires on a real defect — unlike the previous
  //    `serializedSectionCount === 0` check, which (because appSectionToDb is total) could
  //    never fire and was a false safety net. It guards the destructive OUTCOME, not a proxy.
  const serializerDroppedLive =
    payload.liveSectionCount > 0 && payload.serializedSectionCount < payload.liveSectionCount;
  if (serializerDroppedLive || payload.wrongfulDeletionCount > 0) {
    log.error(
      {
        pageId,
        liveSectionCount: payload.liveSectionCount,
        serializedSectionCount: payload.serializedSectionCount,
        wrongfulDeletionCount: payload.wrongfulDeletionCount,
      },
      "collab projection ABORTED (A-21): would wipe live section(s) — refusing to write normalized rows",
    );
    // Surface a data-loss-prevention (serializer/diff regression) to Sentry — rare and
    // high-signal. Deduped per page so a persistently-regressing page alerts once.
    captureCollabOnce(`a21:${pageId}`, new Error("collab projection A-21 abort: would wipe live sections"), {
      source: "collab-projection",
      pageId,
      reason: "a21-wipe-guard",
      wrongfulDeletionCount: String(payload.wrongfulDeletionCount),
    });
    return { status: "aborted", reason: "empty-sections" };
  }
  for (const s of payload.enumHeldOutSections) {
    log.warn(
      { pageId, sectionId: s.id, type: s.type, layout: s.layout, bg_type: s.bg_type },
      "collab projection: holding a non-enum section out of the payload (preserved server-side)",
    );
  }
  for (const s of payload.saveUnsafeHeldOutSections) {
    log.warn(
      { pageId, sectionId: s.id, sortOrder: s.sort_order, visible: s.visible },
      "collab projection: holding a save-unsafe section out of the payload (bad uuid/sort_order/visible — preserved server-side)",
    );
  }

  // 5. Write via the SERVICE-ROLE RPC. The Y.Doc is authoritative (last-projection-wins),
  //    so there is no optimistic lock — save_full_page_service takes no p_expected_version.
  //    It skips the per-call edit check (the collab connection was already authorized at
  //    onAuthenticate); like the removed save_full_page_v2 it is tombstone-only
  //    (only ids in p_deletions are removed) with the md5 no-op short-circuit.
  const { data, error: saveError } = await executeRpc(client.rpc("save_full_page_service", {
    p_page_id: pageId,
    p_page: payload.pagePayload,
    p_settings: payload.settings,
    p_sections: payload.sections,
    p_translations: payload.translations,
    p_deletions: payload.deletions,
  }), signal) as { data: unknown; error: { code?: string; message: string } | null };
  if (saveError) {
    // Best-effort: the Y.Doc binary was already durably persisted before this ran,
    // so a failed continuous projection is retried on the next store or force-flushed
    // at publish (C4b). Log clearly — do NOT throw.
    log.error(
      { pageId, code: saveError.code, err: saveError.message },
      "collab projection FAILED: save_full_page_service rejected — normalized rows are stale until the next store",
    );
    // Surface a save-wedge to Sentry (the projection retries every store, so this is
    // deduped per page+PG-code — a wedged page emits ONE event with the exact code,
    // e.g. 23514/42501, until it clears or the process restarts).
    captureCollabOnce(`save:${pageId}:${saveError.code ?? "unknown"}`, new Error(
      `save_full_page_service rejected (${saveError.code ?? "?"}): ${saveError.message}`,
    ), { source: "collab-projection", pageId, pg_code: saveError.code, reason: "save-rejected" });
    return { status: "error", reason: "save-failed", message: saveError.message };
  }
  const version = typeof data === "number" ? data : -1;
  log.info(
    { pageId, version, sections: payload.sections.length },
    "collab projection: normalized rows updated",
  );
  return { status: "written", version };
}
