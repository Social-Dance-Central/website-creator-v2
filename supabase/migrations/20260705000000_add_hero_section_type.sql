-- Add the 'hero' section type. The `sections.type` column is the
-- `section_type_v2` enum and the save RPC casts incoming JSON to it
-- (`::section_type_v2`), so this value must exist before a section of type
-- 'hero' can be saved — otherwise save_full_page fails with
-- `22P02 invalid input value for enum section_type_v2: "hero"`.
--
-- ADD VALUE is idempotent here via IF NOT EXISTS (Postgres 10+). On Postgres
-- 12+ this runs fine inside the migration transaction because the new value is
-- not used within the same transaction.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'hero';
