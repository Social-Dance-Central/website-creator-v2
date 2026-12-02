-- After upgrade-from-40-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-40 festival project to schema 41 (parallel answers, bounded class scans).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 41) THEN
    RAISE EXCEPTION 'upgrade did not record schema 41';
  END IF;
  IF (SELECT class_points FROM public.points_settings WHERE id) <> 12
     OR (SELECT class_points_max FROM public.points_settings WHERE id) <> 50 THEN
    RAISE EXCEPTION 'the upgrade must keep the class points and add a maximum of 50';
  END IF;
  -- Awards and locked answers from before are kept as they were (an old 120-point scan stays).
  IF (SELECT count(*) FROM public.points_awards WHERE session_ref = 'sched/big' AND points = 120) <> 1
     OR (SELECT count(*) FROM public.poll_votes WHERE poll_id = 'q40' AND option_id = 'b' AND correct = false) <> 1 THEN
    RAISE EXCEPTION 'the upgrade changed an existing award or answer';
  END IF;
  IF to_regprocedure('public.score_class(text,text,text,text,timestamptz,timestamptz,uuid,timestamptz,int,int,int)') IS NULL
     OR to_regprocedure('public.answer_poll(text,text)') IS NULL
     OR to_regprocedure('public.answer_poll_text(text,text)') IS NULL THEN
    RAISE EXCEPTION 'the upgrade changed a function signature the published apps call';
  END IF;
END;
$$;
SELECT 'app schema upgrade (40 → 41) tests passed';
