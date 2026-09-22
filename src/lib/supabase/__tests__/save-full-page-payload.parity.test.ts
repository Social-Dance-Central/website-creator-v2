import { describe, it, expect } from "vitest";

import {
  appPageToDbWrites as sharedAppPageToDbWrites,
  buildSaveFullPagePayload,
} from "@shared/save-full-page-payload";
import { appPageToDbWrites } from "@/lib/supabase/adapters";

/**
 * Digest-parity guard for C4a. The whole point of sharing the serializer is that
 * the server collab projection produces the EXACT `save_full_page_service` payload
 * the shared serializer produces. Here we build the payload two ways:
 *
 *  - "server" = the default (shared) serializer `buildSaveFullPagePayload(page, baseline)`
 *  - "client" = injecting the editor's own `appPageToDbWrites` (the mockable export)
 *
 * and assert they are deep-equal. If the client wrapper ever forks the shared
 * serializer (or the projection stops reusing it), this fails.
 */

// Production section ids are ALWAYS UUIDs (save_full_page_service casts
// `(section_data->>'id')::uuid`) — fixtures use real UUIDs so isSaveSafeDbSection
// (the id/sort_order/visible cast guard) doesn't hold them out for the wrong reason.
// Readable convention: 00000000-0000-4000-8000-00000000000N.
const UUID_1 = "00000000-0000-4000-8000-000000000001"; // sec-1
const UUID_2 = "00000000-0000-4000-8000-000000000002"; // sec-2 (baseline-only → tombstoned)
const UUID_3 = "00000000-0000-4000-8000-000000000003"; // sec-3
const UUID_BAD_ENUM = "00000000-0000-4000-8000-000000000004"; // formerly "bad": valid uuid, non-enum type/layout
const UUID_Q = "00000000-0000-4000-8000-000000000005"; // formerly "q1": quarantined
const UUID_GHOST = "00000000-0000-4000-8000-000000000006"; // orphan-translation target

// A fixture page exercising every branch: normal + quarantined + non-enum sections,
// hero/settings jsonb fields, and page/section translations.
const page = {
  version: 3,
  id: "p1",
  owner_id: "u1",
  slug: "home",
  status: "published",
  hero_layout: "centered",
  default_language: "en",
  social_links: [{ platform: "instagram", url: "https://ig/x" }],
  title: "Home",
  tagline: "Welcome",
  color_primary: "#abcdef",
  font_heading: "Inter",
  seo_title: "Home SEO",
  seo_description: "desc",
  sections: [
    { id: UUID_1, type: "about", layout: "card", sort_order: 0, show: true, label: "About", content: { body: "hi" }, title_alignment: "center" },
    { id: UUID_3, type: "info", layout: "full-width", sort_order: 1, show: true, label: "Info", background_type: "solid", background_color: "#111111", content: {} },
    // Non-enum (valid uuid, bad type/layout): held out of the payload (would 22P02).
    { id: UUID_BAD_ENUM, type: "not-a-real-type", layout: "weird", sort_order: 2, show: true, label: "Bad", content: {} },
    // Quarantined: held out of the payload (preserved server-side).
    { id: UUID_Q, type: "about", layout: "card", sort_order: 3, show: true, label: "Q", content: {}, __quarantined: true, __rawSection: { id: UUID_Q } },
  ],
  translations: {
    fr: { title: "Accueil", seo_title: "Accueil SEO", sections: { [UUID_1]: { label: "À propos", content: { body: "salut" } } } },
  },
};

// A baseline with an extra section + an extra locale, so the deletion diff is non-trivial.
const baseline = {
  ...page,
  sections: [
    { id: UUID_1, type: "about", layout: "card", sort_order: 0, show: true, label: "About", content: {} },
    { id: UUID_2, type: "info", layout: "card", sort_order: 1, show: true, label: "Gone", content: {} },
  ],
  translations: {
    fr: { title: "Accueil", sections: {} },
    es: { title: "Inicio", sections: { [UUID_1]: { label: "Acerca", content: {} } } },
  },
};

describe("buildSaveFullPagePayload digest-parity (client injected vs server default)", () => {
  it("produces the identical payload whether the client or the shared serializer is used", () => {
    const serverPayload = buildSaveFullPagePayload(page, baseline);
    const clientPayload = buildSaveFullPagePayload(page, baseline, (p) =>
      appPageToDbWrites(p as never),
    );

    expect(serverPayload).toEqual(clientPayload);
  });

  it("client appPageToDbWrites is the shared serializer (byte-identical output)", () => {
    expect(appPageToDbWrites(page as never)).toEqual(sharedAppPageToDbWrites(page));
  });

  it("holds non-enum + quarantined sections out of p_sections but never tombstones them", () => {
    const payload = buildSaveFullPagePayload(page, baseline);
    expect(payload.sections.map((s) => s.id)).toEqual([UUID_1, UUID_3]);
    // sec-2 is the only baseline section absent from the doc → tombstoned.
    expect(payload.deletions.sections).toEqual([UUID_2]);
    // The "es" locale is dropped in the new payload → tombstoned.
    expect(payload.deletions.pageTranslations).toEqual(["es"]);
    // Held-out ids surfaced for logging.
    expect(payload.enumHeldOutSections.map((s) => s.id)).toEqual([UUID_BAD_ENUM]);
    expect(payload.heldOutIds.has(UUID_BAD_ENUM)).toBe(true);
    expect(payload.heldOutIds.has(UUID_Q)).toBe(true);
    // Held out purely for the enum reason, not the save-safety (uuid/sort_order) one.
    expect(payload.saveUnsafeHeldOutSections.map((s) => s.id)).not.toContain(UUID_BAD_ENUM);
  });

  it("drops orphan section translations whose section is not live on the page", () => {
    // An override for a section that no longer exists (deleted / re-UUID'd) must NOT
    // be sent: save_full_page RAISEs 22023 on it and rolls back the whole save,
    // wedging the page in "Not saved — retrying" on every edit.
    const pageWithOrphan = {
      ...page,
      translations: {
        fr: {
          title: "Accueil",
          sections: {
            [UUID_1]: { label: "À propos", content: { body: "salut" } }, // live → kept
            [UUID_GHOST]: { label: "Fantôme", content: {} }, // orphan → dropped
          },
        },
      },
    };
    const payload = buildSaveFullPagePayload(pageWithOrphan, baseline);
    const ids = payload.translations.sections.map((t) => t.section_id);
    expect(ids).toContain(UUID_1);
    expect(ids).not.toContain(UUID_GHOST);
    // The shared and client serializers must agree on the drop, too.
    expect(sharedAppPageToDbWrites(pageWithOrphan).translations.sections).toEqual(
      appPageToDbWrites(pageWithOrphan as never).translations.sections,
    );
  });

  it("holds a section with a non-UUID id out of p_sections (would 22P02) but never tombstones it", () => {
    // Valid enum type/layout/bg_type, but a non-UUID id — the RPC's
    // `(section_data->>'id')::uuid` cast would raise 22P02 and roll back the whole
    // save. Must be rescued the same way a non-enum section is.
    const nonUuidIdPage = {
      ...page,
      sections: [
        ...page.sections,
        { id: "not-a-uuid", type: "about", layout: "card", sort_order: 4, show: true, label: "Legacy", content: {} },
      ],
    };
    const serverPayload = buildSaveFullPagePayload(nonUuidIdPage, baseline);
    const clientPayload = buildSaveFullPagePayload(nonUuidIdPage, baseline, (p) =>
      appPageToDbWrites(p as never),
    );
    expect(serverPayload).toEqual(clientPayload);

    for (const payload of [serverPayload, clientPayload]) {
      expect(payload.sections.map((s) => s.id)).not.toContain("not-a-uuid");
      expect(payload.saveUnsafeHeldOutSections.map((s) => s.id)).toEqual(["not-a-uuid"]);
      expect(payload.heldOutIds.has("not-a-uuid")).toBe(true);
      expect(payload.deletions.sections).not.toContain("not-a-uuid");
    }
  });

  it("holds a section with a non-integer sort_order out of p_sections (would 22P02) but never tombstones it", () => {
    // Valid enum type/layout/bg_type and a valid uuid id, but a non-integer
    // sort_order — the RPC's `(section_data->>'sort_order')::integer` cast would
    // raise 22P02 and roll back the whole save.
    const UUID_BAD_SORT = "00000000-0000-4000-8000-000000000007";
    const badSortOrderPage = {
      ...page,
      sections: [
        ...page.sections,
        { id: UUID_BAD_SORT, type: "about", layout: "card", sort_order: 1.5, show: true, label: "Fractional", content: {} },
      ],
    };
    const serverPayload = buildSaveFullPagePayload(badSortOrderPage, baseline);
    const clientPayload = buildSaveFullPagePayload(badSortOrderPage, baseline, (p) =>
      appPageToDbWrites(p as never),
    );
    expect(serverPayload).toEqual(clientPayload);

    for (const payload of [serverPayload, clientPayload]) {
      expect(payload.sections.map((s) => s.id)).not.toContain(UUID_BAD_SORT);
      expect(payload.saveUnsafeHeldOutSections.map((s) => s.id)).toEqual([UUID_BAD_SORT]);
      expect(payload.heldOutIds.has(UUID_BAD_SORT)).toBe(true);
      expect(payload.deletions.sections).not.toContain(UUID_BAD_SORT);
    }
  });

  it("drops translation overrides for held-out (non-enum AND non-UUID) sections but keeps a live section's override (H1)", () => {
    // Held-out sections stay in `page.sections` (only held OUT of p_sections), so
    // appPageToDbWrites' orphan filter keeps their overrides. But the RPC casts
    // `(v->>'section_id')::uuid` in its foreign-section guard (a non-UUID id RAISEs
    // 22P02) and requires a live p_sections target — so a held-out section's override
    // rolls back the WHOLE save. buildSaveFullPagePayload must drop those overrides
    // once the hold-out set is finalized, symmetrically with the p_sections hold-out.
    const NON_UUID_ID = "legacy-non-uuid"; // held out by isSaveSafeDbSection (would 22P02)
    const pageWithHeldOutOverrides = {
      ...page,
      sections: [
        ...page.sections, // includes UUID_1 (live) + UUID_BAD_ENUM (non-enum, held out)
        // Valid enum type/layout but a non-UUID id → held out by save-safety.
        { id: NON_UUID_ID, type: "about", layout: "card", sort_order: 5, show: true, label: "Legacy", content: {} },
      ],
      translations: {
        fr: {
          title: "Accueil",
          sections: {
            [UUID_1]: { label: "À propos", content: { body: "salut" } }, // live → kept
            [UUID_BAD_ENUM]: { label: "Mauvais", content: {} }, // non-enum held-out → dropped
            [NON_UUID_ID]: { label: "Hérité", content: {} }, // non-UUID held-out → dropped
          },
        },
      },
    };

    const serverPayload = buildSaveFullPagePayload(pageWithHeldOutOverrides, baseline);
    const clientPayload = buildSaveFullPagePayload(pageWithHeldOutOverrides, baseline, (p) =>
      appPageToDbWrites(p as never),
    );
    expect(serverPayload).toEqual(clientPayload);

    for (const payload of [serverPayload, clientPayload]) {
      const overrideIds = payload.translations.sections.map((t) => t.section_id);
      // The live section's override survives.
      expect(overrideIds).toContain(UUID_1);
      // Held-out sections' overrides are removed (would 22P02 / roll back the save).
      expect(overrideIds).not.toContain(UUID_BAD_ENUM);
      expect(overrideIds).not.toContain(NON_UUID_ID);
      // Both sections are confirmed held out of p_sections.
      expect(payload.heldOutIds.has(UUID_BAD_ENUM)).toBe(true);
      expect(payload.heldOutIds.has(NON_UUID_ID)).toBe(true);
      // A held-out override must never be tombstoned either.
      expect(
        payload.deletions.sectionTranslations.map((t) => t.section_id),
      ).not.toContain(NON_UUID_ID);
      expect(
        payload.deletions.sectionTranslations.map((t) => t.section_id),
      ).not.toContain(UUID_BAD_ENUM);
    }
  });
});
