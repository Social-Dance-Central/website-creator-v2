-- After upgrade-from-7-fixture.sql and the full setup.sql: upgrading a live
-- schema-7 festival project to schema 8 (organizers must sign in with a code).
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 8 THEN
    RAISE EXCEPTION 'upgrade did not record schema 8';
  END IF;
  IF (SELECT count(*) FROM public.app_organizers) <> 1 OR (SELECT count(*) FROM public.attendees) <> 1 THEN
    RAISE EXCEPTION 'upgrade lost organizers or attendees';
  END IF;
  -- Still a pinned SECURITY DEFINER function, closed to signed-out visitors.
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.is_app_organizer()'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.is_app_organizer()'::regprocedure
                    AND proconfig @> ARRAY['search_path=public, pg_temp']) THEN
    RAISE EXCEPTION 'is_app_organizer must stay SECURITY DEFINER with a pinned search_path';
  END IF;
  IF has_function_privilege('anon', 'public.is_app_organizer()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.is_app_organizer()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.is_app_organizer()', 'EXECUTE') THEN
    RAISE EXCEPTION 'is_app_organizer grants changed by the upgrade';
  END IF;
END;
$$;

SET ROLE authenticated;
-- The same password session is no longer an organizer and sees no attendees…
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000001","is_anonymous":false,"amr":[{"method":"password","timestamp":1}]}', false);
DO $$
BEGIN
  IF public.is_app_organizer() OR (SELECT count(*) FROM public.attendees) <> 0 THEN
    RAISE EXCEPTION 'a password session is still an organizer after the upgrade';
  END IF;
END;
$$;
-- …while the organizer's code session keeps working.
SELECT set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000001","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
DO $$
BEGIN
  IF NOT public.is_app_organizer() OR (SELECT count(*) FROM public.attendees) <> 1 THEN
    RAISE EXCEPTION 'a code session lost organizer rights in the upgrade';
  END IF;
END;
$$;
RESET ROLE;
SELECT 'app schema upgrade (7 → 8) tests passed';
