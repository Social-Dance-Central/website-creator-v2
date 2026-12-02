-- SEC-PUB-1: admin-only page settings are enforced by the page_settings trigger
-- (20261031100000_page_settings_admin_only_fields.sql), not only by the collab
-- server's Y.Doc observer. A site owner or editor collaborator writing
-- page_settings directly over PostgREST must not be able to change app mode, a
-- plugin switch or the festival app backend; admins and the service role (the
-- collab projection / worker, auth.uid() NULL) can; every other setting stays
-- writable by owners and editors. The trigger does not cover DELETE, so the
-- client roles have no DELETE/TRUNCATE on page_settings at all
-- (20261101150500_page_settings_revoke_client_delete.sql, re-audit N1): a
-- non-admin cannot delete the row and re-insert it empty; deleting the page
-- still cascades.
--
-- Self-contained (own BEGIN/ROLLBACK + inline RAISE assertions), following
-- clone-page.sql: fixtures are seeded as the bootstrap superuser, writes run under
-- `SET LOCAL ROLE authenticated` / `service_role` with request.jwt.claim.sub
-- driving auth.uid().
\set ON_ERROR_STOP on
BEGIN;

-- Helpers live in a schema created (and rolled back) by this test, so the
-- switched roles can call them.
CREATE SCHEMA admin_fields_test;
GRANT USAGE ON SCHEMA admin_fields_test TO authenticated, service_role;

-- Run `statement` and require the trigger's 42501 (not an RLS denial, not success).
CREATE FUNCTION admin_fields_test.expect_trigger_denied(statement text, label text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM LIKE 'Only administrators can change the page setting %' THEN RETURN; END IF;
    RAISE EXCEPTION '%: expected the admin-only trigger, got 42501 "%"', label, SQLERRM;
  END;
  RAISE EXCEPTION '%: write was allowed', label;
END;
$$;

-- Run an UPDATE and require it to have changed exactly one row.
CREATE FUNCTION admin_fields_test.expect_updated(statement text, label text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  EXECUTE statement;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION '%: expected 1 updated row, got %', label, n; END IF;
END;
$$;

-- Run `statement` and require a table-privilege denial (DELETE is revoked from
-- the client roles, 20261101150500), not the trigger, not an RLS no-op, not success.
CREATE FUNCTION admin_fields_test.expect_privilege_denied(statement text, label text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM LIKE 'permission denied for table page_settings%' THEN RETURN; END IF;
    RAISE EXCEPTION '%: expected a page_settings privilege denial, got 42501 "%"', label, SQLERRM;
  END;
  RAISE EXCEPTION '%: statement was allowed', label;
END;
$$;

-- Run a DELETE and require it to have removed exactly one row.
CREATE FUNCTION admin_fields_test.expect_deleted(statement text, label text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  EXECUTE statement;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION '%: expected 1 deleted row, got %', label, n; END IF;
END;
$$;

CREATE FUNCTION admin_fields_test.setting(p_page uuid, p_key text)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT settings -> p_key FROM public.page_settings WHERE page_id = p_page;
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA admin_fields_test TO authenticated, service_role;

-- Fixtures (bootstrap superuser, no JWT).
INSERT INTO auth.users(id, email) VALUES
  ('a1000000-0000-4000-8000-000000000001', 'af-owner@example.test'),
  ('a1000000-0000-4000-8000-000000000002', 'af-editor@example.test'),
  ('a1000000-0000-4000-8000-000000000003', 'af-admin@example.test');
INSERT INTO public.user_roles(user_id, role) VALUES
  ('a1000000-0000-4000-8000-000000000003', 'admin');
INSERT INTO public.pages_v2(id, owner_id, slug) VALUES
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'af-festival'),
  ('a2000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', 'af-second');
INSERT INTO public.page_collaborators(page_id, user_id, role, accepted_at) VALUES
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'editor', now());
-- An admin configured the festival app (no JWT here = trusted seed).
INSERT INTO public.page_settings(page_id, meta_title, settings) VALUES (
  'a2000000-0000-4000-8000-000000000001', 'Festival',
  '{"marker":"seed","app_mode":true,"app_teams":true,'
  '"app_backend_url":"https://festival.supabase.co","app_backend_anon_key":"festival-anon",'
  '"app_push_public_key":"festival-push","app_published_url":"https://social.festival.example"}'
);

-- Trigger function is not client-callable.
DO $$
BEGIN
  IF has_function_privilege('authenticated', 'public.protect_page_settings_admin_fields()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.protect_page_settings_admin_fields()', 'EXECUTE') THEN
    RAISE EXCEPTION 'protect_page_settings_admin_fields must not be executable by anon/authenticated';
  END IF;
END $$;

---------------------------------------------------------------------------
-- Owner (non-admin).
---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', true);

-- Changing, adding or removing an admin-only key is rejected.
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_backend_url":"https://attacker.supabase.co"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner changes app_backend_url');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_backend_anon_key":"attacker-anon"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner changes app_backend_anon_key');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_notifications":true}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner adds a plugin switch');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_accounts":true}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner switches on attendee accounts');
-- SEC-APP-2: the published app address is where the organizer's token is sent.
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_published_url":"https://attacker.example"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner repoints app_published_url');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings - 'app_published_url'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner removes app_published_url');
-- The staff app address is where server.js sends organizers to sign in.
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_manage_url":"https://attacker.example"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner sets app_manage_url');
-- The Ticket store's database is where server.js keeps buyers' orders and tickets.
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"ticket_db_url":"libsql://attacker-org.turso.io"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner sets ticket_db_url');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_tickets":true}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner switches the Ticket store plugin on');
-- Where buyers' ticket money goes (Stripe) is an admin decision too.
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"ticket_stripe_account":"acct_1Attacker"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner repoints ticket_stripe_account');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"ticket_stripe_publishable_key":"pk_live_attacker"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner sets ticket_stripe_publishable_key');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings - 'app_mode'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner removes app_mode');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = '{"marker":"wiped"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner replaces settings wholesale');
-- A new settings row may not arrive pre-configured.
SELECT admin_fields_test.expect_trigger_denied($q$
  INSERT INTO public.page_settings(page_id, settings)
  VALUES ('a2000000-0000-4000-8000-000000000002', '{"app_mode":true}')
$q$, 'owner inserts a row with app_mode');

-- Non-admin keys and columns stay writable; a key set to JSON null equals absent.
SELECT admin_fields_test.expect_updated($q$
  UPDATE public.page_settings
     SET settings = settings || '{"marker":"owner","app_wristband_url":"https://festival.example/w","app_timezone":"Europe/Madrid","app_wristbands":null}',
         meta_title = 'Owner title'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner changes non-admin settings');
-- createPage's insert (src/lib/supabase/queries.ts) keeps working.
INSERT INTO public.page_settings(page_id, settings)
VALUES ('a2000000-0000-4000-8000-000000000002', '{}');

-- SEC-PUB-1: deleting the row (then re-inserting `{}`) is not a way around the
-- trigger. The owner cannot DELETE their settings row at all.
SELECT admin_fields_test.expect_privilege_denied($q$
  DELETE FROM public.page_settings WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner deletes the configured settings row');
SELECT admin_fields_test.expect_privilege_denied($q$
  DELETE FROM public.page_settings WHERE page_id = 'a2000000-0000-4000-8000-000000000002'
$q$, 'owner deletes an unconfigured settings row');
SELECT admin_fields_test.expect_privilege_denied($q$
  TRUNCATE public.page_settings
$q$, 'owner truncates page_settings');

-- Moving the configured row onto another page counts as a new row. Free page 2's
-- slot first (as the trusted seed role) so only the trigger can stop the move.
RESET ROLE;
DELETE FROM public.page_settings WHERE page_id = 'a2000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET page_id = 'a2000000-0000-4000-8000-000000000002'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'owner moves the configured row to another page');

---------------------------------------------------------------------------
-- Editor collaborator (non-admin).
---------------------------------------------------------------------------
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000002', true);
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_push_public_key":"attacker-push"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'editor changes app_push_public_key');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_mode":false}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'editor turns app mode off');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_published_url":"https://attacker.example"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'editor repoints app_published_url');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"app_manage_url":"https://attacker.example"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'editor sets app_manage_url');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"ticket_db_url":"libsql://attacker-org.turso.io"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'editor sets ticket_db_url');
SELECT admin_fields_test.expect_trigger_denied($q$
  UPDATE public.page_settings SET settings = settings || '{"ticket_stripe_mode":"connect","ticket_fee_percent":90}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'editor changes the ticket money model and fee');
SELECT admin_fields_test.expect_updated($q$
  UPDATE public.page_settings SET settings = settings || '{"marker":"editor"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'editor changes a non-admin setting');
SELECT admin_fields_test.expect_privilege_denied($q$
  DELETE FROM public.page_settings WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'editor deletes the configured settings row');

---------------------------------------------------------------------------
-- Admin.
---------------------------------------------------------------------------
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000003', true);
SELECT admin_fields_test.expect_updated($q$
  UPDATE public.page_settings
     SET settings = settings || '{"app_backend_url":"https://festival-2.supabase.co","app_notifications":true}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'admin changes the app backend');
SELECT admin_fields_test.expect_updated($q$
  UPDATE public.page_settings SET settings = settings || '{"app_published_url":"https://app.festival.example"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'admin sets the published app address');
SELECT admin_fields_test.expect_updated($q$
  UPDATE public.page_settings SET settings = settings || '{"app_manage_url":"https://staff.festival.example"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'admin sets the staff app address');
SELECT admin_fields_test.expect_updated($q$
  UPDATE public.page_settings SET settings = settings || '{"app_tickets":true,"ticket_db_url":"libsql://sdc-tickets-a2-org.turso.io"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'admin turns the Ticket store on with its database');
SELECT admin_fields_test.expect_updated($q$
  UPDATE public.page_settings SET settings = settings || '{"ticket_stripe_mode":"connect","ticket_stripe_account":"acct_1Fest","ticket_stripe_publishable_key":"pk_live_fest","ticket_fee_percent":2,"ticket_fee_fixed":30}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'admin sets the Ticket store payments');
-- Admins sign in as `authenticated` too, so a bare DELETE of the row is denied for
-- them as well (nothing in the app needs it: deleting the page cascades, below).
SELECT admin_fields_test.expect_privilege_denied($q$
  DELETE FROM public.page_settings WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'admin deletes the configured settings row');
RESET ROLE;

---------------------------------------------------------------------------
-- Service role (collab projection / worker): no end-user JWT.
---------------------------------------------------------------------------
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT admin_fields_test.expect_updated($q$
  UPDATE public.page_settings SET settings = settings || '{"app_mode":false,"app_backend_anon_key":"rotated"}'
   WHERE page_id = 'a2000000-0000-4000-8000-000000000001'
$q$, 'service role changes admin-only keys');
-- The service role keeps DELETE (and creates page 2's row for the cascade check).
INSERT INTO public.page_settings(page_id, settings)
VALUES ('a2000000-0000-4000-8000-000000000002', '{"marker":"service"}');
SELECT admin_fields_test.expect_deleted($q$
  DELETE FROM public.page_settings WHERE page_id = 'a2000000-0000-4000-8000-000000000002'
$q$, 'service role deletes a settings row');
INSERT INTO public.page_settings(page_id, settings)
VALUES ('a2000000-0000-4000-8000-000000000002', '{"marker":"cascade","app_mode":true}');
RESET ROLE;

---------------------------------------------------------------------------
-- Deleting a page still removes its settings row: the pages_v2 FK cascade runs
-- as the table owner, not with the (revoked) DELETE privilege of the caller.
---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', true);
SELECT admin_fields_test.expect_deleted($q$
  DELETE FROM public.pages_v2 WHERE id = 'a2000000-0000-4000-8000-000000000002'
$q$, 'owner deletes their page');
RESET ROLE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.page_settings
              WHERE page_id = 'a2000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'page delete did not cascade to page_settings';
  END IF;
END $$;

-- The grants themselves: no client role may DELETE or TRUNCATE page_settings;
-- the service role still may.
DO $$
BEGIN
  IF has_table_privilege('authenticated', 'public.page_settings', 'DELETE')
     OR has_table_privilege('anon', 'public.page_settings', 'DELETE')
     OR has_table_privilege('authenticated', 'public.page_settings', 'TRUNCATE')
     OR has_table_privilege('anon', 'public.page_settings', 'TRUNCATE') THEN
    RAISE EXCEPTION 'anon/authenticated must not be able to DELETE or TRUNCATE page_settings';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.page_settings', 'DELETE') THEN
    RAISE EXCEPTION 'service_role must keep DELETE on page_settings';
  END IF;
END $$;

-- Final state: only the allowed writes landed.
DO $$
DECLARE p constant uuid := 'a2000000-0000-4000-8000-000000000001';
BEGIN
  IF admin_fields_test.setting(p, 'marker') IS DISTINCT FROM '"editor"'::jsonb
     OR admin_fields_test.setting(p, 'app_wristband_url') IS DISTINCT FROM '"https://festival.example/w"'::jsonb
     OR admin_fields_test.setting(p, 'app_backend_url') IS DISTINCT FROM '"https://festival-2.supabase.co"'::jsonb
     OR admin_fields_test.setting(p, 'app_backend_anon_key') IS DISTINCT FROM '"rotated"'::jsonb
     OR admin_fields_test.setting(p, 'app_push_public_key') IS DISTINCT FROM '"festival-push"'::jsonb
     OR admin_fields_test.setting(p, 'app_published_url') IS DISTINCT FROM '"https://app.festival.example"'::jsonb
     OR admin_fields_test.setting(p, 'app_manage_url') IS DISTINCT FROM '"https://staff.festival.example"'::jsonb
     OR admin_fields_test.setting(p, 'ticket_db_url') IS DISTINCT FROM '"libsql://sdc-tickets-a2-org.turso.io"'::jsonb
     OR admin_fields_test.setting(p, 'app_tickets') IS DISTINCT FROM 'true'::jsonb
     OR admin_fields_test.setting(p, 'ticket_stripe_account') IS DISTINCT FROM '"acct_1Fest"'::jsonb
     OR admin_fields_test.setting(p, 'ticket_fee_fixed') IS DISTINCT FROM '30'::jsonb
     OR admin_fields_test.setting(p, 'app_mode') IS DISTINCT FROM 'false'::jsonb
     OR admin_fields_test.setting(p, 'app_notifications') IS DISTINCT FROM 'true'::jsonb
     OR (SELECT meta_title FROM public.page_settings WHERE page_id = p) IS DISTINCT FROM 'Owner title' THEN
    RAISE EXCEPTION 'unexpected final settings: %', (SELECT settings FROM public.page_settings WHERE page_id = p);
  END IF;
END $$;

ROLLBACK;
