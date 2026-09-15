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
 * page, RLS-locked to the service role — see the 20260915000000_page_ydoc.sql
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
import { pageToYDoc } from "../shared/page-ydoc.js";

const PAGE_YDOC_TABLE = "page_ydoc";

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
): Promise<Uint8Array> {
  assertValidPageId(pageId);
  // 1. Fast path: an existing row is authoritative — return it, never re-hydrate.
  const existing = await client
    .from(PAGE_YDOC_TABLE)
    .select("ydoc")
    .eq("page_id", pageId)
    .maybeSingle();
  if (existing.error) {
    throw new Error(`Failed to load page_ydoc for ${pageId}: ${existing.error.message}`);
  }
  if (existing.data) {
    return decodeBytea((existing.data as PageYDocRow).ydoc);
  }

  // 2. Hydrate from the normalized data via the ungated service-role RPC (the
  //    same assembly the export worker uses), then the shared read adapter.
  const { data: fullPage, error: rpcError } = (await client.rpc("get_full_page_service", {
    p_page_id: pageId,
  })) as { data: unknown; error: { message: string } | null };
  if (rpcError) {
    throw new Error(`get_full_page_service failed for ${pageId}: ${rpcError.message}`);
  }
  if (!fullPage) {
    throw new Error(`Page not found: ${pageId}`);
  }

  // Blog data is not part of the editable Y.Doc; keep it empty like the worker.
  const rpc: RpcFullPage = { ...(fullPage as RpcFullPage), blog_posts: [] };
  const appPage = rpcResponseToAppPage(rpc);
  const doc = pageToYDoc(appPage);
  const update = Y.encodeStateAsUpdate(doc);

  // 3. INSERT ... ON CONFLICT (page_id) DO NOTHING. `ignoreDuplicates: true`
  //    emits exactly that, so a racing first-open that already inserted wins.
  const insert = await client
    .from(PAGE_YDOC_TABLE)
    .upsert(
      { page_id: pageId, ydoc: encodeBytea(update) },
      { onConflict: "page_id", ignoreDuplicates: true },
    );
  if (insert.error) {
    throw new Error(`Failed to hydrate page_ydoc for ${pageId}: ${insert.error.message}`);
  }

  // 4. Re-SELECT the authoritative row (ours, or the racer's) and return it, so
  //    concurrent hydrations converge on ONE doc state.
  const authoritative = await client
    .from(PAGE_YDOC_TABLE)
    .select("ydoc")
    .eq("page_id", pageId)
    .single();
  if (authoritative.error) {
    throw new Error(
      `Failed to re-read page_ydoc after hydrate for ${pageId}: ${authoritative.error.message}`,
    );
  }
  return decodeBytea((authoritative.data as PageYDocRow).ydoc);
}

/**
 * Persist the FULL Y.Doc state bytes for `pageId` (overwrite the row). This is
 * what the Hocuspocus `onStoreDocument` hook will call in C3b with
 * `Y.encodeStateAsUpdate(doc)`.
 */
export async function persistYDoc(
  pageId: string,
  update: Uint8Array,
  client: SupabaseClient = createServiceRoleClient(),
): Promise<void> {
  assertValidPageId(pageId);
  const { error } = await client
    .from(PAGE_YDOC_TABLE)
    .upsert(
      { page_id: pageId, ydoc: encodeBytea(update), updated_at: new Date().toISOString() },
      { onConflict: "page_id" },
    );
  if (error) {
    throw new Error(`Failed to persist page_ydoc for ${pageId}: ${error.message}`);
  }
}
