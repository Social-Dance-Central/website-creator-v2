-- After upgrade-from-28-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-28 festival project to schema 29 (the Door + Score role).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 29) THEN
    RAISE EXCEPTION 'upgrade did not record schema 29';
  END IF;
  -- Existing team members keep their roles.
  IF (SELECT array_agg(email || ':' || role ORDER BY email) FROM public.app_organizers WHERE email LIKE 'upg-%')
     IS DISTINCT FROM ARRAY['upg-admin@fest.test:admin', 'upg-door@fest.test:door', 'upg-score@fest.test:score'] THEN
    RAISE EXCEPTION 'the upgrade changed existing roles';
  END IF;
  -- The new role is allowed, an unknown one still is not.
  UPDATE public.app_organizers SET role = 'door_score' WHERE email = 'upg-door@fest.test';
  BEGIN
    UPDATE public.app_organizers SET role = 'judge' WHERE email = 'upg-score@fest.test';
    RAISE EXCEPTION 'an unknown role was allowed';
  EXCEPTION
    WHEN check_violation THEN NULL;
  END;
END;
$$;
SELECT 'app schema upgrade (28 → 29) tests passed';
