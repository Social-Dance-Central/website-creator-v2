// @vitest-environment node
/**
 * The validation and fencing edges of server/collab/document-persistence.ts that the happy-path
 * suite does not reach: page-id guards, authority-epoch reads (active / inactive / corrupt),
 * and the refusal to persist bytes that carry stale, mismatched or newer-than-supported
 * authority metadata. A minimal chain-only Supabase stub is enough: none of these paths write.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CURRENT_YDOC_SCHEMA_VERSION,
  createServiceRoleClient,
  getActiveYDocAuthorityEpoch,
  getYDocAuthorityEpoch,
  persistYDoc,
  resolveSessionAuthority,
} from "../document-persistence.js";
import { abortableRpc, type abortableResult } from "../../test/abortable-rpc.js";

const PAGE = "11111111-1111-4111-8111-111111111111";

/** A client whose single `page_ydoc` read resolves to `result` (select/eq/abortSignal/maybeSingle chain). */
function readClient(result: { data: unknown; error: { message: string } | null }, rpc = vi.fn()): SupabaseClient {
  const chain = { select: () => chain, eq: () => chain, abortSignal: () => chain, maybeSingle: () => Promise.resolve(result) };
  return { from: () => chain, rpc } as unknown as SupabaseClient;
}

/** A Y.Doc update carrying the given authority metadata (epoch / schema, either may be omitted). */
function authorityUpdate(meta: { epoch?: unknown; schema?: unknown }): Uint8Array {
  const doc = new Y.Doc();
  const map = doc.getMap("__collab_authority");
  if (meta.epoch !== undefined) map.set("epoch", meta.epoch);
  if (meta.schema !== undefined) map.set("schema_version", meta.schema);
  return Y.encodeStateAsUpdate(doc);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createServiceRoleClient", () => {
  it("refuses to build a client without credentials", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() => createServiceRoleClient()).toThrow("Supabase service client not configured");
  });

  it("builds a client when both values are present", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
    expect(typeof createServiceRoleClient().from).toBe("function");
  });
});

describe("getYDocAuthorityEpoch", () => {
  it("defaults an untagged (pre-authority) document to epoch 1", () => {
    expect(getYDocAuthorityEpoch(new Y.Doc())).toBe(1);
  });

  it("reads a valid epoch", () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, authorityUpdate({ epoch: 7 }));
    expect(getYDocAuthorityEpoch(doc)).toBe(7);
  });

  it.each([0, -1, 1.5, "3", Number.MAX_SAFE_INTEGER + 2])("rejects the invalid epoch %j", (epoch) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, authorityUpdate({ epoch }));
    expect(() => getYDocAuthorityEpoch(doc)).toThrow("missing a valid collaboration authority epoch");
  });
});

describe("getActiveYDocAuthorityEpoch", () => {
  it("rejects a non-UUID page id before querying", async () => {
    const client = readClient({ data: null, error: null });
    const spy = vi.spyOn(client, "from");
    await expect(getActiveYDocAuthorityEpoch("not-a-uuid", client)).rejects.toThrow("Invalid pageId");
    expect(spy).not.toHaveBeenCalled();
  });

  it("returns the epoch of an active room", async () => {
    await expect(getActiveYDocAuthorityEpoch(PAGE, readClient({ data: { active: true, authority_epoch: 4 }, error: null }))).resolves.toBe(4);
  });

  it("returns null for an inactive or missing room without activating it", async () => {
    await expect(getActiveYDocAuthorityEpoch(PAGE, readClient({ data: { active: false, authority_epoch: 4 }, error: null }))).resolves.toBeNull();
    await expect(getActiveYDocAuthorityEpoch(PAGE, readClient({ data: null, error: null }))).resolves.toBeNull();
  });

  it("surfaces read failures and corrupt epochs", async () => {
    await expect(getActiveYDocAuthorityEpoch(PAGE, readClient({ data: null, error: { message: "boom" } }))).rejects.toThrow("Failed to read page_ydoc authority for " + PAGE + ": boom");
    await expect(getActiveYDocAuthorityEpoch(PAGE, readClient({ data: { active: true, authority_epoch: 0 }, error: null }))).rejects.toThrow("Invalid page_ydoc authority epoch");
    await expect(getActiveYDocAuthorityEpoch(PAGE, readClient({ data: { active: true, authority_epoch: 2.5 }, error: null }))).rejects.toThrow("Invalid page_ydoc authority epoch");
  });
});

describe("resolveSessionAuthority", () => {
  it("answers from the indexed columns when the room is active on the current schema", async () => {
    const client = readClient({ data: { active: true, authority_epoch: 9, schema_version: CURRENT_YDOC_SCHEMA_VERSION }, error: null });
    await expect(resolveSessionAuthority(PAGE, client)).resolves.toEqual({ authorityEpoch: 9, schemaVersion: CURRENT_YDOC_SCHEMA_VERSION });
  });

  it("rejects a corrupt epoch and a failed read", async () => {
    await expect(resolveSessionAuthority(PAGE, readClient({ data: { active: true, authority_epoch: -3, schema_version: CURRENT_YDOC_SCHEMA_VERSION }, error: null }))).rejects.toThrow("Invalid page_ydoc authority epoch");
    await expect(resolveSessionAuthority(PAGE, readClient({ data: null, error: { message: "down" } }))).rejects.toThrow("down");
    await expect(resolveSessionAuthority("nope", readClient({ data: null, error: null }))).rejects.toThrow("Invalid pageId");
  });
});

describe("persistYDoc fencing", () => {
  const ok = () => vi.fn<(name: string, args: Record<string, unknown>) => ReturnType<typeof abortableResult>>(abortableRpc(async () => ({ data: true, error: null })));

  it("rejects a non-UUID page id", async () => {
    await expect(persistYDoc("x", authorityUpdate({ epoch: 1, schema: CURRENT_YDOC_SCHEMA_VERSION }), 1, readClient({ data: null, error: null }))).rejects.toThrow("Invalid pageId");
  });

  it("refuses bytes whose embedded schema is not the database fence", async () => {
    const rpc = ok();
    await expect(persistYDoc(PAGE, authorityUpdate({ epoch: 1, schema: CURRENT_YDOC_SCHEMA_VERSION - 1 }), 1, readClient({ data: null, error: null }, rpc))).rejects.toThrow("schema metadata does not match");
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([0, "6", 2.5, -1])("refuses an invalid embedded schema version %j", async (schema) => {
    await expect(persistYDoc(PAGE, authorityUpdate({ epoch: 1, schema }), 1, readClient({ data: null, error: null }))).rejects.toThrow("invalid collaboration schema version");
  });

  it("refuses bytes whose embedded epoch differs from the fence", async () => {
    const rpc = ok();
    await expect(persistYDoc(PAGE, authorityUpdate({ epoch: 2, schema: CURRENT_YDOC_SCHEMA_VERSION }), 3, readClient({ data: null, error: null }, rpc))).rejects.toThrow("authority metadata does not match");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses bytes stamped by a newer server build", async () => {
    const rpc = ok();
    await expect(persistYDoc(PAGE, authorityUpdate({ epoch: 1, schema: CURRENT_YDOC_SCHEMA_VERSION + 1 }), 1, readClient({ data: null, error: null }, rpc))).rejects.toThrow("schema metadata does not match");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("writes a consistent document through the persist RPC", async () => {
    const rpc = ok();
    await persistYDoc(PAGE, authorityUpdate({ epoch: 5, schema: CURRENT_YDOC_SCHEMA_VERSION }), 5, readClient({ data: null, error: null }, rpc));
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]?.[0]).toBe("persist_page_ydoc");
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_page_id: PAGE, p_expected_authority_epoch: 5, p_schema_version: CURRENT_YDOC_SCHEMA_VERSION });
    expect((rpc.mock.calls[0]?.[1] as { p_ydoc: string }).p_ydoc.startsWith("\\x")).toBe(true);
  });

  it("surfaces an RPC error and a lost fence (false)", async () => {
    const update = authorityUpdate({ epoch: 5, schema: CURRENT_YDOC_SCHEMA_VERSION });
    await expect(persistYDoc(PAGE, update, 5, readClient({ data: null, error: null }, vi.fn(abortableRpc(async () => ({ data: null, error: { message: "db down" } })))))).rejects.toThrow("Failed to persist page_ydoc for " + PAGE + ": db down");
    await expect(persistYDoc(PAGE, update, 5, readClient({ data: null, error: null }, vi.fn(abortableRpc(async () => ({ data: false, error: null })))))).rejects.toThrow("authority changed");
  });
});
