-- After upgrade-from-15-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-15 festival project to schema 16 (the attendee's own public profile).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 16) THEN
    RAISE EXCEPTION 'upgrade did not record schema 16';
  END IF;
  IF (SELECT name FROM public.public_profile('7K3M9QX2')) IS DISTINCT FROM 'Lia Legacy'
     OR public.public_profile_card('7K3M9QX2') ->> 'team' IS DISTINCT FROM 'Piroufae'
     OR (SELECT public_name IS NOT NULL OR NOT profile_public FROM public.attendees WHERE name = 'Lia Legacy') THEN
    RAISE EXCEPTION 'the upgrade changed a public profile';
  END IF;
  IF (SELECT count(*) FROM pg_proc WHERE proname = 'public_profile' AND pronamespace = 'public'::regnamespace) <> 1 THEN
    RAISE EXCEPTION 'public_profile exists more than once';
  END IF;
END;
$$;
DO $$
BEGIN
  IF (SELECT role FROM public.app_organizers WHERE email = 'org@fest.test') IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'an organizer from before schema 16 must be an admin';
  END IF;
END;
$$;
SELECT 'app schema upgrade (15 → 16) tests passed';
