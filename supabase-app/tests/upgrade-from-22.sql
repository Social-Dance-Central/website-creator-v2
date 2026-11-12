-- After upgrade-from-22-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-22 festival project to schema 23 (door staff give a friend's ticket).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 23) THEN
    RAISE EXCEPTION 'upgrade did not record schema 23';
  END IF;
  IF to_regprocedure('public.organizer_set_assigned_email(uuid,text)') IS NULL
     OR has_function_privilege('anon', 'public.organizer_set_assigned_email(uuid,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.organizer_set_assigned_email(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'organizer_set_assigned_email is missing, open to anon or closed to signed-in sessions';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.attendees WHERE name = 'Fay Friend' AND assigned_email = 'fay@fest.test')
     OR NOT EXISTS (SELECT 1 FROM public.app_organizers WHERE email = 'door1@fest.test' AND role = 'door') THEN
    RAISE EXCEPTION 'the upgrade changed a given email or a team member';
  END IF;
END;
$$;
SELECT 'app schema upgrade (22 → 23) tests passed';
