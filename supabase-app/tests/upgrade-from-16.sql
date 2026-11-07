-- After upgrade-from-16-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-16 festival project to schema 17 (only an admin unlinks).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 17) THEN
    RAISE EXCEPTION 'upgrade did not record schema 17';
  END IF;
  IF to_regprocedure('public.unlink_my_pass()') IS NOT NULL THEN
    RAISE EXCEPTION 'the attendee unlink survived the upgrade';
  END IF;
  IF to_regprocedure('public.organizer_unlink_account(uuid)') IS NULL
     OR has_function_privilege('anon', 'public.organizer_unlink_account(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'the admin unlink is missing or open to anon';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.attendees WHERE name = 'Lia Legacy' AND team = 'Piroufae') THEN
    RAISE EXCEPTION 'the upgrade changed a person';
  END IF;
END;
$$;
SELECT 'app schema upgrade (16 → 17) tests passed';
