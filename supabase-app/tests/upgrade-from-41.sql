-- After upgrade-from-41-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-41 festival project to schema 42 (quiz correctness from the option's own points,
-- survey answer checks, the 5000-response ceiling and the bounded report).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 42) THEN
    RAISE EXCEPTION 'upgrade did not record schema 42';
  END IF;
  -- The existing responses are kept as they were and numbered, in the order they were stored.
  IF (SELECT array_agg(answers ORDER BY seq) FROM public.survey_responses WHERE survey_id = 's41')
       IS DISTINCT FROM ARRAY['{"overall": 4}'::jsonb, '{"overall": 5}'::jsonb]
     OR EXISTS (SELECT 1 FROM public.survey_responses WHERE seq IS NULL) THEN
    RAISE EXCEPTION 'the upgrade changed or failed to number the existing survey responses';
  END IF;
  -- A locked quiz answer is history: the upgrade does not rewrite it.
  IF (SELECT count(*) FROM public.poll_votes WHERE poll_id = 'q41' AND option_id = 'right' AND correct = false) <> 1 THEN
    RAISE EXCEPTION 'the upgrade changed an existing answer';
  END IF;
  IF to_regprocedure('public.answer_poll(text,text)') IS NULL
     OR to_regprocedure('public.submit_survey(text,jsonb)') IS NULL
     OR to_regprocedure('public.survey_status(text)') IS NULL
     OR to_regprocedure('public.survey_report()') IS NULL THEN
    RAISE EXCEPTION 'the upgrade changed a function signature the published apps call';
  END IF;
END;
$$;
-- A response stored after the upgrade is numbered after the old ones.
INSERT INTO public.survey_responses (survey_id, answers) VALUES ('s41', '{"overall": 3}');
DO $$
BEGIN
  IF (SELECT answers FROM public.survey_responses WHERE survey_id = 's41' ORDER BY seq DESC LIMIT 1) <> '{"overall": 3}'::jsonb THEN
    RAISE EXCEPTION 'a new response must be the latest';
  END IF;
END;
$$;
SELECT 'app schema upgrade (41 → 42) tests passed';
