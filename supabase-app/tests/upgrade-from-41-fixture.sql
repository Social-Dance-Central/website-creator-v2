-- A festival project at schema 41 (migrations 0001–0041 only): a published survey with two
-- anonymous responses, and a quiz whose right option carries a team value of 0 with an answer
-- already locked under the schema-41 rule.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 41 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-41 project';
  END IF;
END;
$$;
INSERT INTO public.surveys (survey_id, title, points, open, definition)
  VALUES ('s41', 'Feedback', 1, true, '{"steps": [{"id": "a", "questions": [{"id": "overall", "type": "rating"}]}]}');
INSERT INTO public.survey_responses (survey_id, answers) VALUES ('s41', '{"overall": 4}');
INSERT INTO public.survey_responses (survey_id, answers) VALUES ('s41', '{"overall": 5}');
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('c0000000-0000-4000-8000-000000000041', 'quiz41@fest.test', now(), false);
INSERT INTO public.attendees (name, team, user_id) VALUES ('Quinn FortyOne', 'Eledancers', 'c0000000-0000-4000-8000-000000000041');
INSERT INTO public.pool_options (poll_id, option_id, points, team_points)
  VALUES ('q41', 'right', 1, '{"eledancers": 0}'), ('q41', 'wrong', 0, '{}');
INSERT INTO public.poll_votes (user_id, poll_id, option_id, correct)
  VALUES ('c0000000-0000-4000-8000-000000000041', 'q41', 'right', false);
