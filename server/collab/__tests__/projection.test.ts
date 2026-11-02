// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import type * as Y from "yjs";

import type { SupabaseClient } from "@supabase/supabase-js";

import { projectYDocToNormalized } from "../projection.js";
import { abortableRpc } from "../../test/abortable-rpc.js";
import { pageToYDoc } from "../../shared/page-ydoc.js";
import type { RpcFullPage } from "../../shared/page-adapter.js";
import type {
  PageDbWrites,
  SerializePageFn,
} from "../../shared/save-full-page-payload.js";

const PAGE_ID = "11111111-1111-1111-1111-111111111111";

// Production section ids are ALWAYS UUIDs (save_full_page_service casts
// `(section_data->>'id')::uuid`) — fixtures use real UUIDs so isSaveSafeDbSection
// (the id/sort_order/visible cast guard) doesn't hold them out for the wrong reason.
const SEC_1 = "00000000-0000-4000-8000-000000000001"; // sec-1
const SEC_2 = "00000000-0000-4000-8000-000000000002"; // sec-2 (baseline-only → tombstoned)
const SEC_3 = "00000000-0000-4000-8000-000000000003"; // sec-3
const SEC_Q = "00000000-0000-4000-8000-000000000004"; // sec-q (quarantined)
const SEC_BAD = "00000000-0000-4000-8000-000000000005"; // "bad" (valid uuid, non-enum type/layout)

// ---------------------------------------------------------------------------
// Service-role client mock: dispatches the two RPCs the projection makes —
// `get_full_page_service` (baseline read) and `save_full_page_service` (the write).
// ---------------------------------------------------------------------------
type SaveArgs = {
  p_page_id: string;
  p_page: Record<string, unknown>;
  p_settings: Record<string, unknown>;
  p_sections: Array<{ id: string }>;
  p_translations: unknown;
  p_deletions: { sections: string[]; pageTranslations: unknown[]; sectionTranslations: unknown[] };
};

function makeClient(opts: {
  fullPage?: RpcFullPage | null;
  fullPageError?: { message: string } | null;
  saveResult?: unknown;
  saveError?: { code?: string; message: string } | null;
}): { client: SupabaseClient; rpc: ReturnType<typeof vi.fn>; saveArgs: SaveArgs[] } {
  const saveArgs: SaveArgs[] = [];
  const rpc = vi.fn(abortableRpc(async (name: string, args: Record<string, unknown>) => {
    if (name === "get_full_page_service") {
      return {
        data: opts.fullPage === undefined ? makeBaseline() : opts.fullPage,
        error: opts.fullPageError ?? null,
      };
    }
    if (name === "save_full_page_service") {
      saveArgs.push(args as unknown as SaveArgs);
      return { data: opts.saveResult ?? 12, error: opts.saveError ?? null };
    }
    return { data: null, error: null };
  }));
  const client = { rpc } as unknown as SupabaseClient;
  return { client, rpc, saveArgs };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** A DB section row (RpcFullPage.sections[n].section shape). */
function dbSection(id: string, type: string, sort: number): RpcFullPage["sections"][number] {
  return {
    section: {
      id,
      page_id: PAGE_ID,
      type,
      layout: "card",
      sort_order: sort,
      visible: true,
      label: id,
      description: null,
      bg_type: "default",
      bg_value: null,
      content: {},
      design: {},
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    },
    translations: [],
  };
}

/** The CURRENT normalized state (get_full_page_service payload): sec-1 + sec-2. */
function makeBaseline(): RpcFullPage {
  return {
    page: {
      version: 7,
      id: PAGE_ID,
      owner_id: "owner-1",
      slug: "home",
      status: "published",
      default_locale: "en",
      hero_layout: "centered",
      hero_content: { title: "Home" },
      nav_mode: "menu",
      nav_links: [],
      social_links: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    },
    settings: { meta_title: null, meta_description: null, og_image_url: null, settings: {} },
    sections: [dbSection(SEC_1, "about", 0), dbSection(SEC_2, "info", 1)],
    translations: [],
    blog_posts: [],
  };
}

/** An app-shape section (the shape yDocToPage produces / setPage receives). */
function appSection(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    type: "about",
    layout: "card",
    sort_order: 0,
    show: true,
    label: id,
    content: {},
    ...overrides,
  };
}

/** Build the authoritative Y.Doc from an app-page's sections. */
function makeDoc(sections: Array<Record<string, unknown>>): Y.Doc {
  return pageToYDoc({
    id: PAGE_ID,
    slug: "home",
    status: "published",
    hero_layout: "centered",
    default_language: "en",
    social_links: [],
    sections,
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("projectYDocToNormalized", () => {
  it("writes save_full_page_service (no p_expected_version), upserts doc sections, deletes baseline-not-in-doc", async () => {
    // Doc keeps sec-1 (edited), adds sec-3, drops sec-2 → sec-2 must be tombstoned.
    const doc = makeDoc([
      appSection(SEC_1, { label: "About (edited)" }),
      appSection(SEC_3, { type: "info", sort_order: 1 }),
    ]);
    const { client, rpc, saveArgs } = makeClient({});

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result).toEqual({ status: "written", version: 12 });
    expect(rpc).toHaveBeenCalledWith("get_full_page_service", { p_page_id: PAGE_ID });

    expect(saveArgs).toHaveLength(1);
    const args = saveArgs[0]!;
    expect(args.p_page_id).toBe(PAGE_ID);
    // Y.Doc is authoritative — no optimistic lock (service RPC takes no p_expected_version).
    expect(args).not.toHaveProperty("p_expected_version");
    // Upserts the doc's sections (order preserved).
    expect(args.p_sections.map((s) => s.id)).toEqual([SEC_1, SEC_3]);
    // Deletion diff = baseline sections not present in the doc.
    expect(args.p_deletions.sections).toEqual([SEC_2]);
  });

  it("aborts (A-21) without writing when live doc sections serialize to none", async () => {
    const doc = makeDoc([appSection(SEC_1)]);
    const { client, rpc, saveArgs } = makeClient({});

    // Inject a serializer that loses every section (simulates an upstream bug):
    // liveSectionCount>0 but serializedSectionCount===0 must ABORT, never wipe.
    const losingSerialize: SerializePageFn = () =>
      ({
        page: {},
        settings: {},
        sections: [],
        translations: { page: [], sections: [] },
      }) satisfies PageDbWrites;

    const result = await projectYDocToNormalized(PAGE_ID, doc, client, losingSerialize);

    expect(result).toEqual({ status: "aborted", reason: "empty-sections" });
    // The baseline was read, but NO save was issued — sections are never wiped.
    expect(rpc).toHaveBeenCalledWith("get_full_page_service", { p_page_id: PAGE_ID });
    expect(saveArgs).toHaveLength(0);
  });

  it("aborts (A-21) when a serializer MIS-MAPS a live section id (would tombstone it) even with an equal count", async () => {
    // The doc holds SEC_1; the baseline (DB) holds SEC_1. A serializer regression emits a
    // DIFFERENT id for the doc's section (same COUNT), so the deletion diff would tombstone
    // the still-live SEC_1. serializedSectionCount === liveSectionCount here, so ONLY the
    // wrongfulDeletionCount guard catches it — the old `serializedSectionCount === 0` check
    // would have let this wipe SEC_1.
    const doc = makeDoc([appSection(SEC_1)]);
    const baseline: RpcFullPage = { ...makeBaseline(), sections: [dbSection(SEC_1, "about", 0)] };
    const { client, saveArgs } = makeClient({ fullPage: baseline });

    const mkSec = (id: string): PageDbWrites["sections"][number] => ({
      id, type: "about", layout: "card", sort_order: 0, visible: true,
      label: "", description: null, bg_type: "default", bg_value: null, content: {}, design: {},
    });
    // buildSaveFullPagePayload serializes the DOC first, then the BASELINE. Corrupt only
    // the doc's id (SEC_1 → SEC_2); keep the count at 1 so the drop-count guard stays quiet.
    let call = 0;
    const misMapSerialize: SerializePageFn = () => {
      call += 1;
      return {
        page: {}, settings: {},
        sections: [mkSec(call === 1 ? SEC_2 : SEC_1)],
        translations: { page: [], sections: [] },
      } satisfies PageDbWrites;
    };

    const result = await projectYDocToNormalized(PAGE_ID, doc, client, misMapSerialize);

    expect(result).toEqual({ status: "aborted", reason: "empty-sections" });
    expect(saveArgs).toHaveLength(0);
  });

  it("holds a quarantined doc section OUT of the payload and never tombstones it", async () => {
    // Baseline has sec-1 (normal) + sec-q (a normal row). The doc carries sec-q as a
    // quarantined opaque blob → it must be neither upserted nor deleted (preserved).
    const baseline: RpcFullPage = {
      ...makeBaseline(),
      sections: [dbSection(SEC_1, "about", 0), dbSection(SEC_Q, "about", 1)],
    };
    const doc = makeDoc([
      appSection(SEC_1),
      appSection(SEC_Q, { __quarantined: true, __rawSection: { id: SEC_Q } }),
    ]);
    const { client, saveArgs } = makeClient({ fullPage: baseline });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result.status).toBe("written");
    const args = saveArgs[0]!;
    expect(args.p_sections.map((s) => s.id)).toEqual([SEC_1]);
    // sec-q is held out AND excluded from the deletion set (its server row survives).
    expect(args.p_deletions.sections).not.toContain(SEC_Q);
    expect(args.p_deletions.sections).toEqual([]);
  });

  it("holds a non-enum doc section OUT of the payload (would 22P02) and never tombstones it", async () => {
    const baseline: RpcFullPage = {
      ...makeBaseline(),
      sections: [dbSection(SEC_1, "about", 0), dbSection(SEC_BAD, "about", 1)],
    };
    const doc = makeDoc([
      appSection(SEC_1),
      // Non-enum type + layout: save_full_page_v2 would 22P02 and roll back the save.
      appSection(SEC_BAD, { type: "not-a-real-type", layout: "weird-layout", sort_order: 1 }),
    ]);
    const { client, saveArgs } = makeClient({ fullPage: baseline });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result.status).toBe("written");
    const args = saveArgs[0]!;
    expect(args.p_sections.map((s) => s.id)).toEqual([SEC_1]);
    expect(args.p_deletions.sections).not.toContain(SEC_BAD);
  });

  it("holds a save-unsafe doc section (non-UUID id) OUT of the payload and never tombstones it, while still writing good sections", async () => {
    // sec-1 (good) + a legacy non-UUID-id section that would raise 22P02 on the
    // RPC's `(section_data->>'id')::uuid` cast. Baseline has no such row (a fresh
    // legacy import), so this also exercises "held out, not in deletions, A-21 not
    // triggered because sec-1 still serializes".
    const baseline: RpcFullPage = {
      ...makeBaseline(),
      sections: [dbSection(SEC_1, "about", 0)],
    };
    const doc = makeDoc([
      appSection(SEC_1),
      appSection("not-a-uuid", { label: "Legacy" }),
    ]);
    const { client, saveArgs } = makeClient({ fullPage: baseline });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result.status).toBe("written");
    const args = saveArgs[0]!;
    expect(args.p_sections.map((s) => s.id)).toEqual([SEC_1]);
    expect(args.p_sections.map((s) => s.id)).not.toContain("not-a-uuid");
    expect(args.p_deletions.sections).not.toContain("not-a-uuid");
  });

  // NOTE: a non-integer sort_order can't reach isSaveSafeDbSection via this path —
  // yDocToPage (server/shared/page-ydoc.ts) already re-ranks EVERY section to an
  // integer sort_order as soon as any one of them is fractional (collaborative
  // ranks never cross the persistence boundary), so the "non-UUID id" case above is
  // the reachable save-unsafe scenario for the collab projection. The sort_order
  // guard is still exercised directly at the payload-builder level (see
  // save-full-page-payload.parity.test.ts), which is the layer that actually owns
  // that check.

  it("returns an error result (no throw) when get_full_page_service fails", async () => {
    const doc = makeDoc([appSection(SEC_1)]);
    const { client, saveArgs } = makeClient({
      fullPage: null,
      fullPageError: { message: "rpc boom" },
    });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result).toEqual({ status: "error", reason: "load-failed", message: "rpc boom" });
    expect(saveArgs).toHaveLength(0);
  });

  it("returns an error result (no throw) when save_full_page_service rejects", async () => {
    const doc = makeDoc([appSection(SEC_1)]);
    const { client } = makeClient({ saveError: { code: "42501", message: "not authorized" } });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result).toEqual({ status: "error", reason: "save-failed", message: "not authorized" });
  });

  it("aborts when the page no longer exists", async () => {
    const doc = makeDoc([appSection(SEC_1)]);
    const { client, saveArgs } = makeClient({ fullPage: null });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result).toEqual({ status: "aborted", reason: "page-not-found" });
    expect(saveArgs).toHaveLength(0);
  });
});
