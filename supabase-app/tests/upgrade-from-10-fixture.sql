-- A festival project at schema 10 (migrations 0001–0010 only), before attendee
-- accounts: one anonymous attendee already has 10 devices (the old row cap) and
-- bookmarks. scripts/test-db-security.sh then runs the full setup.sql and
-- upgrade-from-10.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 10 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-10 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('ea000000-0000-4000-8000-000000000001', NULL, NULL, true);
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, last_seen_at)
  SELECT 'ea000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/before-11-' || g, 'p', 'x', now() - g * interval '1 day'
  FROM generate_series(1, 10) g;
INSERT INTO public.bookmarks (user_id, session_id) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'sec-10/s-1'),
  ('ea000000-0000-4000-8000-000000000001', 'sec-10/s-2');
