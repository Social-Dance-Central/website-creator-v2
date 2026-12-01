-- Add the `survey` section type (app-only step-by-step feedback surveys).
--
-- save_full_page casts incoming section JSON straight to section_type_v2, so Postgres
-- must know this value before a page holding a survey section can be saved (otherwise the
-- save aborts with 22P02 invalid input value for enum). Mirrors the zod enum in
-- src/schemas/section.ts and SECTION_TYPE_VALUES in server/shared/section-enums.ts.
ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'survey';
