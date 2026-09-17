/**
 * @file server/collab/document-persistence.ts
 * @description Server-side durability + hydration for a page's Y.Doc (C3a).
 *
 * This is the persistence CORE the Hocuspocus collab service will sit on in C3b
 * (its `onLoadDocument` calls {@link loadOrHydrateYDoc}; its `onStoreDocument`
 * calls {@link persistYDoc}). It does NOT start any server and it does NOT touch
 * client editor code.
 *
 * A page's authoritative CRDT state lives in the `page_ydoc` table (one row per
 * page, RLS-locked to the service role — see the 20260917010000_page_ydoc.sql
 * migration). We store the FULL document state (`Y.encodeStateAsUpdate`), not
 * incremental updates, for simplicity: every `persistYDoc` overwrites the row
 * with the complete latest state.
 *
 * On first open, {@link loadOrHydrateYDoc} HYDRATES the row from the existing
 * normalized data (`get_full_page_service` → shared `rpcResponseToAppPage` →
 * shared `pageToYDoc`). The C4 projection BACK into the normalized tables is a
 * separate later step — deliberately NOT implemented here.
 */
import {
  createClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import * as Y from "yjs";

import { rpcResponseToAppPage, type RpcFullPage } from "../shared/page-adapter.js";
import {
  COLLAB_YDOC_SCHEMA_VERSION,
  normalizePageForYDoc,
  pageToYDoc,
  yDocToPage,
} from "../shared/page-ydoc.js";

const PAGE_YDOC_TABLE = "page_ydoc";
const DATA_PLANE_TIMEOUT_MS = 10_000;

type AbortableQuery<T> = PromiseLike<T> & {
  abortSignal?: (signal: AbortSignal) => PromiseLike<T>;
};

/** Execute a Supabase RPC with a real abort deadline; tolerate simple test doubles. */
async function executeRpc<T>(
  query: AbortableQuery<T>,
  signal: AbortSignal,
): Promise<T> {
  return await (query.abortSignal
    ? query.abortSignal(signal)
    : query);
}

/**
 * Reject a non-UUID pageId before it reaches any service-role query. The collab
 * server's onAuthenticate already UUID-validates the room name, but these
 * functions are exported and could be called from a future entry point without
 * that gate — keep them safe in isolation (defense-in-depth; PostgREST
 * parameterization already prevents injection).
 */
const PAGE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function assertValidPageId(pageId: string): void {
  if (!PAGE_ID_RE.test(pageId)) {
    throw new Error("Invalid pageId: expected a UUID");
  }
}

/**
 * Build a service-role Supabase client (mirrors the export worker's factory in
 * server/worker/jobs/generate-export.ts). The service role bypasses RLS, which
 * is the only way to read/write the locked-down `page_ydoc` table.
 */
export function createServiceRoleClient(): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  // Cast: createClient's inferred generic differs from the plain SupabaseClient
  // alias only in unused type params; both are the same runtime client.
  return createClient(url, key) as SupabaseClient;
}

/** Row shape read back from `page_ydoc` (only the bytes column is selected). */
interface PageYDocRow {
  ydoc: unknown;
  active: boolean;
  authority_epoch: number;
}

const AUTHORITY_MAP = "__collab_authority";
const AUTHORITY_EPOCH_KEY = "epoch";
const AUTHORITY_SCHEMA_KEY = "schema_version";
/** Wire/storage schema understood by this collaboration server build. */
export const CURRENT_YDOC_SCHEMA_VERSION = COLLAB_YDOC_SCHEMA_VERSION;

/** Read the persisted authority epoch carried alongside page content in the Y.Doc. */
export function getYDocAuthorityEpoch(doc: Y.Doc): number {
  const epoch = doc.getMap(AUTHORITY_MAP).get(AUTHORITY_EPOCH_KEY);
  // Documents created before the authority migration belong to epoch 1. Once a
  // page is deactivated/reactivated its database epoch is >1, so this fallback
  // cannot let an old untagged process overwrite the new generation.
  if (epoch === undefined) return 1;
  if (typeof epoch !== "number" || !Number.isSafeInteger(epoch) || epoch < 1) {
    throw new Error("Y.Doc is missing a valid collaboration authority epoch");
  }
  return epoch;
}

function prepareStoredUpdate(
  update: Uint8Array,
  epoch: number,
): { update: Uint8Array; migrated: boolean; authorityEpoch: number } {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, update);
  const authority = doc.getMap(AUTHORITY_MAP);
  if (authority.get(AUTHORITY_SCHEMA_KEY) !== CURRENT_YDOC_SCHEMA_VERSION) {
    // Earlier documents used whole JSON translation/content values, positional
    // primitive lists, or record arrays without stable IDs (including translated
    // section content in v5). Rebuild once while the room is unloaded so every
    // independently editable array item has a durable CRDT identity.
    const migrated = pageToYDoc(normalizePageForYDoc(yDocToPage(doc)));
    const migratedAuthority = migrated.getMap(AUTHORITY_MAP);
    const migratedEpoch = epoch + 1;
    if (!Number.isSafeInteger(migratedEpoch)) {
      throw new Error("Y.Doc authority epoch cannot be advanced safely");
    }
    migratedAuthority.set(AUTHORITY_EPOCH_KEY, migratedEpoch);
    migratedAuthority.set(AUTHORITY_SCHEMA_KEY, CURRENT_YDOC_SCHEMA_VERSION);
    return {
      update: Y.encodeStateAsUpdate(migrated),
      migrated: true,
      authorityEpoch: migratedEpoch,
    };
  }
  if (authority.get(AUTHORITY_EPOCH_KEY) !== epoch) authority.set(AUTHORITY_EPOCH_KEY, epoch);
  return { update: Y.encodeStateAsUpdate(doc), migrated: false, authorityEpoch: epoch };
}

/** Read the currently active collaboration generation without activating an inactive page. */
export async function getActiveYDocAuthorityEpoch(
  pageId: string,
  client: SupabaseClient = createServiceRoleClient(),
  signal: AbortSignal = AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS),
): Promise<number | null> {
  assertValidPageId(pageId);
  const result = await client
    .from(PAGE_YDOC_TABLE)
    .select("active, authority_epoch")
    .eq("page_id", pageId)
    .abortSignal(signal)
    .maybeSingle();
  if (result.error) {
    throw new Error(`Failed to read page_ydoc authority for ${pageId}: ${result.error.message}`);
  }
  const row = result.data as Pick<PageYDocRow, "active" | "authority_epoch"> | null;
  if (!row?.active) return null;
  if (!Number.isSafeInteger(row.authority_epoch) || row.authority_epoch < 1) {
    throw new Error(`Invalid page_ydoc authority epoch for ${pageId}`);
  }
  return row.authority_epoch;
}

/**
 * Encode raw doc-state bytes to the PostgREST `bytea` input format (`\x`-prefixed
 * hex), so `@supabase/supabase-js` writes them as a real bytea value.
 */
function encodeBytea(bytes: Uint8Array): string {
  return "\\x" + Buffer.from(bytes).toString("hex");
}

/**
 * Decode a `bytea` value read back from PostgREST into raw bytes. PostgREST
 * returns bytea as a `\x`-prefixed hex string under the default `hex` output;
 * a Buffer/Uint8Array (defensive) is accepted too.
 */
function decodeBytea(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (typeof value === "string") {
    const hex = value.startsWith("\\x") ? value.slice(2) : value;
    return new Uint8Array(Buffer.from(hex, "hex"));
  }
  throw new Error("page_ydoc.ydoc is not a decodable bytea value");
}

/**
 * Return the durable Y.Doc state bytes for `pageId`, hydrating on first open.
 *
 * - If a `page_ydoc` row exists, return its bytes verbatim (no re-hydrate).
 * - Otherwise HYDRATE from the normalized data, INSERT with
 *   `ON CONFLICT (page_id) DO NOTHING` (via upsert + `ignoreDuplicates`) so two
 *   concurrent first-opens can't split-brain, then re-SELECT and return the
 *   authoritative row's bytes — both racers converge on ONE hydration.
 */
export async function loadOrHydrateYDoc(
  pageId: string,
  client: SupabaseClient = createServiceRoleClient(),
  signal: AbortSignal = AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS),
): Promise<Uint8Array> {
  assertValidPageId(pageId);
  // 1. Fast path: an existing row is authoritative — return it, never re-hydrate.
  const existing = await client
    .from(PAGE_YDOC_TABLE)
    .select("ydoc, active, authority_epoch")
    .eq("page_id", pageId)
    .abortSignal(signal)
    .maybeSingle();
  if (existing.error) {
    throw new Error(`Failed to load page_ydoc for ${pageId}: ${existing.error.message}`);
  }
  const existingRow = existing.data as PageYDocRow | null;
  if (existingRow?.active) {
    const prepared = prepareStoredUpdate(
      decodeBytea(existingRow.ydoc),
      existingRow.authority_epoch,
    );
    if (prepared.migrated) {
      const migrationWrite = await client
        .from(PAGE_YDOC_TABLE)
        .update({
          ydoc: encodeBytea(prepared.update),
          authority_epoch: prepared.authorityEpoch,
          updated_at: new Date().toISOString(),
        })
        .eq("page_id", pageId)
        .eq("active", true)
        .eq("authority_epoch", existingRow.authority_epoch)
        .select("page_id")
        .abortSignal(signal)
        .maybeSingle();
      if (migrationWrite.error) {
        throw new Error(`Failed to migrate page_ydoc for ${pageId}: ${migrationWrite.error.message}`);
      }
      if (!migrationWrite.data) {
        throw new Error(
          `Collaboration authority changed for ${pageId}; refusing stale Y.Doc migration`,
        );
      }
    }
    return prepared.update;
  }

  // 2. Hydrate from the normalized data via the ungated service-role RPC (the
  //    same assembly the export worker uses), then the shared read adapter.
  const { data: fullPage, error: rpcError } = await executeRpc(
    client.rpc("get_full_page_service", { p_page_id: pageId }),
    signal,
  ) as { data: unknown; error: { message: string } | null };
  if (rpcError) {
    throw new Error(`get_full_page_service failed for ${pageId}: ${rpcError.message}`);
  }
  if (!fullPage) {
    throw new Error(`Page not found: ${pageId}`);
  }

  // Blog data is not part of the editable Y.Doc; keep it empty like the worker.
  const rpc: RpcFullPage = { ...(fullPage as RpcFullPage), blog_posts: [] };
  const appPage = rpcResponseToAppPage(rpc);
  if (typeof appPage.version !== "number" || !Number.isSafeInteger(appPage.version)) {
    throw new Error(`Page ${pageId} has no valid version for collaboration activation`);
  }
  const doc = pageToYDoc(normalizePageForYDoc(appPage));
  const nextEpoch = existingRow ? existingRow.authority_epoch + 1 : 1;
  doc.getMap(AUTHORITY_MAP).set(AUTHORITY_EPOCH_KEY, nextEpoch);
  doc.getMap(AUTHORITY_MAP).set(AUTHORITY_SCHEMA_KEY, CURRENT_YDOC_SCHEMA_VERSION);
  const update = Y.encodeStateAsUpdate(doc);

  // 3. Establish authority inside ONE database transaction that locks the same
  //    pages_v2 row as save_full_page_v2. A legacy save can therefore either
  //    finish first (the version CAS rejects this stale hydrate) or observe the
  //    active row and fail — it can never pass the guard mid-activation.
  const activation = await executeRpc(client.rpc("activate_page_collaboration", {
    p_page_id: pageId,
    p_ydoc: encodeBytea(update),
    p_expected_page_version: appPage.version,
    p_expected_authority_epoch: existingRow?.authority_epoch ?? null,
  }), signal);
  if (activation.error) {
    throw new Error(`Failed to activate page_ydoc for ${pageId}: ${activation.error.message}`);
  }

  // 4. Re-SELECT the authoritative row (ours, or the racer's) and return it, so
  //    concurrent hydrations converge on ONE doc state.
  const authoritative = await client
    .from(PAGE_YDOC_TABLE)
    .select("ydoc, active, authority_epoch")
    .eq("page_id", pageId)
    .abortSignal(signal)
    .single();
  if (authoritative.error) {
    throw new Error(
      `Failed to re-read page_ydoc after hydrate for ${pageId}: ${authoritative.error.message}`,
    );
  }
  const authoritativeRow = authoritative.data as PageYDocRow;
  if (!authoritativeRow.active) {
    throw new Error(`Failed to activate collaboration authority for ${pageId}`);
  }
  return prepareStoredUpdate(
    decodeBytea(authoritativeRow.ydoc),
    authoritativeRow.authority_epoch,
  ).update;
}

/**
 * Persist the FULL Y.Doc state bytes for `pageId` (overwrite the row). This is
 * what the Hocuspocus `onStoreDocument` hook will call in C3b with
 * `Y.encodeStateAsUpdate(doc)`.
 */
export async function persistYDoc(
  pageId: string,
  update: Uint8Array,
  authorityEpoch: number,
  client: SupabaseClient = createServiceRoleClient(),
  signal: AbortSignal = AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS),
): Promise<void> {
  assertValidPageId(pageId);
  const { data, error } = await client
    .from(PAGE_YDOC_TABLE)
    .update({ ydoc: encodeBytea(update), updated_at: new Date().toISOString() })
    .eq("page_id", pageId)
    .eq("active", true)
    .eq("authority_epoch", authorityEpoch)
    .select("page_id")
    .abortSignal(signal)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed to persist page_ydoc for ${pageId}: ${error.message}`);
  }
  if (!data) {
    throw new Error(`Collaboration authority changed for ${pageId}; refusing stale Y.Doc write`);
  }
}
