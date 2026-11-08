-- Add the 'store' section type (Store plugin, 2026-11-08): products imported from
-- The Role Rotation Store with a basket and one checkout link, on websites and apps.
-- `sections.type` is the `section_type_v2` enum and the save RPC casts incoming
-- JSON to it, so the value must exist before such a section can be saved —
-- otherwise save_full_page fails with 22P02.
--
-- Purely additive (content lives in the section's `content` JSONB). ADD VALUE is
-- idempotent via IF NOT EXISTS and safe inside the migration transaction because
-- the new value is not used within the same transaction.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'store';
