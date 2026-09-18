// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  insertPageSnapshot,
  parseFullPageSnapshotContent,
  PAGE_SNAPSHOT_RETENTION_DAYS,
  PAGE_SNAPSHOT_MAX_PER_PAGE,
} from "../page-snapshot.js";
import { serializeFullPageExport } from "../page-adapter.js";

const PAGE_ID = "11111111-1111-1111-1111-111111111111";

/** A promise-like that also answers `.abortSignal()` (the PostgREST builder shape). */
function abortable<T>(result: T): PromiseLike<T> & { abortSignal: () => Promise<T> } {
  return Object.assign(Promise.resolve(result), { abortSignal: () => Promise.resolve(result) });
}

function makeClient(opts: {
  insertError?: { message: string } | null;
  /** Error returned by the age-based prune delete. */
  deleteError?: { message: string } | null;
  /** Rows the count-cap SELECT returns (newest N). Defaults to empty. */
  capRows?: Array<{ id: string }> | null;
  /** Error returned by the count-cap SELECT. */
  capReadError?: { message: string } | null;
  /** Error returned by the count-cap DELETE. */
  capDeleteError?: { message: string } | null;
} = {}) {
  const inserted: Array<Record<string, unknown>> = [];
  const pruned: Array<{ pageId: unknown; before: unknown }> = [];
  const capDeletes: Array<{ pageId: unknown; notIn: unknown }> = [];
  const from = vi.fn((table: string) => {
    expect(table).toBe("page_snapshots");
    return {
      insert: (row: Record<string, unknown>) => {
        inserted.push(row);
        return abortable({ error: opts.insertError ?? null });
      },
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: () => abortable({
              data: opts.capRows ?? [],
              error: opts.capReadError ?? null,
            }),
          }),
        }),
      }),
      delete: () => ({
        eq: (...eqArgs: unknown[]) => ({
          lt: (...ltArgs: unknown[]) => {
            pruned.push({ pageId: eqArgs[1], before: ltArgs[1] });
            return abortable({ error: opts.deleteError ?? null });
          },
          not: (...notArgs: unknown[]) => {
            capDeletes.push({ pageId: eqArgs[1], notIn: notArgs[2] });
            return abortable({ error: opts.capDeleteError ?? null });
          },
        }),
      }),
    };
  });
  const client = { from } as unknown as SupabaseClient;
  return { client, inserted, pruned, capDeletes };
}

describe("insertPageSnapshot", () => {
  it("inserts the snapshot row then prunes the retention window for the page", async () => {
    const { client, inserted, pruned } = makeClient();
    const signal = AbortSignal.timeout(5_000);

    await insertPageSnapshot(client, {
      pageId: PAGE_ID,
      createdBy: "user-1",
      version: 12,
      content: { id: PAGE_ID, sections: [] },
      publishedAt: "2026-09-18T00:00:00.000Z",
    }, signal);

    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      page_id: PAGE_ID,
      created_by: "user-1",
      version: 12,
      published_at: "2026-09-18T00:00:00.000Z",
    });
    // Prune targets this page with a ~30-day-old cutoff.
    expect(pruned).toHaveLength(1);
    expect(pruned[0]?.pageId).toBe(PAGE_ID);
    const cutoff = new Date(pruned[0]?.before as string).getTime();
    const expected = Date.now() - PAGE_SNAPSHOT_RETENTION_DAYS * 24 * 60 * 60 * 1000;
    expect(Math.abs(cutoff - expected)).toBeLessThan(60_000);
  });

  it("defaults created_by/version to null and published_at to now", async () => {
    const { client, inserted } = makeClient();
    await insertPageSnapshot(client, { pageId: PAGE_ID, content: {} });
    expect(inserted[0]).toMatchObject({ created_by: null, version: null });
    expect(typeof inserted[0]?.published_at).toBe("string");
  });

  it("throws when the insert fails (caller decides whether to swallow)", async () => {
    const { client } = makeClient({ insertError: { message: "boom" } });
    await expect(insertPageSnapshot(client, { pageId: PAGE_ID, content: {} }))
      .rejects.toThrow(/boom/);
  });

  it("returns success when the insert lands but the retention prune errors (best-effort)", async () => {
    const { client, inserted, pruned } = makeClient({ deleteError: { message: "prune boom" } });
    // The snapshot already landed, so a prune failure must NOT throw.
    await expect(insertPageSnapshot(client, { pageId: PAGE_ID, content: {} }))
      .resolves.toBeUndefined();
    expect(inserted).toHaveLength(1);
    expect(pruned).toHaveLength(1); // prune was attempted (and failed, swallowed)
  });

  it("caps the per-page snapshot count: deletes rows outside the newest N (best-effort)", async () => {
    const keepRows = Array.from({ length: PAGE_SNAPSHOT_MAX_PER_PAGE }, (_, i) => ({ id: `keep-${String(i)}` }));
    const { client, capDeletes } = makeClient({ capRows: keepRows });

    await insertPageSnapshot(client, { pageId: PAGE_ID, content: {} });

    expect(capDeletes).toHaveLength(1);
    expect(capDeletes[0]?.pageId).toBe(PAGE_ID);
    // Deletes everything for THIS page not in the newest-N id list (scoped per page).
    expect(capDeletes[0]?.notIn).toBe(`(${keepRows.map((r) => r.id).join(",")})`);
  });

  it("does not count-cap when fewer than N snapshots exist", async () => {
    const { client, capDeletes } = makeClient({ capRows: [{ id: "only-one" }] });
    await insertPageSnapshot(client, { pageId: PAGE_ID, content: {} });
    expect(capDeletes).toHaveLength(0);
  });

  it("returns success when the count-cap prune errors (best-effort)", async () => {
    const keepRows = Array.from({ length: PAGE_SNAPSHOT_MAX_PER_PAGE }, (_, i) => ({ id: `k${String(i)}` }));
    const { client } = makeClient({ capRows: keepRows, capDeleteError: { message: "cap boom" } });
    await expect(insertPageSnapshot(client, { pageId: PAGE_ID, content: {} }))
      .resolves.toBeUndefined();
  });
});

describe("parseFullPageSnapshotContent", () => {
  it("extracts the page + version from a full-page.json envelope", () => {
    const page = { id: PAGE_ID, version: 5, sections: [] };
    const json = serializeFullPageExport(page, []);
    expect(parseFullPageSnapshotContent(json)).toEqual({ content: page, version: 5 });
  });

  it("returns null for a non-full-page payload or malformed JSON", () => {
    expect(parseFullPageSnapshotContent("{ not json")).toBeNull();
    expect(parseFullPageSnapshotContent(JSON.stringify({ kind: "something-else", page: {} }))).toBeNull();
    expect(parseFullPageSnapshotContent(JSON.stringify({ kind: "full-page-v2" }))).toBeNull();
  });

  it("returns null version when the page has no numeric version", () => {
    const json = serializeFullPageExport({ id: PAGE_ID, sections: [] }, []);
    expect(parseFullPageSnapshotContent(json)).toEqual({ content: { id: PAGE_ID, sections: [] }, version: null });
  });
});
