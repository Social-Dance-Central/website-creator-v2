-- After upgrade-from-39-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-39 festival project to schema 40 (surveys without sign-in).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 40) THEN
    RAISE EXCEPTION 'upgrade did not record schema 40';
  END IF;
  IF (SELECT count(*) FROM public.survey_submissions WHERE survey_id = 'fb' AND points = 1 AND team = 'Eledancers') <> 1
     OR (SELECT count(*) FROM public.survey_responses WHERE survey_id = 'fb') <> 1
     OR (SELECT points FROM public.surveys WHERE survey_id = 'fb') <> 1 THEN
    RAISE EXCEPTION 'the upgrade changed an existing survey or its submissions';
  END IF;
END;
$$;
SELECT 'app schema upgrade (39 → 40) tests passed';
