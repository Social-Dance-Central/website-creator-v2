-- Add the 'factions' and 'session_list' section types (festival app, phase B:
-- faction cards and ordered session lists such as a Battles page; both read the
-- page's Schedule section). `sections.type` is the `section_type_v2` enum and
-- the save RPC casts incoming JSON to it, so these values must exist before such
-- sections can be saved — otherwise save_full_page fails with 22P02.
--
-- Purely additive (content lives in the sections' `content` JSONB). ADD VALUE is
-- idempotent via IF NOT EXISTS and safe inside the migration transaction because
-- the new values are not used within the same transaction.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'factions';
ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'session_list';
