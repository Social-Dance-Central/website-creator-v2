-- Add the 'metadata' section type. The `sections.type` column is the
-- `section_type_v2` enum and the save RPC casts incoming JSON to it
-- (`::section_type_v2`), so this value must exist before a section of type
-- 'metadata' can be saved — otherwise save_full_page fails with
-- `22P02 invalid input value for enum section_type_v2: "metadata"`.
--
-- A 'metadata' section is a UI-only "page node": it carries the existing
-- navigation fields in `design` (navigation_mode / page_slug / parent_section_id
-- / hidden_location / hidden_parent_id) and renders nothing. No table, RPC, or
-- `design` JSONB change is required — this is purely an additive enum value.
--
-- ADD VALUE is idempotent here via IF NOT EXISTS (Postgres 10+). On Postgres
-- 12+ this runs fine inside the migration transaction because the new value is
-- not used within the same transaction.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'metadata';
