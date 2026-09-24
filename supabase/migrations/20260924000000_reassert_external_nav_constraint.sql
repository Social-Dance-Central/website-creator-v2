-- Re-assert the `sections_navigation_mode_check` constraint to include 'external'.
--
-- DRIFT: 20260911020000_external_nav_links widened this constraint from
--   ('menu','submenu','page','hidden') to add 'external'. On the production database
--   that migration is RECORDED as applied, but the constraint was observed still in its
--   pre-'external' form (only 'menu','submenu','page','hidden') — so its DDL never took
--   effect there. Any section with design.navigation_mode = 'external' (external nav
--   links: Instagram / Maps / external menu items) therefore fails INSERT/UPDATE with
--   23514 and rolls back the whole save_full_page_service call, wedging the page in
--   "Not saved — retrying".
--
-- Because 20260911020000 is already marked applied it will never re-run; this new forward
-- migration re-asserts the intended final state idempotently. Additive (only widens the
-- allowed set) and NOT VALID (no full-table scan) — every existing row already satisfies
-- the wider set, so this cannot break stored data.
BEGIN;

ALTER TABLE public.sections DROP CONSTRAINT IF EXISTS sections_navigation_mode_check;
ALTER TABLE public.sections ADD CONSTRAINT sections_navigation_mode_check
  CHECK (
    design->>'navigation_mode' IS NULL
    OR design->>'navigation_mode' IN ('menu', 'submenu', 'page', 'hidden', 'external')
  ) NOT VALID;

COMMIT;
