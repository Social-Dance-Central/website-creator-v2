-- Add the 'image_carousel' section type (2026-12-07): a strip of photos or posters
-- that moves sideways (one photo at a time, or a constant glide), with an optional
-- link per photo.
-- `sections.type` is the `section_type_v2` enum and the save RPC casts incoming
-- JSON to it, so the value must exist before such a section can be saved —
-- otherwise save_full_page fails with 22P02.
--
-- Purely additive (content lives in the section's `content` JSONB). ADD VALUE is
-- idempotent via IF NOT EXISTS and safe inside the migration transaction because
-- the new value is not used within the same transaction.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'image_carousel';
