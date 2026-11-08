-- After upgrade-from-18-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-18 festival project to schema 19 (admins handle the given email).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 19) THEN
    RAISE EXCEPTION 'upgrade did not record schema 19';
  END IF;
  IF to_regprocedure('public.organizer_set_assigned_email(uuid,text)') IS NULL
     OR has_function_privilege('anon', 'public.organizer_set_assigned_email(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'the admin function is missing or open to anon';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.attendees WHERE name = 'Lia Legacy' AND assigned_email = 'lia@fest.test') THEN
    RAISE EXCEPTION 'the upgrade changed a given email';
  END IF;
END;
$$;
SELECT 'app schema upgrade (18 → 19) tests passed';
