-- Accounts plugin (2026-11-05, owner decision): attendees of a festival app may sign
-- in with their email, in the festival's OWN app project (supabase-app schema 11).
-- Like every app plugin its switch, settings.app_accounts, is an admin-only page
-- setting: protect_page_settings_admin_fields() gains 'app_accounts' (a signed-in
-- non-admin owner/editor writing page_settings over PostgREST gets 42501). The
-- collab Y.Doc guard derives the same key from the plugin registry
-- (server/shared/app-plugins.ts → ADMIN_ONLY_PAGE_FIELDS);
-- admin-only-fields-sql-parity.test.ts reads THIS, the latest definition.
--
-- Reproduced EXACTLY from 20261101130000_app_published_url_admin_only.sql except
-- for the added key. CREATE OR REPLACE keeps the existing trigger and EXECUTE ACLs;
-- the REVOKE is re-stated idempotently. Covered by
-- supabase/tests/admin-only-page-settings.sql.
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
    'app_teams', 'app_my_schedule', 'app_notifications', 'app_wristbands', 'app_accounts',
    'app_backend_url', 'app_backend_anon_key', 'app_push_public_key',
    'app_published_url'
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

-- Trigger functions are never client-callable (unchanged from 20261031100000).
REVOKE ALL ON FUNCTION public.protect_page_settings_admin_fields() FROM PUBLIC, anon, authenticated;

COMMIT;
