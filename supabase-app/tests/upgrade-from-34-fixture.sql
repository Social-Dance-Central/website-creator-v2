-- A festival project at schema 34 (migrations 0001–0034 only): an attendee who voted under
-- the old poll, from before the vote became a points pool. The upgrade must keep that row.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 34 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-34 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('c0000000-0000-4000-8000-000000000034', 'voter@fest.test', now(), false);
INSERT INTO public.poll_votes (user_id, poll_id, option_id) VALUES
  ('c0000000-0000-4000-8000-000000000034', 'name-the-mascot', 'owly');
