// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import type * as Y from "yjs";

import type { SupabaseClient } from "@supabase/supabase-js";

import { projectYDocToNormalized } from "../projection.js";
import { pageToYDoc } from "../../shared/page-ydoc.js";
import type { RpcFullPage } from "../../shared/page-adapter.js";
import type {
  PageDbWrites,
  SerializePageFn,
} from "../../shared/save-full-page-payload.js";

const PAGE_ID = "11111111-1111-1111-1111-111111111111";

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
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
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
  });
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
    sections: [dbSection("sec-1", "about", 0), dbSection("sec-2", "info", 1)],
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
      appSection("sec-1", { label: "About (edited)" }),
      appSection("sec-3", { type: "info", sort_order: 1 }),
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
    expect(args.p_sections.map((s) => s.id)).toEqual(["sec-1", "sec-3"]);
    // Deletion diff = baseline sections not present in the doc.
    expect(args.p_deletions.sections).toEqual(["sec-2"]);
  });

  it("aborts (A-21) without writing when live doc sections serialize to none", async () => {
    const doc = makeDoc([appSection("sec-1")]);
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

  it("holds a quarantined doc section OUT of the payload and never tombstones it", async () => {
    // Baseline has sec-1 (normal) + sec-q (a normal row). The doc carries sec-q as a
    // quarantined opaque blob → it must be neither upserted nor deleted (preserved).
    const baseline: RpcFullPage = {
      ...makeBaseline(),
      sections: [dbSection("sec-1", "about", 0), dbSection("sec-q", "about", 1)],
    };
    const doc = makeDoc([
      appSection("sec-1"),
      appSection("sec-q", { __quarantined: true, __rawSection: { id: "sec-q" } }),
    ]);
    const { client, saveArgs } = makeClient({ fullPage: baseline });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result.status).toBe("written");
    const args = saveArgs[0]!;
    expect(args.p_sections.map((s) => s.id)).toEqual(["sec-1"]);
    // sec-q is held out AND excluded from the deletion set (its server row survives).
    expect(args.p_deletions.sections).not.toContain("sec-q");
    expect(args.p_deletions.sections).toEqual([]);
  });

  it("holds a non-enum doc section OUT of the payload (would 22P02) and never tombstones it", async () => {
    const baseline: RpcFullPage = {
      ...makeBaseline(),
      sections: [dbSection("sec-1", "about", 0), dbSection("bad", "about", 1)],
    };
    const doc = makeDoc([
      appSection("sec-1"),
      // Non-enum type + layout: save_full_page_v2 would 22P02 and roll back the save.
      appSection("bad", { type: "not-a-real-type", layout: "weird-layout", sort_order: 1 }),
    ]);
    const { client, saveArgs } = makeClient({ fullPage: baseline });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result.status).toBe("written");
    const args = saveArgs[0]!;
    expect(args.p_sections.map((s) => s.id)).toEqual(["sec-1"]);
    expect(args.p_deletions.sections).not.toContain("bad");
  });

  it("returns an error result (no throw) when get_full_page_service fails", async () => {
    const doc = makeDoc([appSection("sec-1")]);
    const { client, saveArgs } = makeClient({
      fullPage: null,
      fullPageError: { message: "rpc boom" },
    });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result).toEqual({ status: "error", reason: "load-failed", message: "rpc boom" });
    expect(saveArgs).toHaveLength(0);
  });

  it("returns an error result (no throw) when save_full_page_service rejects", async () => {
    const doc = makeDoc([appSection("sec-1")]);
    const { client } = makeClient({ saveError: { code: "42501", message: "not authorized" } });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result).toEqual({ status: "error", reason: "save-failed", message: "not authorized" });
  });

  it("aborts when the page no longer exists", async () => {
    const doc = makeDoc([appSection("sec-1")]);
    const { client, saveArgs } = makeClient({ fullPage: null });

    const result = await projectYDocToNormalized(PAGE_ID, doc, client);

    expect(result).toEqual({ status: "aborted", reason: "page-not-found" });
    expect(saveArgs).toHaveLength(0);
  });
});
