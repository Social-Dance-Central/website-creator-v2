-- After upgrade-from-19-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-19 festival project to schema 20 (a points award sent twice counts once).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 20) THEN
    RAISE EXCEPTION 'upgrade did not record schema 20';
  END IF;
  IF to_regprocedure('public.award_points(uuid,int,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'the 3-argument award_points is still there';
  END IF;
  IF to_regprocedure('public.award_points(uuid,int,text,uuid)') IS NULL
     OR has_function_privilege('anon', 'public.award_points(uuid,int,text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'award_points is missing or open to anon';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.points_awards WHERE points = 7 AND reason = 'Battle' AND client_ref IS NULL) THEN
    RAISE EXCEPTION 'the upgrade changed an award';
  END IF;
END;
$$;
SELECT 'app schema upgrade (19 → 20) tests passed';
