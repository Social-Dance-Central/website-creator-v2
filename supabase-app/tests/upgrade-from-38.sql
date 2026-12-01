-- After upgrade-from-38-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-38 festival project to schema 39 (surveys).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 39) THEN
    RAISE EXCEPTION 'upgrade did not record schema 39';
  END IF;
  IF to_regclass('public.surveys') IS NULL OR to_regclass('public.survey_submissions') IS NULL
     OR to_regclass('public.survey_responses') IS NULL THEN
    RAISE EXCEPTION 'the survey tables are missing after the upgrade';
  END IF;
  IF (SELECT kind || ':' || points FROM public.pool_questions WHERE poll_id = 'choreo') <> 'vote:0'
     OR (SELECT team FROM public.pool_options WHERE poll_id = 'choreo' AND option_id = 'mischief') <> 'spinvokers' THEN
    RAISE EXCEPTION 'the upgrade changed an existing vote question';
  END IF;
  INSERT INTO public.surveys (survey_id) VALUES ('upgrade-survey');
  DELETE FROM public.surveys WHERE survey_id = 'upgrade-survey';
END;
$$;
SELECT 'app schema upgrade (38 → 39) tests passed';
