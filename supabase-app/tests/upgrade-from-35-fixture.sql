-- A festival project at schema 35 (migrations 0001–0035 only): one attendee who answered a
-- quiz correctly (schema 35 stored only correct answers, with their award) and a leftover
-- schema-32 poll vote with no award.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 35 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-35 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('c0000000-0000-4000-8000-000000000035', 'solver@fest.test', now(), false),
  ('c0000000-0000-4000-8000-000000000036', 'voter@fest.test', now(), false);
INSERT INTO public.attendees (name, team, user_id) VALUES ('Upg Solver', 'Eledancers', 'c0000000-0000-4000-8000-000000000035');
INSERT INTO public.pool_options (poll_id, option_id, points) VALUES ('quiz', 'right', 1), ('quiz', 'wrong', 0);
INSERT INTO public.poll_votes (user_id, poll_id, option_id) VALUES
  ('c0000000-0000-4000-8000-000000000035', 'quiz', 'right'),
  ('c0000000-0000-4000-8000-000000000036', 'name-the-mascot', 'owly');
INSERT INTO public.points_awards (attendee_id, points, reason, poll_ref)
SELECT id, 1, 'pool:quiz', 'quiz' FROM public.attendees WHERE name = 'Upg Solver';
