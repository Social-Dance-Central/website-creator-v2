-- Add the 'app_highlight' section type (festival app, 2026-11-09): the spot under
-- the points on the app's home — the logo by default, or one chosen button (e.g.
-- 2027 tickets, a poll) with its own HTML and CSS.
-- `sections.type` is the `section_type_v2` enum and the save RPC casts incoming
-- JSON to it, so the value must exist before such a section can be saved —
-- otherwise save_full_page fails with 22P02.
--
-- Purely additive (content lives in the section's `content` JSONB). ADD VALUE is
-- idempotent via IF NOT EXISTS and safe inside the migration transaction because
-- the new value is not used within the same transaction.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'app_highlight';
