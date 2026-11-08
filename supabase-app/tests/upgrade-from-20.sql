-- After upgrade-from-20-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-20 festival project to schema 21 (door and score roles, scored points).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 21) THEN
    RAISE EXCEPTION 'upgrade did not record schema 21';
  END IF;
  IF (SELECT array_agg(email || ':' || role ORDER BY email) FROM public.app_organizers)
     IS DISTINCT FROM ARRAY['door1@fest.test:door', 'door2@fest.test:door', 'org@fest.test:admin'] THEN
    RAISE EXCEPTION 'staff did not become door: %', (SELECT array_agg(email || ':' || role ORDER BY email) FROM public.app_organizers);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.points_awards WHERE points = 7 AND reason = 'Battle' AND kind = 'manual' AND client_ref = 'd0000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'the upgrade changed an award';
  END IF;
  IF (SELECT class_points FROM public.points_settings) IS DISTINCT FROM 10 THEN
    RAISE EXCEPTION 'a class gives 10 points until an admin says otherwise';
  END IF;
END;
$$;
SELECT 'app schema upgrade (20 → 21) tests passed';
