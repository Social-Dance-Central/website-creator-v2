-- A festival project at schema 36 (migrations 0001–0036 only): a published quiz and one
-- locked answer, from before questions could carry explanations or be free text.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 36 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-36 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('c0000000-0000-4000-8000-000000000037', 'answerer@fest.test', now(), false);
INSERT INTO public.attendees (name, team, user_id) VALUES ('Upg Answerer', 'Piroufae', 'c0000000-0000-4000-8000-000000000037');
INSERT INTO public.pool_options (poll_id, option_id, points) VALUES ('quiz', 'right', 1), ('quiz', 'wrong', 0);
INSERT INTO public.poll_votes (user_id, poll_id, option_id, correct) VALUES
  ('c0000000-0000-4000-8000-000000000037', 'quiz', 'wrong', false);
