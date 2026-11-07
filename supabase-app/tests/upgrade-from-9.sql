-- After upgrade-from-9-fixture.sql and the full setup.sql: upgrading a live
-- schema-9 festival project to schema 10 (announcement types).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 10) THEN
    RAISE EXCEPTION 'upgrade did not record schema 10';
  END IF;
  -- Existing announcements are kept and read as info; nothing else about them changes.
  IF (SELECT count(*) FROM public.announcements) <> 2
     OR (SELECT count(*) FROM public.announcements WHERE kind = 'info') <> 2
     OR (SELECT sent_at IS NULL FROM public.announcements WHERE id = 'e9100000-0000-4000-8000-000000000001')
     OR (SELECT body FROM public.announcements WHERE id = 'e9100000-0000-4000-8000-000000000001') IS DISTINCT FROM 'First floor' THEN
    RAISE EXCEPTION 'upgrade lost announcements, changed them, or did not default their kind to info';
  END IF;
  -- Grants: organizers write the kind (and still never sent_at / created_by); anon only reads.
  IF NOT has_column_privilege('authenticated', 'public.announcements', 'kind', 'INSERT,UPDATE')
     OR has_column_privilege('authenticated', 'public.announcements', 'sent_at', 'INSERT,UPDATE')
     OR has_column_privilege('authenticated', 'public.announcements', 'created_by', 'INSERT,UPDATE')
     OR has_table_privilege('anon', 'public.announcements', 'INSERT,UPDATE,DELETE')
     OR NOT has_table_privilege('anon', 'public.announcements', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.announcements', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'schema 10 grants are wrong after the upgrade';
  END IF;
  -- The organizer check is still schema 8's.
  IF pg_get_functiondef(coalesce(to_regprocedure('public.app_organizer_role()'), 'public.is_app_organizer()'::regprocedure)) NOT LIKE '%amr%' THEN
    RAISE EXCEPTION 'the upgrade brought back the pre-schema-8 organizer check';
  END IF;
END;
$$;

-- An app published before schema 10 reads the inbox with its old columns; a new one also reads the kind.
SET ROLE anon;
DO $$
BEGIN
  IF (SELECT count(*) FROM (SELECT id, title, body, url, publish_at FROM public.announcements) old_app) <> 1
     OR (SELECT kind FROM public.announcements) IS DISTINCT FROM 'info' THEN
    RAISE EXCEPTION 'anon should read exactly the published announcement, old columns and kind alike';
  END IF;
END;
$$;
RESET ROLE;

-- The organizer (a code session) writes typed announcements on upgraded data.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e9000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"e9000000-0000-4000-8000-000000000001","email":"org@fest.test","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
INSERT INTO public.announcements (title, kind) VALUES ('Room 2 closed', 'urgent');
-- An editor from before schema 10 sends no kind: info.
INSERT INTO public.announcements (title) VALUES ('Lunch is served');
UPDATE public.announcements SET kind = 'schedule' WHERE id = 'e9100000-0000-4000-8000-000000000002';
RESET ROLE;
DO $$
BEGIN
  IF (SELECT kind FROM public.announcements WHERE title = 'Room 2 closed') IS DISTINCT FROM 'urgent'
     OR (SELECT kind FROM public.announcements WHERE title = 'Lunch is served') IS DISTINCT FROM 'info'
     OR (SELECT kind FROM public.announcements WHERE id = 'e9100000-0000-4000-8000-000000000002') IS DISTINCT FROM 'schedule' THEN
    RAISE EXCEPTION 'organizer kind writes did not land on upgraded data';
  END IF;
END;
$$;
SELECT 'app schema upgrade (9 → 10) tests passed';
