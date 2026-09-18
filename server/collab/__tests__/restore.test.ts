// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

import type { SupabaseClient } from "@supabase/supabase-js";

import { restorePageFromSnapshot } from "../restore.js";
import type { RpcFullPage } from "../../shared/page-adapter.js";

const PAGE_ID = "11111111-1111-1111-1111-111111111111";
const SNAPSHOT_ID = "33333333-3333-3333-3333-333333333333";

/** A promise-like that also answers `.abortSignal()` (the PostgREST builder shape). */
function abortable<T>(result: T): PromiseLike<T> & { abortSignal: () => Promise<T> } {
  return Object.assign(Promise.resolve(result), { abortSignal: () => Promise.resolve(result) });
}

function dbSection(id: string, sort: number): RpcFullPage["sections"][number] {
  return {
    section: {
      id, page_id: PAGE_ID, type: "about", layout: "card", sort_order: sort, visible: true,
      label: id, description: null, bg_type: "default", bg_value: null, content: {}, design: {},
      created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z",
    },
    translations: [],
  };
}

/** The CURRENT normalized rows (baseline): sec-1 + sec-2 (v7). */
function makeBaseline(): RpcFullPage {
  return {
    page: {
      version: 7, id: PAGE_ID, owner_id: "owner-1", slug: "home", status: "published",
      default_locale: "en", hero_layout: "centered", hero_content: { title: "Home" },
      nav_mode: "menu", nav_links: [], social_links: [],
      created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z",
    },
    settings: { meta_title: null, meta_description: null, og_image_url: null, settings: {} },
    sections: [dbSection("sec-1", 0), dbSection("sec-2", 1)],
    translations: [],
    blog_posts: [],
  };
}

/** A stored snapshot's `content` (an app Page). Only sec-1 — so restore tombstones sec-2. */
function snapshotContent(): Record<string, unknown> {
  return {
    version: 4, id: PAGE_ID, slug: "home", status: "published", default_language: "en",
    hero_layout: "centered", title: "Home",
    sections: [
      { id: "sec-1", type: "about", layout: "card", sort_order: 0, show: true, label: "sec-1", content: {} },
    ],
    translations: {},
  };
}

interface ClientOpts {
  snapshotRow?: { content: unknown; page_id: string; version: number | null } | null;
  snapshotError?: { message: string } | null;
  baseline?: RpcFullPage | null;
  baselineError?: { message: string } | null;
  insertError?: { message: string } | null;
  saveResult?: unknown;
  saveError?: { code?: string; message: string } | null;
}

function makeClient(opts: ClientOpts) {
  const order: string[] = [];
  const inserts: Array<Record<string, unknown>> = [];

  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "get_full_page_service") {
      order.push("get_full_page_service");
      return {
        data: opts.baseline === undefined ? makeBaseline() : opts.baseline,
        error: opts.baselineError ?? null,
      };
    }
    if (name === "save_full_page_service") {
      order.push("save_full_page_service");
      return { data: opts.saveResult ?? 8, error: opts.saveError ?? null };
    }
    void args;
    return { data: null, error: null };
  });

  const from = vi.fn((table: string) => {
    if (table !== "page_snapshots") throw new Error(`unexpected table ${table}`);
    return {
      select: () => ({
        eq: () => ({
          abortSignal: () => ({
            maybeSingle: async () => {
              order.push("read-snapshot");
              return {
                data: opts.snapshotRow === undefined
                  ? { content: snapshotContent(), page_id: PAGE_ID, version: 4 }
                  : opts.snapshotRow,
                error: opts.snapshotError ?? null,
              };
            },
          }),
        }),
      }),
      insert: (row: Record<string, unknown>) => {
        order.push("insert-snapshot");
        inserts.push(row);
        return abortable({ error: opts.insertError ?? null });
      },
      delete: () => ({
        eq: () => ({ lt: () => abortable({ error: null }) }),
      }),
    };
  });

  const client = { rpc, from } as unknown as SupabaseClient;
  return { client, order, inserts, rpc };
}

describe("restorePageFromSnapshot", () => {
  it("auto-snapshots the current draft BEFORE overwriting, then restores", async () => {
    const { client, order, inserts } = makeClient({});

    const result = await restorePageFromSnapshot(PAGE_ID, SNAPSHOT_ID, client);

    expect(result).toEqual({ status: "restored", version: 8 });
    // Order: read snapshot → read baseline → auto-snapshot current → overwrite.
    expect(order).toEqual([
      "read-snapshot",
      "get_full_page_service",
      "insert-snapshot",
      "save_full_page_service",
    ]);
    // The auto-snapshot captured the CURRENT (baseline v7) content, not the target.
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({ page_id: PAGE_ID, version: 7 });
  });

  it("tombstones sections absent from the snapshot (deletion diff vs current rows)", async () => {
    const { client, rpc } = makeClient({});

    await restorePageFromSnapshot(PAGE_ID, SNAPSHOT_ID, client);

    const saveCall = rpc.mock.calls.find(([name]) => name === "save_full_page_service");
    const args = saveCall?.[1] as { p_deletions: { sections: string[] } };
    // Snapshot has only sec-1, baseline has sec-1 + sec-2 → sec-2 is tombstoned.
    expect(args.p_deletions.sections).toEqual(["sec-2"]);
  });

  it("aborts when the snapshot does not exist", async () => {
    const { client, rpc } = makeClient({ snapshotRow: null });
    const result = await restorePageFromSnapshot(PAGE_ID, SNAPSHOT_ID, client);
    expect(result).toEqual({ status: "aborted", reason: "snapshot-not-found" });
    expect(rpc).not.toHaveBeenCalledWith("save_full_page_service", expect.anything());
  });

  it("aborts when the snapshot belongs to another page", async () => {
    const { client } = makeClient({
      snapshotRow: { content: snapshotContent(), page_id: "99999999-9999-9999-9999-999999999999", version: 4 },
    });
    const result = await restorePageFromSnapshot(PAGE_ID, SNAPSHOT_ID, client);
    expect(result).toEqual({ status: "aborted", reason: "snapshot-not-found" });
  });

  it("returns load-failed when the baseline read errors", async () => {
    const { client } = makeClient({ baselineError: { message: "db down" } });
    const result = await restorePageFromSnapshot(PAGE_ID, SNAPSHOT_ID, client);
    expect(result).toEqual({ status: "error", reason: "load-failed", message: "db down" });
  });

  it("returns snapshot-failed and does NOT overwrite when the auto-snapshot insert fails", async () => {
    const { client, rpc } = makeClient({ insertError: { message: "insert boom" } });
    const result = await restorePageFromSnapshot(PAGE_ID, SNAPSHOT_ID, client);
    expect(result).toMatchObject({ status: "error", reason: "snapshot-failed" });
    expect(result).toHaveProperty("message", expect.stringContaining("insert boom"));
    expect(rpc).not.toHaveBeenCalledWith("save_full_page_service", expect.anything());
  });

  it("returns save-failed when the overwrite RPC errors", async () => {
    const { client } = makeClient({ saveError: { message: "save boom" } });
    const result = await restorePageFromSnapshot(PAGE_ID, SNAPSHOT_ID, client);
    expect(result).toEqual({ status: "error", reason: "save-failed", message: "save boom" });
  });
});
