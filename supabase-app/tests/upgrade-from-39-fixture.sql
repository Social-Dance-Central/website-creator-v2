-- A festival project at schema 39 (migrations 0001–0039 only): a published survey with one
-- submission from an account that earned its team the point, from before anonymous answers.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 39 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-39 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('c0000000-0000-4000-8000-000000000039', 'survey39@fest.test', now(), false);
INSERT INTO public.surveys (survey_id, title, points, definition) VALUES ('fb', 'Feedback', 1, '{"steps": []}');
INSERT INTO public.survey_submissions (user_id, survey_id, team, points)
  VALUES ('c0000000-0000-4000-8000-000000000039', 'fb', 'Eledancers', 1);
INSERT INTO public.survey_responses (survey_id, answers) VALUES ('fb', '{"overall": 5}');
