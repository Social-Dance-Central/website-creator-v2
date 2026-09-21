/**
 * @file page-field-registry.test.ts
 * @description Parity guard between the Zod `pageSchema` and the page-field registries.
 *
 * `HERO_CONTENT_FIELDS` / `SETTINGS_JSONB_FIELDS` (server/shared/page-adapter.ts) are
 * hand-written string lists that drive BOTH halves of the page adapters. Nothing used
 * to check them against `pageSchema`, so adding a field to the schema + editor while
 * forgetting the registry produced a field that renders, saves nothing, and comes back
 * empty on reload — a silent data-loss bug this repo has already shipped twice (cta3/
 * cta4, and the hero scroll-indicator pair; see the comment in page-adapter.ts).
 *
 * The sibling `adapters.roundtrip.test.ts` proves every REGISTERED field survives
 * save → load. This test proves the registry is COMPLETE: every `pageSchema` key is
 * either registered or a known DB column / derived key handled explicitly by the
 * adapters, or explicitly transient recovery state.
 */
import { describe, it, expect } from "vitest";
import { pageSchema } from "@/schemas/page";
import { HERO_CONTENT_FIELDS, SETTINGS_JSONB_FIELDS } from "@shared/page-adapter";

/**
 * Page fields that deliberately live OUTSIDE the two jsonb registries because
 * adapters handle them by name, or queries.ts owns their revision/recovery lifecycle.
 * Keep this list small and trace every exception to its actual handling.
 */
const EXPLICITLY_HANDLED = new Set<string>([
  // Read-only identity, straight off the pages_v2 row (never written by the editor).
  "id",
  "owner_id",
  "created_at",
  "updated_at",
  // Read from pages_v2 by rpcResponseToAppPage; the version is a pages_v2 column
  // the writer (save_full_page_service) bumps, never settings JSON.
  "version",
  // Dedicated pages_v2 columns written by appPageToDbWrites().page.
  "slug",
  "status",
  "hero_layout",
  "social_links",
  // Dedicated pages_v2 column, renamed across the boundary (default_language ↔ default_locale).
  "default_language",
  // Dedicated page_settings columns, renamed across the boundary
  // (seo_title ↔ meta_title, seo_description ↔ meta_description, seo_image ↔ og_image_url).
  "seo_title",
  "seo_description",
  "seo_image",
  // Own tables, packed/unpacked by their own adapters.
  "sections",
  "translations",
  // Admin-guarded dedicated pages_v2 column, read/written directly by the shared
  // adapter (server/shared/page-adapter.ts) — intentionally kept OUT of
  // SETTINGS_JSONB_FIELDS so the projection can't re-mirror it into settings jsonb
  // (the legacy duplicate retired in #506).
  "github_repo_name",
]);

const REGISTERED = new Set<string>([...HERO_CONTENT_FIELDS, ...SETTINGS_JSONB_FIELDS]);

describe("page field registry parity", () => {
  it("registers or explicitly handles every pageSchema field", () => {
    const unaccounted = Object.keys(pageSchema.shape).filter(
      (key) => !REGISTERED.has(key) && !EXPLICITLY_HANDLED.has(key),
    );

    expect(
      unaccounted,
      `pageSchema field(s) [${unaccounted.join(", ")}] are missing from HERO_CONTENT_FIELDS / ` +
        `SETTINGS_JSONB_FIELDS (server/shared/page-adapter.ts). Unregistered fields are NEVER ` +
        `persisted: the editor accepts them, the save drops them, and the reload blanks them. ` +
        `Add each to the correct registry — or, for a dedicated column or transient recovery ` +
        `field, to EXPLICITLY_HANDLED in this test with a comment saying where it is handled.`,
    ).toEqual([]);
  });

  it("does not register fields that pageSchema no longer declares", () => {
    const schemaKeys = new Set(Object.keys(pageSchema.shape));
    const orphans = [...REGISTERED].filter((key) => !schemaKeys.has(key));

    expect(
      orphans,
      `Registry field(s) [${orphans.join(", ")}] are not in pageSchema — they are packed into ` +
        `jsonb on save but Zod strips them on load. Remove them from the registry or restore ` +
        `them to src/schemas/page.ts.`,
    ).toEqual([]);
  });

  it("keeps the two registries disjoint", () => {
    const overlap = HERO_CONTENT_FIELDS.filter((f) =>
      (SETTINGS_JSONB_FIELDS as readonly string[]).includes(f),
    );
    expect(overlap).toEqual([]);
  });
});
