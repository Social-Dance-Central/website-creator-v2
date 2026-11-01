-- SEC-PUB-1 (2026-10-31 quality audit, HIGH): enforce the admin-only page settings
-- in the database, not only on the collab server.
--
-- The admin-only page fields (app mode, the app-mode plugin switches and the app
-- backend's public settings) were guarded only by the collab Y.Doc observer in
-- server/collab/admin-only-fields.ts. But a site owner or editor collaborator can
-- still write public.page_settings directly over PostgREST: the permissive
-- "Users can manage page settings" policy (FOR ALL, current_user_can_access_page)
-- plus the restrictive "Editors insert/update/delete" policies
-- (current_user_can_edit_page) let them UPDATE the settings jsonb. On publish the
-- Y.Doc digest is unchanged, so save_full_page_service returns early without
-- rewriting the row and the export bakes the non-admin's values (e.g. a different
-- festival backend URL/anon key for every attendee).
--
-- Fix: a BEFORE INSERT OR UPDATE trigger on page_settings, modelled on
-- protect_advanced_fields (pages_v2.github_repo_name). It raises 42501 when a
-- signed-in non-admin (auth.uid() IS NOT NULL AND NOT is_admin()):
--   * UPDATEs a row and changes any admin-only key of `settings` (added, removed,
--     or a different value; a missing key and a JSON null count as the same), or
--   * INSERTs a row (or moves one to another page_id) carrying any admin-only key
--     with a non-null value.
-- Writers with no end-user JWT pass: the collab projection and the worker use the
-- service role, where auth.uid() is NULL. Admins pass. Every non-admin key stays
-- writable as before. All admin-only fields are keys of the `settings` jsonb
-- (server/shared/page-adapter.ts SETTINGS_JSONB_FIELDS); none is a real column.
--
-- Legitimate authenticated writers checked: the editor's createPage inserts
-- `settings: {}` (src/lib/supabase/queries.ts); clone_page is admin-gated; the
-- normalized-row writer save_full_page_service is service-role only.
--
-- KEEP THE KEY LIST IN SYNC with ADMIN_ONLY_PAGE_FIELDS in
-- server/collab/admin-only-fields.ts — server/collab/__tests__/admin-only-fields-sql-parity.test.ts
-- reads the latest definition of this function and fails when the two differ.
-- Covered by supabase/tests/admin-only-page-settings.sql.
BEGIN;

CREATE OR REPLACE FUNCTION public.protect_page_settings_admin_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  admin_only_keys CONSTANT text[] := ARRAY[
    'app_mode', 'app_install_banner',
    'app_teams', 'app_my_schedule', 'app_notifications', 'app_wristbands',
    'app_backend_url', 'app_backend_anon_key', 'app_push_public_key'
  ];
  admin_key text;
  old_value jsonb;
  new_value jsonb;
BEGIN
  -- No end-user JWT (service role, migrations, SQL editor) or an SDC admin.
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  FOREACH admin_key IN ARRAY admin_only_keys LOOP
    new_value := COALESCE(NEW.settings -> admin_key, 'null'::jsonb);
    IF TG_OP = 'UPDATE' AND NEW.page_id = OLD.page_id THEN
      old_value := COALESCE(OLD.settings -> admin_key, 'null'::jsonb);
    ELSE
      -- A new row, or a row moved onto another page: nothing may be pre-set.
      old_value := 'null'::jsonb;
    END IF;
    IF new_value IS DISTINCT FROM old_value THEN
      RAISE EXCEPTION 'Only administrators can change the page setting %', admin_key
        USING ERRCODE = '42501';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_page_settings_admin_fields ON public.page_settings;
CREATE TRIGGER protect_page_settings_admin_fields
  BEFORE INSERT OR UPDATE ON public.page_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_page_settings_admin_fields();

-- Trigger functions are never client-callable (mirrors protect_advanced_fields in
-- 20260915130000_authz_definer_execute_hardening.sql); the trigger still fires.
REVOKE ALL ON FUNCTION public.protect_page_settings_admin_fields() FROM PUBLIC, anon, authenticated;

COMMIT;
