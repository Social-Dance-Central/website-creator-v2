import { describe, it, expect } from "vitest";

import {
  appPageToDbWrites as sharedAppPageToDbWrites,
  buildSaveFullPagePayload,
} from "@shared/save-full-page-payload";
import { appPageToDbWrites } from "@/lib/supabase/adapters";

/**
 * Digest-parity guard for C4a. The whole point of sharing the serializer is that
 * the server collab projection produces the EXACT `save_full_page_v2` payload the
 * editor client's `savePage` produces. Here we build the payload two ways:
 *
 *  - "server" = the default (shared) serializer `buildSaveFullPagePayload(page, baseline)`
 *  - "client" = injecting the editor's own `appPageToDbWrites` (the mockable export)
 *
 * and assert they are deep-equal. If the client wrapper ever forks the shared
 * serializer (or the projection stops reusing it), this fails.
 */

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
    { id: "sec-1", type: "about", layout: "card", sort_order: 0, show: true, label: "About", content: { body: "hi" }, title_alignment: "center" },
    { id: "sec-3", type: "info", layout: "full-width", sort_order: 1, show: true, label: "Info", background_type: "solid", background_color: "#111111", content: {} },
    // Non-enum: held out of the payload (would 22P02).
    { id: "bad", type: "not-a-real-type", layout: "weird", sort_order: 2, show: true, label: "Bad", content: {} },
    // Quarantined: held out of the payload (preserved server-side).
    { id: "q1", type: "about", layout: "card", sort_order: 3, show: true, label: "Q", content: {}, __quarantined: true, __rawSection: { id: "q1" } },
  ],
  translations: {
    fr: { title: "Accueil", seo_title: "Accueil SEO", sections: { "sec-1": { label: "À propos", content: { body: "salut" } } } },
  },
};

// A baseline with an extra section + an extra locale, so the deletion diff is non-trivial.
const baseline = {
  ...page,
  sections: [
    { id: "sec-1", type: "about", layout: "card", sort_order: 0, show: true, label: "About", content: {} },
    { id: "sec-2", type: "info", layout: "card", sort_order: 1, show: true, label: "Gone", content: {} },
  ],
  translations: {
    fr: { title: "Accueil", sections: {} },
    es: { title: "Inicio", sections: { "sec-1": { label: "Acerca", content: {} } } },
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
    expect(payload.sections.map((s) => s.id)).toEqual(["sec-1", "sec-3"]);
    // sec-2 is the only baseline section absent from the doc → tombstoned.
    expect(payload.deletions.sections).toEqual(["sec-2"]);
    // The "es" locale is dropped in the new payload → tombstoned.
    expect(payload.deletions.pageTranslations).toEqual(["es"]);
    // Held-out ids surfaced for logging.
    expect(payload.enumHeldOutSections.map((s) => s.id)).toEqual(["bad"]);
    expect(payload.heldOutIds.has("bad")).toBe(true);
    expect(payload.heldOutIds.has("q1")).toBe(true);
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
            "sec-1": { label: "À propos", content: { body: "salut" } }, // live → kept
            "ghost": { label: "Fantôme", content: {} }, // orphan → dropped
          },
        },
      },
    };
    const payload = buildSaveFullPagePayload(pageWithOrphan, baseline);
    const ids = payload.translations.sections.map((t) => t.section_id);
    expect(ids).toContain("sec-1");
    expect(ids).not.toContain("ghost");
    // The shared and client serializers must agree on the drop, too.
    expect(sharedAppPageToDbWrites(pageWithOrphan).translations.sections).toEqual(
      appPageToDbWrites(pageWithOrphan as never).translations.sections,
    );
  });
});
