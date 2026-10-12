-- Add the 'schedule' section type (festival-app schedule: days, rooms,
-- categories and sessions, edited in the editor's Schedule tab in app mode).
-- The `sections.type` column is the `section_type_v2` enum and the save RPC
-- casts incoming JSON to it (`::section_type_v2`), so this value must exist
-- before a section of type 'schedule' can be saved — otherwise save_full_page
-- fails with `22P02 invalid input value for enum section_type_v2: "schedule"`.
--
-- Purely additive: the schedule data lives in the section's `content` JSONB, so
-- no table, RPC or policy change is required.
--
-- ADD VALUE is idempotent via IF NOT EXISTS and safe inside the migration
-- transaction because the new value is not used within the same transaction.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'schedule';
