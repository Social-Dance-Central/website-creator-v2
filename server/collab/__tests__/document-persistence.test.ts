// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import * as Y from "yjs";

import type { SupabaseClient } from "@supabase/supabase-js";

// Server tests use relative imports — the server tsconfig has no `@`/`@shared`
// path aliases (those are client-only), and a server test must not import client
// (`src/`) code. Digest-parity is asserted at the Page level via the shared
// materialization round-trip, which is strictly stronger than an appPageToDbWrites
// comparison (Page identity ⇒ serialization identity) and needs no client module.
import { rpcResponseToAppPage, type RpcFullPage } from "../../shared/page-adapter.js";
import { pageToYDoc, yDocToPage } from "../../shared/page-ydoc.js";

import { loadOrHydrateYDoc, persistYDoc, resolveSessionAuthority } from "../document-persistence.js";
import { abortableRpc } from "../../test/abortable-rpc.js";

// ---------------------------------------------------------------------------
// Stateful Supabase service-role mock
//
// A tiny in-memory `page_ydoc` table so the persistence layer's real bytea
// encode/decode round-trips end to end. Supports the exact chains the module
// issues: `.from(t).select("ydoc").eq("page_id", id).maybeSingle()/.single()`,
// `.from(t).upsert(row, opts)` (awaited directly), and `.rpc(fn, args)`.
// ---------------------------------------------------------------------------

interface YDocRow {
  page_id: string;
  ydoc: unknown;
  active: boolean;
  authority_epoch: number;
  schema_version: number;
  updated_at?: string;
}

function makeStatefulClient(opts: {
  rpcResult?: { data: unknown; error: { message: string } | null };
  beforeFirstSchemaMigration?: (rows: Map<string, YDocRow>) => void;
  rejectSchemaMigrations?: boolean;
}): { client: SupabaseClient; rpc: ReturnType<typeof vi.fn>; rows: Map<string, YDocRow> } {
  const rows = new Map<string, YDocRow>();
  let schemaMigrationCalls = 0;

  const rpc = vi.fn(abortableRpc(async (name: string, args?: Record<string, unknown>) => {
    if (name === "activate_page_collaboration") {
      const pageId = String(args?.p_page_id);
      const current = rows.get(pageId);
      if (current?.active) return { data: current.authority_epoch, error: null };
      const nextEpoch = (current?.authority_epoch ?? 0) + 1;
      rows.set(pageId, {
        page_id: pageId,
        ydoc: args?.p_ydoc,
        active: true,
        authority_epoch: nextEpoch,
        schema_version: Number(args?.p_schema_version),
      });
      return { data: nextEpoch, error: null };
    }
    if (name === "persist_page_ydoc") {
      const row = rows.get(String(args?.p_page_id));
      const matches = row?.active
        && row.authority_epoch === args?.p_expected_authority_epoch
        && row.schema_version === args?.p_schema_version;
      if (matches && row) row.ydoc = args?.p_ydoc;
      return { data: Boolean(matches), error: null };
    }
    if (name === "migrate_page_ydoc_schema") {
      schemaMigrationCalls += 1;
      if (schemaMigrationCalls === 1) opts.beforeFirstSchemaMigration?.(rows);
      if (opts.rejectSchemaMigrations) return { data: false, error: null };
      const row = rows.get(String(args?.p_page_id));
      const matches = row?.active
        && row.ydoc === args?.p_expected_ydoc
        && row.authority_epoch === args?.p_expected_authority_epoch
        && row.schema_version === args?.p_expected_schema_version;
      if (matches && row) {
        row.ydoc = args?.p_migrated_ydoc;
        row.authority_epoch = Number(args?.p_next_authority_epoch);
        row.schema_version = Number(args?.p_next_schema_version);
      }
      return { data: Boolean(matches), error: null };
    }
    return opts.rpcResult ?? { data: null, error: null };
  }));

  function tableBuilder() {
    const filters = new Map<string, unknown>();
    let pendingUpsert: { value: YDocRow; opts?: { ignoreDuplicates?: boolean } } | undefined;
    let pendingUpdate: Partial<YDocRow> | undefined;

    const matches = (row: YDocRow): boolean => [...filters].every(([key, value]) =>
      row[key as keyof YDocRow] === value,
    );
    const filteredRow = (): YDocRow | undefined => [...rows.values()].find(matches);
    const applyUpdate = (): YDocRow | undefined => {
      const row = filteredRow();
      if (row && pendingUpdate) Object.assign(row, pendingUpdate);
      pendingUpdate = undefined;
      return row;
    };

    const builder = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        filters.set(col, val);
        return builder;
      },
      abortSignal: () => builder,
      maybeSingle: async () => {
        const row = pendingUpdate ? applyUpdate() : filteredRow();
        return { data: row ?? null, error: null };
      },
      single: async () => {
        const row = pendingUpdate ? applyUpdate() : filteredRow();
        return row
          ? { data: row, error: null }
          : { data: null, error: { message: "no row" } };
      },
      upsert: (value: YDocRow, upsertOpts?: { ignoreDuplicates?: boolean }) => {
        pendingUpsert = { value, opts: upsertOpts };
        return builder;
      },
      update: (value: Partial<YDocRow>) => {
        pendingUpdate = value;
        return builder;
      },
      // Awaiting the builder resolves a pending upsert (INSERT/UPSERT path).
      then: (onFulfilled: (v: { error: null }) => unknown) => {
        if (pendingUpsert) {
          const { value, opts: uo } = pendingUpsert;
          const exists = rows.has(value.page_id);
          // ignoreDuplicates === ON CONFLICT DO NOTHING.
          if (!(exists && uo?.ignoreDuplicates)) {
            rows.set(value.page_id, { ...value });
          }
          pendingUpsert = undefined;
        }
        if (pendingUpdate) applyUpdate();
        return Promise.resolve({ error: null }).then(onFulfilled);
      },
    };
    return builder;
  }

  const client = {
    from: vi.fn(() => tableBuilder()),
    rpc,
  } as unknown as SupabaseClient;

  return { client, rpc, rows };
}

// ---------------------------------------------------------------------------
// Fixture: a normalized `get_full_page_service` payload (RpcFullPage shape).
// ---------------------------------------------------------------------------

const PAGE_ID = "11111111-1111-1111-1111-111111111111";

function makeRpcFullPage(): RpcFullPage {
  return {
    page: {
      version: 4,
      id: PAGE_ID,
      owner_id: "owner-1",
      slug: "home",
      status: "published",
      default_locale: "en",
      hero_layout: "centered",
      hero_content: {
        title: "Home",
        tagline: "Welcome",
        show_hero_scroll_indicator: true,
        hero_title_color: "#112233",
      },
      nav_mode: "menu",
      nav_links: [],
      social_links: [{ platform: "instagram", url: "https://ig/x" }],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    },
    settings: {
      meta_title: "Home SEO",
      meta_description: "desc",
      og_image_url: "https://img/og",
      settings: {
        color_primary: "#abcdef",
        font_heading: "Inter",
        enabled_languages: ["en", "es"],
        robots_index: true,
      },
    },
    sections: [
      {
        section: {
          id: "sec-1",
          page_id: PAGE_ID,
          type: "about",
          layout: "card",
          sort_order: 0,
          visible: true,
          label: "About",
          description: "About us",
          bg_type: "solid",
          bg_value: "#000000",
          content: { heading: "About", body: "Text", nested: { z: 1, a: 2 } },
          design: { title_alignment: "center", show_title: true },
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
        },
        translations: [],
      },
      {
        section: {
          id: "sec-2",
          page_id: PAGE_ID,
          type: "image",
          layout: "full-width",
          sort_order: 1,
          visible: false,
          label: "Image",
          bg_type: "default",
          bg_value: null,
          content: { url: "https://img/1", altText: "alt" },
          design: {},
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
        },
        translations: [],
      },
    ],
    translations: [],
    blog_posts: [],
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("loadOrHydrateYDoc: hydration path (digest parity through persistence)", () => {
  it("hydrates a fresh page and round-trips to an identical Page", async () => {
    const fixture = makeRpcFullPage();
    const { client, rpc } = makeStatefulClient({
      rpcResult: { data: fixture, error: null },
    });

    const bytes = await loadOrHydrateYDoc(PAGE_ID, client);

    // The bytes decode into a Y.Doc that materializes back to the SAME Page the
    // shared read adapter produced (blog_posts stripped, as the module does).
    const doc = new Y.Doc();
    Y.applyUpdate(doc, bytes);
    const materialized = yDocToPage(doc);

    const expectedAppPage = rpcResponseToAppPage({
      ...fixture,
      blog_posts: [],
    });

    const { social_links: expectedSocial, ...expectedRest } = expectedAppPage;
    const { social_links: materializedSocial, ...materializedRest } = materialized;
    expect(materializedRest).toEqual(JSON.parse(JSON.stringify(expectedRest)));
    expect(materializedSocial).toEqual(
      (expectedSocial as Array<Record<string, unknown>> | undefined)
        ?.map((link) => ({ ...link, id: expect.any(String) })),
    );
    // Hydration reads the normalized snapshot, then establishes authority with
    // the version-fenced activation RPC.
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith("get_full_page_service", { p_page_id: PAGE_ID });
    expect(rpc).toHaveBeenCalledWith("activate_page_collaboration", {
      p_page_id: PAGE_ID,
      p_ydoc: expect.stringMatching(/^\\x/),
      p_expected_page_version: 4,
      p_expected_authority_epoch: null,
      p_schema_version: 6,
    });
  });
});

describe("resolveSessionAuthority", () => {
  it("returns the column generation on the warm path without loading/decoding the doc", async () => {
    const { client, rpc, rows } = makeStatefulClient({});
    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      // Deliberately NOT a decodable Y.Doc: the warm path must never decode it.
      ydoc: "\\xdeadbeef",
      active: true,
      authority_epoch: 3,
      schema_version: 6,
    });

    const result = await resolveSessionAuthority(PAGE_ID, client);

    expect(result).toEqual({ authorityEpoch: 3, schemaVersion: 6 });
    // No hydration/migration RPCs — a single indexed column read.
    expect(rpc).not.toHaveBeenCalled();
  });

  it("hydrates + activates a cold page, then reports its fresh generation", async () => {
    const fixture = makeRpcFullPage();
    const { client, rpc } = makeStatefulClient({
      rpcResult: { data: fixture, error: null },
    });

    const result = await resolveSessionAuthority(PAGE_ID, client);

    expect(result).toEqual({ authorityEpoch: 1, schemaVersion: 6 });
    expect(rpc).toHaveBeenCalledWith("get_full_page_service", { p_page_id: PAGE_ID });
    expect(rpc).toHaveBeenCalledWith("activate_page_collaboration", expect.objectContaining({
      p_page_id: PAGE_ID,
    }));
  });

  it("migrates a stale-schema active row and returns the bumped generation", async () => {
    const fixture = makeRpcFullPage();
    const appPage = rpcResponseToAppPage({ ...fixture, blog_posts: [] });
    const legacyDoc = pageToYDoc(appPage);
    legacyDoc.getMap("__collab_authority").set("schema_version", 5);
    const legacyUpdate = Y.encodeStateAsUpdate(legacyDoc);
    const { client, rows } = makeStatefulClient({});
    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      ydoc: `\\x${Buffer.from(legacyUpdate).toString("hex")}`,
      active: true,
      authority_epoch: 1,
      schema_version: 5,
    });

    const result = await resolveSessionAuthority(PAGE_ID, client);

    expect(result).toEqual({ authorityEpoch: 2, schemaVersion: 6 });
    expect(rows.get(PAGE_ID)?.schema_version).toBe(6);
    expect(rows.get(PAGE_ID)?.authority_epoch).toBe(2);
  });
});

describe("loadOrHydrateYDoc: idempotence", () => {
  it("returns the SAME persisted bytes on a second call without re-hydrating", async () => {
    const fixture = makeRpcFullPage();
    const { client, rpc } = makeStatefulClient({
      rpcResult: { data: fixture, error: null },
    });

    const first = await loadOrHydrateYDoc(PAGE_ID, client);
    const second = await loadOrHydrateYDoc(PAGE_ID, client);

    expect(second).toEqual(first);
    // Only the FIRST open hydrated; the second read the existing row.
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.filter(([name]) => name === "get_full_page_service")).toHaveLength(1);
  });

  it("rejects a schema migration if collaboration authority changes before its guarded write", async () => {
    const fixture = makeRpcFullPage();
    const appPage = rpcResponseToAppPage({ ...fixture, blog_posts: [] });
    const legacyDoc = pageToYDoc(appPage);
    legacyDoc.getMap("__collab_authority").delete("schema_version");
    const legacyUpdate = Y.encodeStateAsUpdate(legacyDoc);
    const { client, rows } = makeStatefulClient({ rejectSchemaMigrations: true });
    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      ydoc: `\\x${Buffer.from(legacyUpdate).toString("hex")}`,
      active: true,
      authority_epoch: 1,
      schema_version: 5,
    });

    await expect(loadOrHydrateYDoc(PAGE_ID, client)).rejects.toThrow(
      "refusing stale Y.Doc migration",
    );
  });

  it("advances the authority generation when rebuilding an old schema lineage", async () => {
    const fixture = makeRpcFullPage();
    const appPage = rpcResponseToAppPage({ ...fixture, blog_posts: [] });
    const legacyDoc = pageToYDoc(appPage);
    legacyDoc.getMap("__collab_authority").set("epoch", 3);
    legacyDoc.getMap("__collab_authority").set("schema_version", 4);
    const { client, rows } = makeStatefulClient({});
    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      ydoc: `\\x${Buffer.from(Y.encodeStateAsUpdate(legacyDoc)).toString("hex")}`,
      active: true,
      authority_epoch: 3,
      schema_version: 4,
    });

    const migratedBytes = await loadOrHydrateYDoc(PAGE_ID, client);
    const migrated = new Y.Doc();
    Y.applyUpdate(migrated, migratedBytes);

    expect(rows.get(PAGE_ID)?.authority_epoch).toBe(4);
    expect(migrated.getMap("__collab_authority").get("epoch")).toBe(4);
    expect(migrated.getMap("__collab_authority").get("schema_version")).toBe(6);
  });

  it("rewrites a stored v5 document with stable translated-item IDs", async () => {
    const fixture = makeRpcFullPage();
    const appPage = rpcResponseToAppPage({ ...fixture, blog_posts: [] });
    appPage.translations = {
      es: {
        sections: {
          "sec-1": {
            content: { items: [{ title: "Elemento traducido" }] },
          },
        },
      },
    };
    const v5Doc = pageToYDoc(appPage);
    v5Doc.getMap("__collab_authority").set("epoch", 7);
    v5Doc.getMap("__collab_authority").set("schema_version", 5);
    const { client, rows } = makeStatefulClient({});
    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      ydoc: `\\x${Buffer.from(Y.encodeStateAsUpdate(v5Doc)).toString("hex")}`,
      active: true,
      authority_epoch: 7,
      schema_version: 5,
    });

    const migratedBytes = await loadOrHydrateYDoc(PAGE_ID, client);
    const migrated = new Y.Doc();
    Y.applyUpdate(migrated, migratedBytes);
    const translatedItems = (
      yDocToPage(migrated).translations as Record<string, {
        sections: Record<string, { content: { items: Array<Record<string, unknown>> } }>;
      }>
    ).es?.sections["sec-1"]?.content.items;

    expect(translatedItems).toEqual([
      { id: expect.any(String), title: "Elemento traducido" },
    ]);
    expect(migrated.getMap("__collab_authority").get("epoch")).toBe(8);
    expect(migrated.getMap("__collab_authority").get("schema_version")).toBe(6);
    expect(rows.get(PAGE_ID)?.authority_epoch).toBe(8);
    expect(rows.get(PAGE_ID)?.schema_version).toBe(6);
    // A second load proves the repaired bytes were durably written and are no
    // longer migrated again.
    expect(await loadOrHydrateYDoc(PAGE_ID, client)).toEqual(migratedBytes);
    expect(rows.get(PAGE_ID)?.authority_epoch).toBe(8);
  });

  it("fails closed without rewriting a document from a newer schema", async () => {
    const futureDoc = pageToYDoc(
      rpcResponseToAppPage({ ...makeRpcFullPage(), blog_posts: [] }),
    );
    futureDoc.getMap("__collab_authority").set("epoch", 9);
    futureDoc.getMap("__collab_authority").set("schema_version", 7);
    const futureBytes = `\\x${Buffer.from(Y.encodeStateAsUpdate(futureDoc)).toString("hex")}`;
    const { client, rpc, rows } = makeStatefulClient({});
    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      ydoc: futureBytes,
      active: true,
      authority_epoch: 9,
      schema_version: 7,
    });

    await expect(loadOrHydrateYDoc(PAGE_ID, client)).rejects.toThrow(
      "newer than this server supports",
    );

    expect(rows.get(PAGE_ID)).toMatchObject({
      ydoc: futureBytes,
      authority_epoch: 9,
      schema_version: 7,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("re-reads after a same-epoch persist wins the migration CAS", async () => {
    const appPage = rpcResponseToAppPage({ ...makeRpcFullPage(), blog_posts: [] });
    const staleDoc = pageToYDoc(appPage);
    staleDoc.getMap("__collab_authority").set("epoch", 7);
    staleDoc.getMap("__collab_authority").set("schema_version", 5);
    const newerDoc = pageToYDoc({ ...appPage, title: "Same-epoch edit won" });
    newerDoc.getMap("__collab_authority").set("epoch", 7);
    newerDoc.getMap("__collab_authority").set("schema_version", 5);
    const { client, rows } = makeStatefulClient({
      beforeFirstSchemaMigration: (liveRows) => {
        liveRows.get(PAGE_ID)!.ydoc = `\\x${Buffer.from(
          Y.encodeStateAsUpdate(newerDoc),
        ).toString("hex")}`;
      },
    });
    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      ydoc: `\\x${Buffer.from(Y.encodeStateAsUpdate(staleDoc)).toString("hex")}`,
      active: true,
      authority_epoch: 7,
      schema_version: 5,
    });

    const migratedBytes = await loadOrHydrateYDoc(PAGE_ID, client);
    const migrated = new Y.Doc();
    Y.applyUpdate(migrated, migratedBytes);

    expect(yDocToPage(migrated).title).toBe("Same-epoch edit won");
    expect(rows.get(PAGE_ID)).toMatchObject({
      authority_epoch: 8,
      schema_version: 6,
    });
  });
});

describe("persistYDoc → loadOrHydrateYDoc", () => {
  it("returns exactly the persisted bytes and never hydrates", async () => {
    const { client, rpc, rows } = makeStatefulClient({
      // No RPC result — proves the load path never falls through to hydration.
      rpcResult: { data: null, error: null },
    });

    const doc = pageToYDoc(rpcResponseToAppPage({ ...makeRpcFullPage(), blog_posts: [] }));
    doc.getMap("meta").set("title", "Persisted");
    doc.getMap("__collab_authority").set("epoch", 1);
    doc.getMap("__collab_authority").set("schema_version", 6);
    const update = Y.encodeStateAsUpdate(doc);

    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      ydoc: "\\x",
      active: true,
      authority_epoch: 1,
      schema_version: 6,
    });
    await persistYDoc(PAGE_ID, update, 1, client);
    const loaded = await loadOrHydrateYDoc(PAGE_ID, client);

    const loadedDoc = new Y.Doc();
    Y.applyUpdate(loadedDoc, loaded);
    expect(loadedDoc.getMap("meta").get("title")).toBe("Persisted");
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("persist_page_ydoc", expect.objectContaining({
      p_page_id: PAGE_ID,
      p_expected_authority_epoch: 1,
      p_schema_version: 6,
    }));
  });

  it("refuses a stale process after the page authority epoch changes", async () => {
    const { client, rows } = makeStatefulClient({});
    rows.set(PAGE_ID, {
      page_id: PAGE_ID,
      ydoc: "\\x",
      active: true,
      authority_epoch: 2,
      schema_version: 6,
    });
    const doc = new Y.Doc();
    doc.getMap("meta").set("id", PAGE_ID);
    doc.getMap("__collab_authority").set("epoch", 1);
    doc.getMap("__collab_authority").set("schema_version", 6);

    await expect(
      persistYDoc(PAGE_ID, Y.encodeStateAsUpdate(doc), 1, client),
    ).rejects.toThrow("authority changed");
  });
});
