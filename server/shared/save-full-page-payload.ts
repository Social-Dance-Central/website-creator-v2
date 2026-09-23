/**
 * @file server/shared/save-full-page-payload.ts
 * @description SINGLE SOURCE OF TRUTH for the `save_full_page_service` write payload —
 *   the App `Page` → normalized-DB serialization PLUS the save-time guards
 *   (enum-safety + quarantine hold-out, the A-21 empty-sections counts, and the
 *   baseline-vs-payload deletion diff).
 *
 *   Since the legacy authenticated writer (`save_full_page_v2`) was removed, the
 *   server collab projection (`server/collab/projection.ts`, tsc build) is the
 *   sole writer — it calls `save_full_page_service` with this payload. The editor
 *   client still SHARES the serializer (`src/lib/supabase/adapters.ts`, via the
 *   `@shared` alias) so its local serialization stays byte-identical to the
 *   projection's; a digest-parity test asserts the two agree for a fixture page.
 *
 * NOTE: intentionally loosely typed (`Record<string, unknown>` for the Page /
 * Section inputs) so it compiles under the server's `server/`-rooted tsc build
 * (no `@/` alias — same reason `page-adapter.ts` / `page-ydoc.ts` are typeless).
 * The editor re-applies the typed `Page`/`Section` contract via thin wrappers in
 * `src/lib/supabase/adapters.ts`.
 */
import {
  HERO_CONTENT_FIELDS,
  SETTINGS_JSONB_FIELDS,
  SECTION_DESIGN_FIELDS,
  type DbSection,
} from "./page-adapter.js";
import {
  SECTION_TYPE_VALUES,
  SECTION_LAYOUT_VALUES,
  SECTION_BG_TYPE_VALUES,
} from "./section-enums.js";

// ---------------------------------------------------------------------------
// Save-side DB type (the shape save_full_page_service receives per section)
// ---------------------------------------------------------------------------

export interface DbSectionForSave {
  id: string;
  page_id?: string;
  type: string;
  layout: string;
  sort_order: number;
  visible: boolean;
  label: string;
  description?: string | null;
  bg_type: string;
  bg_value?: string | null;
  content: Record<string, unknown>;
  design: Record<string, unknown>;
}

/** Decomposed writes for the `save_full_page_service` RPC args. */
export interface PageDbWrites {
  page: Record<string, unknown>;
  settings: Record<string, unknown>;
  sections: DbSectionForSave[];
  // Per-language content for save_full_page_service's p_translations arg (full-replace).
  // `page` rows target page_translations, `sections` rows target section_translations.
  translations: {
    page: Array<Record<string, unknown>>;
    sections: Array<Record<string, unknown>>;
  };
}

/** A `Page` / `Section`, loosely typed for the `server/`-rooted build. */
type PageLike = Record<string, unknown>;
type SectionLike = Record<string, unknown>;

/** The `__quarantined` flag key (mirrors QUARANTINE_FLAG_KEY in src/schemas/section.ts).
 *  Kept as a local literal so this worker-safe module needs no `@/`-aliased import. */
const QUARANTINE_FLAG_KEY = "__quarantined" as const;

/** True iff `section` is a quarantined opaque blob (held out of the save payload,
 *  preserved server-side). Mirrors `isQuarantinedSection` in src/schemas/section.ts. */
function isQuarantinedSection(section: unknown): boolean {
  return (
    section !== null &&
    typeof section === "object" &&
    (section as Record<string, unknown>)[QUARANTINE_FLAG_KEY] === true
  );
}

// The enum member sets save_full_page_service hard-casts to (section_type_v2 /
// section_layout_v2 / section_bg_type_v2). A value outside these raises 22P02 and
// rolls back the WHOLE save; the caller holds such a section OUT of p_sections.
const DB_SECTION_TYPES = new Set<string>(SECTION_TYPE_VALUES);
const DB_SECTION_LAYOUTS = new Set<string>(SECTION_LAYOUT_VALUES);
const DB_SECTION_BG_TYPES = new Set<string>(SECTION_BG_TYPE_VALUES);

/** True iff every enum-cast field is a known Postgres enum member (won't 22P02). */
export function isEnumSafeDbSection(s: {
  type: string;
  layout: string;
  bg_type: string;
}): boolean {
  return (
    DB_SECTION_TYPES.has(s.type) &&
    DB_SECTION_LAYOUTS.has(s.layout) &&
    DB_SECTION_BG_TYPES.has(s.bg_type)
  );
}

// A string Postgres's `uuid` input type accepts, so this guard is never STRICTER
// than the `::uuid` cast it mirrors (a stricter guard would silently hold out — and
// so drop edits to — a section the RPC would have persisted fine). Postgres accepts,
// besides the canonical hyphenated `8-4-4-4-12` form, the same 32 hex digits with all
// hyphens omitted and either form optionally wrapped in braces. Kept as a local
// literal so this worker-safe module needs no `@/`-aliased import.
const UUID_RE =
  /^\{?(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32})\}?$/i;

// Postgres `integer` is int4; a present sort_order outside this range casts to 22003
// (numeric_value_out_of_range), which — like 22P02 — rolls back the whole save.
const INT4_MIN = -2147483648;
const INT4_MAX = 2147483647;

/**
 * True iff every field the RPC hard-casts is structurally castable, so the section
 * cannot raise a cast error (22P02, or 22003 for an out-of-int4 sort_order) and roll
 * back the whole save. Complements
 * {@link isEnumSafeDbSection} (the type/layout/bg_type enum casts) by covering the
 * remaining per-section casts in save_full_page_service (see the migration):
 *   COALESCE((section_data->>'id')::uuid, gen_random_uuid())
 *   COALESCE((section_data->>'sort_order')::integer, 0)
 *   COALESCE((section_data->>'visible')::boolean, true)
 *
 * IMPORTANT — this mirrors ONLY the RPC's real failure conditions, so it can never
 * hold out a section the RPC would have accepted:
 *   - Each cast is COALESCE-wrapped, so a MISSING (null/undefined) value defaults
 *     safely — only a PRESENT, non-castable value rolls back the save. Hence the
 *     `== null` short-circuits.
 *   - `content`/`design` are `->` jsonb (no cast), so any value is accepted and they
 *     are deliberately NOT checked here.
 * `id` is only `z.string()` in the section schema, so a legacy or hand-authored
 * non-UUID id (or an empty string, which `''::uuid` rejects) passes
 * every read-side check yet wedges every save — this is the primary gap it closes.
 * Purely structural (no zod) so it compiles under the `server/`-rooted tsc build.
 */
export function isSaveSafeDbSection(s: {
  // Widened beyond DbSectionForSave's required fields: the guard below exists
  // specifically to tolerate a MISSING (null/undefined) value (the RPC's COALESCE
  // default), so the parameter type must admit that case too — otherwise the
  // `== null` checks are (correctly) flagged as unreachable against the narrower
  // required-field type.
  id: string | null | undefined;
  sort_order: number | null | undefined;
  visible: boolean | null | undefined;
}): boolean {
  // id: null/undefined → RPC gen_random_uuid() (safe); else must be a UUID string.
  // NOTE: `id == null` is CAST-safe (COALESCE substitutes a fresh uuid) but IDENTITY-
  // unsafe — an id-less section would be INSERTed with a new random id every projection,
  // then tombstoned by the next deletion diff and re-inserted, churning its id and
  // orphaning its section_translations. This is defense-in-depth only: `yDocToPage`
  // always carries an id, so an id-less section is never produced in practice; if that
  // ever changes, hold id-less sections OUT here instead of letting them churn.
  const idSafe = s.id == null || (typeof s.id === "string" && UUID_RE.test(s.id));
  // sort_order: null/undefined → RPC 0 (safe); else must be an int4-range integer
  // (a finite integer outside int4 casts to 22003 and rolls the save back too).
  const sortSafe =
    s.sort_order == null ||
    (Number.isInteger(s.sort_order) && s.sort_order >= INT4_MIN && s.sort_order <= INT4_MAX);
  // visible: null/undefined → RPC true (safe); else must be a boolean.
  const visibleSafe = s.visible == null || typeof s.visible === "boolean";
  return idSafe && sortSafe && visibleSafe;
}

// ---------------------------------------------------------------------------
// Section App → DB (ported verbatim from src/lib/supabase/adapters.ts)
// ---------------------------------------------------------------------------

export function appSectionToDb(section: SectionLike): DbSectionForSave {
  const bgType = (section.background_type as DbSection["bg_type"] | undefined) ?? "default";

  let bgValue: string | null = null;
  if (bgType === "solid") {
    bgValue = (section.background_color as string | undefined) ?? null;
  } else if (bgType === "gradient") {
    bgValue = (section.background_color as string | undefined) ?? null;
  } else if (bgType === "image") {
    bgValue = (section.background_image as string | undefined) ?? null;
  } else if (bgType === "video") {
    bgValue = (section.background_video as string | undefined) ?? null;
  }

  // Driven by the shared SECTION_DESIGN_FIELDS registry so this stays symmetric
  // with the read side (dbSectionToApp) — see that registry's doc comment.
  const design: Record<string, unknown> = {};
  for (const field of SECTION_DESIGN_FIELDS) {
    const val = section[field];
    if (val !== undefined) {
      design[field] = val;
    }
  }

  return {
    id: section.id as string,
    type: section.type as string,
    layout: section.layout as string,
    sort_order: section.sort_order as number,
    visible: section.show as boolean,
    label: section.label as string,
    description: (section.description as string | null | undefined) ?? null,
    bg_type: bgType,
    bg_value: bgValue,
    content: section.content as Record<string, unknown>,
    design,
  };
}

// ---------------------------------------------------------------------------
// App Page → DB writes (ported verbatim from src/lib/supabase/adapters.ts)
// ---------------------------------------------------------------------------

export function appPageToDbWrites(appPage: PageLike): PageDbWrites {
  // Pack hero fields into hero_content jsonb. Field list = the shared
  // HERO_CONTENT_FIELDS registry; the read side (rpcResponseToAppPage) unpacks from
  // the same list, so the two halves cannot drift.
  const heroContent: Record<string, unknown> = {};
  for (const field of HERO_CONTENT_FIELDS) {
    const val = appPage[field];
    if (val !== undefined) {
      heroContent[field] = val;
    }
  }

  // Pack settings jsonb. Field list = the shared SETTINGS_JSONB_FIELDS registry
  // (which itself spreads the COLOR_DB_KEYS color registry); the read side unpacks
  // from the same list, so the two halves cannot drift.
  const settingsJsonb: Record<string, unknown> = {};
  for (const field of SETTINGS_JSONB_FIELDS) {
    const val = appPage[field];
    if (val !== undefined) {
      settingsJsonb[field] = val;
    }
  }

  // Pack per-language translations for save_full_page's p_translations arg.
  // Symmetric with the read side (rpcResponseToAppPage): every page-level field
  // is stored in hero_content jsonb (SEO routed to the dedicated meta columns),
  // and each section override becomes one row per (section, locale). We serialize
  // whatever the editor stored — no fixed field list — so new translatable fields
  // round-trip automatically. Mirrors import_full_page's INSERT column shapes.
  const pageTranslations: Array<Record<string, unknown>> = [];
  const sectionTranslations: Array<Record<string, unknown>> = [];
  // Typed as `unknown` values because the tolerant load path (lenientPageSchema)
  // accepts any translation blob so a malformed one never nulls the page (D3); each
  // entry is narrowed below before use.
  const translations = (appPage.translations ?? {}) as Record<string, unknown>;
  // A section translation is an OVERRIDE for a live section. If its section is no
  // longer anywhere on the page (deleted / re-UUID'd, e.g. after a section import),
  // the override is an orphan. The surviving writer (save_full_page_service) is NOT
  // fully forgiving of orphans: its foreign-section guard casts
  // `(v->>'section_id')::uuid` over p_translations->'sections' (a non-UUID id RAISEs
  // 22P02) and only its per-row upsert loop SKIPS a valid-UUID override whose section
  // row is absent (since migration 20260921010000 — the removed save_full_page_v2 used
  // to RAISE 22023 there, rolling back the WHOLE save and wedging the page in "Not
  // saved — retrying"). Drop overrides for sections no longer on the page here so the
  // payload can never carry a stale/non-castable target. NOTE: quarantined / non-enum
  // / save-unsafe sections ARE still in `appPage.sections` (they are only held OUT of
  // the DB-section list below, and out of p_sections in buildSaveFullPagePayload), so
  // this `liveSectionIds` filter KEEPS their overrides; buildSaveFullPagePayload drops
  // those separately once the hold-out set is finalized (H1: an override for a
  // held-out section would 22P02 on a non-UUID id, or target a section absent from
  // p_sections, and roll the save back).
  const liveSectionIds = new Set(
    ((appPage.sections ?? []) as SectionLike[]).map((s) => s.id as string),
  );
  type LocaleTranslation = {
    sections?: Record<
      string,
      { label?: string; description?: string; content?: Record<string, unknown> }
    >;
    seo_title?: string;
    seo_description?: string;
    [key: string]: unknown;
  };
  for (const [locale, rawTranslation] of Object.entries(translations)) {
    // Guard the destructure: a null or primitive locale value would throw a raw
    // TypeError and fail the whole save, undercutting D4's "a degraded load is still
    // saveable". Skip such entries — they are preserved in-memory; the tombstone-only
    // RPC leaves the stored row untouched.
    if (rawTranslation === null || typeof rawTranslation !== "object") continue;
    const translation = rawTranslation as LocaleTranslation;
    const { sections: sectionOverrides, seo_title, seo_description, ...heroContentFields } =
      translation;
    pageTranslations.push({
      locale,
      hero_content: heroContentFields,
      meta_title: seo_title ?? null,
      meta_description: seo_description ?? null,
    });
    for (const [sectionId, entry] of Object.entries(sectionOverrides ?? {})) {
      // Skip orphan overrides whose section is no longer live on the page.
      if (!liveSectionIds.has(sectionId)) continue;
      sectionTranslations.push({
        section_id: sectionId,
        locale,
        content: entry.content ?? {},
        label: entry.label ?? null,
        description: entry.description ?? null,
      });
    }
  }

  const sectionsArray = (appPage.sections ?? []) as SectionLike[];

  return {
    page: {
      slug: appPage.slug,
      status: appPage.status,
      hero_layout: appPage.hero_layout,
      hero_content: heroContent,
      nav_mode: undefined, // nav_mode lives in page but not exposed as a flat field in Page schema
      nav_links: undefined,
      social_links: appPage.social_links,
      // custom_css / custom_head_html are not part of the Page schema and are not
      // edited here. Sent as undefined (omitted from the RPC payload) so the
      // COALESCE-guarded save_full_page leaves the stored columns unchanged
      // rather than NULLing them on every save.
      custom_css: undefined,
      custom_head_html: undefined,
      default_locale: appPage.default_language,
      // Persisted to the admin-guarded pages_v2.github_repo_name column via
      // save_full_page (COALESCE-safe: undefined leaves the column unchanged).
      github_repo_name: appPage.github_repo_name,
    },
    settings: {
      meta_title: appPage.seo_title,
      meta_description: appPage.seo_description,
      og_image_url: appPage.seo_image,
      // favicon_url intentionally NOT written here: `favicon` is already packed into
      // hero_content via HERO_CONTENT_FIELDS above, and hero_content is the sole
      // source the app/export pipeline reads from. Writing a second, never-read copy
      // here was a dead write.
      settings: settingsJsonb,
    },
    // Quarantined sections (opaque blobs that failed load-time parse) are held out
    // of the write payload: save_full_page_service is tombstone-only, so an absent
    // section keeps its untouched server row rather than being deleted. Excluding
    // them here — symmetrically for the page and its save baseline — also keeps them
    // out of the baseline-vs-payload deletion diff computed in buildSaveFullPagePayload.
    sections: sectionsArray
      .filter((s) => !isQuarantinedSection(s))
      .map((s) => appSectionToDb(s)),
    translations: { page: pageTranslations, sections: sectionTranslations },
  };
}

// ---------------------------------------------------------------------------
// The whole save payload + guards (single source for client save + projection)
// ---------------------------------------------------------------------------

/** A page serializer — defaults to the shared {@link appPageToDbWrites}, but the
 *  client injects its own (mockable) `@/lib/supabase/adapters` export so its tests
 *  keep working and it stays byte-identical. */
export type SerializePageFn = (page: PageLike) => PageDbWrites;

/** Ids that were held OUT of the payload (quarantined + non-enum) and MUST NOT be
 *  tombstoned. */
export interface SaveFullPagePayload {
  pagePayload: Record<string, unknown>;
  settings: Record<string, unknown>;
  sections: DbSectionForSave[];
  translations: PageDbWrites["translations"];
  deletions: {
    sections: unknown[];
    pageTranslations: unknown[];
    sectionTranslations: Array<{ section_id: unknown; locale: unknown }>;
  };
  /** All ids held out of p_sections (quarantined from page/baseline + non-enum + save-unsafe). */
  heldOutIds: Set<string>;
  /** The non-enum sections held out — surfaced so the caller can log them. */
  enumHeldOutSections: DbSectionForSave[];
  /** Sections held out for a non-enum structural cast (bad uuid/sort_order/visible)
   *  — surfaced so the caller can log them. See {@link isSaveSafeDbSection}. */
  saveUnsafeHeldOutSections: DbSectionForSave[];
  /** Non-quarantined sections present in the in-memory page (A-21 numerator). */
  liveSectionCount: number;
  /** Sections the serializer produced BEFORE the enum-safety filter (A-21 floor). */
  serializedSectionCount: number;
  /** A-21 destructive-outcome tripwire: how many ids the deletion diff would tombstone
   *  that are STILL live (non-quarantined) sections in the doc — i.e., sections the user
   *  did NOT delete. With a total serializer this is always 0; a non-zero value means an
   *  upstream serializer/diff regression is about to wipe a live row and the projection
   *  MUST abort. Unlike liveSectionCount/serializedSectionCount (which only catch the
   *  serializer dropping sections), this guards the actual DELETE. */
  wrongfulDeletionCount: number;
}

/**
 * Build the full `save_full_page_service` payload from an app `Page` and its `baseline`
 * (the last-known normalized state). Pure — it NEVER throws or writes; the caller
 * makes the A-21 refusal decision from `liveSectionCount` / `serializedSectionCount`
 * and issues the RPC. Guards folded in here, in order:
 *
 *  1. Serialize the page (`appPageToDbWrites`) — quarantined sections already excluded.
 *  2. Seed the hold-out set with quarantined ids from BOTH the page and its baseline
 *     (so preservation is independent of baseline provenance).
 *  3. Save-safety filter: hold any section that would raise 22P02 OUT of p_sections
 *     (it would roll back the whole save) and out of the deletion set (tombstone-only
 *     ⇒ its server row is preserved). Two cast-failure classes: a non-enum
 *     type/layout/bg_type (isEnumSafeDbSection) and a non-castable id/sort_order/
 *     visible (isSaveSafeDbSection).
 *  4. Deletion diff: baseline rows (sections / page-translations / section-translations)
 *     absent from the new payload AND not held out.
 *
 * The `serialize` param defaults to the shared serializer; the client injects its own
 * so its existing tests (which mock that export) stay green and its behavior stays
 * byte-identical.
 */
export function buildSaveFullPagePayload(
  page: PageLike,
  baseline: PageLike,
  serialize: SerializePageFn = appPageToDbWrites,
): SaveFullPagePayload {
  const {
    page: pagePayload,
    settings,
    sections: serializedSections,
    translations,
  } = serialize(page);

  // Seed the hold-out set with quarantined ids from BOTH the page and its baseline.
  const heldOutIds = new Set<string>();
  const pageSections = (page.sections ?? []) as SectionLike[];
  const baselineSections = (baseline.sections ?? []) as SectionLike[];
  for (const s of pageSections) if (isQuarantinedSection(s)) heldOutIds.add(s.id as string);
  for (const s of baselineSections) if (isQuarantinedSection(s)) heldOutIds.add(s.id as string);

  // Save-safety: hold any section that would raise 22P02 out of p_sections (and out
  // of deletions). A held section is absent from the tombstone-only RPC, so its
  // untouched server row is preserved rather than wiped. Two independent cast-failure
  // classes: a non-enum type/layout/bg_type (isEnumSafeDbSection) and a non-castable
  // id/sort_order/visible (isSaveSafeDbSection). Both feed the same heldOutIds
  // set; a section can appear in both hold-out lists if it fails both checks.
  const enumHeldOutSections: DbSectionForSave[] = [];
  const saveUnsafeHeldOutSections: DbSectionForSave[] = [];
  const sections = serializedSections.filter((s) => {
    const enumSafe = isEnumSafeDbSection(s);
    const saveSafe = isSaveSafeDbSection(s);
    if (enumSafe && saveSafe) return true;
    heldOutIds.add(s.id);
    if (!enumSafe) enumHeldOutSections.push(s);
    if (!saveSafe) saveUnsafeHeldOutSections.push(s);
    return false;
  });

  const liveSectionCount = pageSections.filter((s) => !isQuarantinedSection(s)).length;
  const serializedSectionCount = serializedSections.length;

  // Deletion diff against the baseline's serialization (same order as the client's
  // original savePage: page first, then baseline).
  const previous = serialize(baseline);
  const deletions = {
    sections: previous.sections
      .filter((s) => !sections.some((next) => next.id === s.id) && !heldOutIds.has(s.id))
      .map((s) => s.id),
    pageTranslations: previous.translations.page
      .filter((t) => !translations.page.some((next) => next.locale === t.locale))
      .map((t) => t.locale),
    sectionTranslations: previous.translations.sections
      .filter(
        (t) =>
          !translations.sections.some(
            (next) => next.section_id === t.section_id && next.locale === t.locale,
          ) &&
          // Never tombstone a held-out section's override: its section is absent from
          // p_sections (preserved as-is), and a non-UUID section_id would 22P02 in the
          // RPC's foreign-section guard / deletion cast. Symmetric with the p_sections
          // + section-deletion hold-out above (H1).
          !heldOutIds.has(String(t.section_id)),
      )
      .map((t) => ({ section_id: t.section_id, locale: t.locale })),
  };

  // H1: held-out sections (quarantined / non-enum / save-unsafe) remain in
  // `page.sections`, so appPageToDbWrites' `liveSectionIds` filter keeps their
  // translation overrides. But those sections are held OUT of p_sections, so an
  // override targeting one raises 22P02 (non-UUID section_id, in the RPC's
  // foreign-section guard) or is a no-op orphan the writer skips — either way it must
  // not be sent. Drop them here, symmetrically with the p_sections hold-out, so the
  // save can never roll back and the held-out sections' stored translations are left
  // untouched (preserved) alongside their preserved section rows.
  const filteredTranslations = {
    page: translations.page,
    sections: translations.sections.filter((t) => !heldOutIds.has(String(t.section_id))),
  };

  // A-21 destructive-outcome tripwire. A live (non-quarantined) section that the deletion
  // diff would tombstone is a section the user did NOT delete — only a serializer/diff
  // regression puts a still-live id into `deletions.sections`. Guard the actual DELETE
  // (not just a section count) so a future regression can never silently wipe a live row.
  const liveSectionIds = new Set(
    pageSections.filter((s) => !isQuarantinedSection(s)).map((s) => s.id as string),
  );
  const wrongfulDeletionCount = deletions.sections.filter((id) => liveSectionIds.has(id)).length;

  return {
    pagePayload,
    settings,
    sections,
    translations: filteredTranslations,
    deletions,
    heldOutIds,
    enumHeldOutSections,
    saveUnsafeHeldOutSections,
    liveSectionCount,
    serializedSectionCount,
    wrongfulDeletionCount,
  };
}
