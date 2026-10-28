-- Add the 'page_menu' section type (app mode): a menu of buttons linking to a
-- page's sub-pages (or to the site's top-level pages), so app-mode sites can build
-- nested menus (home → "Info" → its sub-pages).
-- `sections.type` is the `section_type_v2` enum and the save RPC casts incoming
-- JSON to it, so the value must exist before such a section can be saved —
-- otherwise save_full_page fails with 22P02.
--
-- Purely additive (content lives in the section's `content` JSONB). ADD VALUE is
-- idempotent via IF NOT EXISTS and safe inside the migration transaction because
-- the new value is not used within the same transaction.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'page_menu';
