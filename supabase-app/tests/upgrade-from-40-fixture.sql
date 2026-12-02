-- A festival project at schema 40 (migrations 0001–0040 only): its own class points, one class
-- award, and a locked quiz answer, from before the schema-41 bounds.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 40 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-40 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('c0000000-0000-4000-8000-000000000040', 'quiz40@fest.test', now(), false);
INSERT INTO public.attendees (name, team, user_id) VALUES ('Quinn Forty', 'Eledancers', 'c0000000-0000-4000-8000-000000000040');
UPDATE public.points_settings SET class_points = 12;
INSERT INTO public.points_awards (attendee_id, points, reason, kind, session_ref, room, slot_start, slot_end)
  SELECT id, 120, 'Room A · Big class', 'class', 'sched/big', 'Room A', now() - interval '2 hours', now() - interval '1 hour'
  FROM public.attendees WHERE name = 'Quinn Forty';
INSERT INTO public.poll_votes (user_id, poll_id, option_id, correct)
  VALUES ('c0000000-0000-4000-8000-000000000040', 'q40', 'b', false);
