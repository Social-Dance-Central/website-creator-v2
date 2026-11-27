-- After upgrade-from-29-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-29 festival project to schema 30 (a class can give its own point amount).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 30) THEN
    RAISE EXCEPTION 'upgrade did not record schema 30';
  END IF;
  -- The chosen class points are untouched (the global default still drives a plain class).
  IF (SELECT class_points FROM public.points_settings WHERE id) <> 7 THEN
    RAISE EXCEPTION 'the upgrade changed the class points';
  END IF;
  -- Existing team members keep their roles — including a door_score member, which the
  -- re-run of the schema-16/21 constraints must not reject.
  IF (SELECT array_agg(email || ':' || role ORDER BY email) FROM public.app_organizers WHERE email LIKE 'upg-%')
     IS DISTINCT FROM ARRAY['upg-admin@fest.test:admin', 'upg-doorscore@fest.test:door_score', 'upg-score@fest.test:score'] THEN
    RAISE EXCEPTION 'the upgrade changed existing roles';
  END IF;
  -- score_class now takes a per-session points override, and the old overload is gone.
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'score_class' AND 'p_points' = ANY (p.proargnames)
  ) THEN
    RAISE EXCEPTION 'score_class is missing the p_points override';
  END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'score_class') <> 1 THEN
    RAISE EXCEPTION 'expected exactly one score_class function after upgrade';
  END IF;
END;
$$;
SELECT 'app schema upgrade (29 → 30) tests passed';
