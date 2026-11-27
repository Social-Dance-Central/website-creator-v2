-- After upgrade-from-30-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-30 festival project to schema 31 (a configurable class scan window).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 31) THEN
    RAISE EXCEPTION 'upgrade did not record schema 31';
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
  -- score_class now takes the scan-window arguments, and the 9-arg version is gone.
  IF to_regprocedure('public.score_class(text,text,text,text,timestamptz,timestamptz,uuid,timestamptz,int)') IS NOT NULL THEN
    RAISE EXCEPTION 'the 9-argument score_class is still there';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'score_class'
      AND 'p_before' = ANY (p.proargnames) AND 'p_after' = ANY (p.proargnames)
  ) THEN
    RAISE EXCEPTION 'score_class is missing the scan-window arguments';
  END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'score_class') <> 1 THEN
    RAISE EXCEPTION 'expected exactly one score_class function after upgrade';
  END IF;
END;
$$;
SELECT 'app schema upgrade (30 → 31) tests passed';
