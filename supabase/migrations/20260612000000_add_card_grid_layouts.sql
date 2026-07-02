-- Add 3-card (card-third) and 4-card (card-quarter) layouts alongside the
-- existing 2-card (card-half) layout. The `sections.layout` column is the
-- `section_layout_v2` enum and the save RPC casts incoming JSON to it
-- (`::section_layout_v2`), so these values must exist before a section can be
-- saved with the new layouts.
--
-- ADD VALUE is idempotent here via IF NOT EXISTS (Postgres 10+). On Postgres
-- 12+ this runs fine inside the migration transaction because the new values
-- are not used within the same transaction.

ALTER TYPE section_layout_v2 ADD VALUE IF NOT EXISTS 'card-third';
ALTER TYPE section_layout_v2 ADD VALUE IF NOT EXISTS 'card-quarter';
