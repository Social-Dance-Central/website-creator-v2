-- SEC-PUB-1 (2026-11-01 re-audit, N1): a non-admin could clear the admin-only
-- page settings by deleting the row.
--
-- protect_page_settings_admin_fields() (latest definition:
-- 20261101130000_app_published_url_admin_only.sql) fires BEFORE INSERT OR UPDATE
-- only. RLS ("Users can manage page settings" FOR ALL + the restrictive "Editors
-- delete" policy) lets an owner or editor collaborator DELETE the page_settings
-- row, then INSERT `{page_id, settings: {}}`: the trigger treats the INSERT as a
-- new row with nothing pre-set, so app mode, every plugin switch, the festival
-- app backend and app_published_url were silently wiped.
--
-- Fix: the client roles lose DELETE (and TRUNCATE, which bypasses RLS and row
-- triggers) on page_settings. Nothing in the app deletes the row directly:
--   * the editor creates it once (createPage's INSERT, src/lib/supabase/queries.ts)
--     and the collab projection upserts it as service_role, which keeps DELETE;
--   * deleting a page removes its settings through the pages_v2 FK
--     (ON DELETE CASCADE). Referential actions run as the referencing table's
--     owner with row security off, not with the deleting user's privileges, so
--     an owner can still delete their page and the settings row goes with it.
-- Admins act through the same `authenticated` role, so a bare admin DELETE of the
-- row is denied too; admins delete the page or use the service role.
--
-- Covered by supabase/tests/admin-only-page-settings.sql (owner/editor/admin
-- DELETE denied, DELETE-then-INSERT impossible, page delete still cascades,
-- service role allowed).
BEGIN;

REVOKE DELETE, TRUNCATE ON public.page_settings FROM anon, authenticated;

COMMIT;
