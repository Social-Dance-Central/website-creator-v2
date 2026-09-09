/**
 * @file adapters.roundtrip.test.ts
 * @description Registry-keyed round-trip guard for the page adapters.
 *
 * The flat `Page` fields that live in the `hero_content` / `page_settings.settings`
 * jsonb are enumerated ONCE in the shared registries `HERO_CONTENT_FIELDS` and
 * `SETTINGS_JSONB_FIELDS` (server/shared/page-adapter.ts). The write side
 * (`appPageToDbWrites`) packs them in and the read side (`rpcResponseToAppPage`)
 * unpacks them out; both drive off those same registries. This test builds a page
 * with a unique sentinel value for every registry field, runs it through the true
 * save → (reconstructed DB rows) → load cycle, and asserts every field survives —
 * catching the exact class of data-loss bug this repo has hit repeatedly (cta3/cta4,
 * and the hero scroll-indicator fields that were written but never read back).
 */
import { describe, it, expect } from "vitest";
import { appPageToDbWrites, rpcResponseToAppPage } from "@/lib/supabase/adapters";
import type { RpcFullPage } from "@/lib/supabase/adapters";
import { HERO_CONTENT_FIELDS, SETTINGS_JSONB_FIELDS } from "@shared/page-adapter";
import type { Page } from "@/types";

const REGISTRY_FIELDS = [...HERO_CONTENT_FIELDS, ...SETTINGS_JSONB_FIELDS];

/** A page with a unique sentinel for every registry field (values are copied
 *  verbatim by the adapters, so the sentinel type is irrelevant to the round-trip). */
function buildFullyPopulatedPage(): Page {
  const p: Record<string, unknown> = {
    id: "page-1",
    owner_id: "owner-1",
    slug: "test-slug",
    status: "draft",
    default_language: "en",
    hero_layout: "centered",
    social_links: [],
    sections: [],
  };
  for (const f of REGISTRY_FIELDS) p[f] = `val::${f}`;
  return p as Page;
}

/** Reconstruct the `get_full_page` RPC shape from the decomposed save writes,
 *  exactly as the DB would return them — so we exercise the real save→load cycle. */
function writesToRpc(writes: ReturnType<typeof appPageToDbWrites>): RpcFullPage {
  return {
    page: {
      id: "page-1",
      owner_id: "owner-1",
      slug: writes.page.slug,
      status: writes.page.status,
      default_locale: writes.page.default_locale,
      hero_layout: writes.page.hero_layout,
      hero_content: writes.page.hero_content,
      nav_mode: "",
      nav_links: [],
      social_links: writes.page.social_links ?? [],
      // Admin-guarded column; the editor wrapper prefers it over the jsonb value.
      github_repo_name: writes.page.github_repo_name,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    settings: {
      meta_title: writes.settings.meta_title,
      meta_description: writes.settings.meta_description,
      og_image_url: writes.settings.og_image_url,
      favicon_url: writes.settings.favicon_url,
      settings: writes.settings.settings,
    },
    sections: [],
    translations: [],
    blog_posts: [],
  } as unknown as RpcFullPage;
}

describe("page adapter round-trip: every registry field survives save → load", () => {
  const original = buildFullyPopulatedPage();
  const roundTripped = rpcResponseToAppPage(
    writesToRpc(appPageToDbWrites(original)),
  ) as unknown as Record<string, unknown>;

  it.each([...REGISTRY_FIELDS])("round-trips %s", (field) => {
    expect(roundTripped[field]).toBe(`val::${field}`);
  });
});
