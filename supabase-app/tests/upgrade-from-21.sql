-- After upgrade-from-21-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-21 festival project to schema 22 (a class gives points only around its start).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 22) THEN
    RAISE EXCEPTION 'upgrade did not record schema 22';
  END IF;
  IF to_regprocedure('public.score_class(text,text,text,text,timestamptz,timestamptz,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'the 7-argument score_class is still there';
  END IF;
  IF to_regprocedure('public.score_class(text,text,text,text,timestamptz,timestamptz,uuid,timestamptz,int,int,int)') IS NULL
     OR has_function_privilege('anon', 'public.score_class(text,text,text,text,timestamptz,timestamptz,uuid,timestamptz,int,int,int)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.score_class(text,text,text,text,timestamptz,timestamptz,uuid,timestamptz,int,int,int)', 'EXECUTE') THEN
    RAISE EXCEPTION 'score_class is missing, open to anon or closed to signed-in sessions';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.points_awards WHERE kind = 'class' AND session_ref = 'sched/s1' AND points = 10)
     OR NOT EXISTS (SELECT 1 FROM public.app_organizers WHERE email = 'score1@fest.test' AND role = 'score') THEN
    RAISE EXCEPTION 'the upgrade changed an award or a team member';
  END IF;
END;
$$;
SELECT 'app schema upgrade (21 → 22) tests passed';
