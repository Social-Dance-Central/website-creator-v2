-- After upgrade-from-31-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-31 festival project to schema 32 (a special event can let the score team give its points).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 32) THEN
    RAISE EXCEPTION 'upgrade did not record schema 32';
  END IF;
  -- The chosen class points are untouched.
  IF (SELECT class_points FROM public.points_settings WHERE id) <> 7 THEN
    RAISE EXCEPTION 'the upgrade changed the class points';
  END IF;
  -- Existing team members keep their roles.
  IF (SELECT array_agg(email || ':' || role ORDER BY email) FROM public.app_organizers WHERE email LIKE 'upg-%')
     IS DISTINCT FROM ARRAY['upg-admin@fest.test:admin', 'upg-doorscore@fest.test:door_score'] THEN
    RAISE EXCEPTION 'the upgrade changed existing roles';
  END IF;
  -- The new flag exists and existing events stay admin-only (score_allowed defaults false).
  IF (SELECT bool_or(score_allowed) FROM public.points_events WHERE name = 'Old Battle') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'the upgrade did not default existing events to admin-only';
  END IF;
  -- save_points_event now takes the score-allowed argument, and the 4-argument version is gone.
  IF to_regprocedure('public.save_points_event(uuid,text,int,boolean)') IS NOT NULL THEN
    RAISE EXCEPTION 'the 4-argument save_points_event is still there';
  END IF;
  IF to_regprocedure('public.save_points_event(uuid,text,int,boolean,boolean)') IS NULL THEN
    RAISE EXCEPTION 'save_points_event is missing the score-allowed argument';
  END IF;
END;
$$;
SELECT 'app schema upgrade (31 → 32) tests passed';
