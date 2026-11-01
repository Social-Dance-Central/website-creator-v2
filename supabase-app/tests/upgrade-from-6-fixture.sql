-- A festival project at schema 6 (migrations 0001–0006 only), before the schema-7
-- upgrade: bookmarks took any session id (no app wrote them yet) and reminders_sent
-- had no claim function. scripts/test-db-security.sh then runs the full setup.sql
-- and upgrade-from-6.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 6 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-6 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('d1000000-0000-4000-8000-000000000001', NULL, NULL, true);
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES
  ('d1000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/legacy', 'p', 'x');
INSERT INTO public.bookmarks (user_id, session_id) VALUES
  ('d1000000-0000-4000-8000-000000000001', 'legacy session id'),
  ('d1000000-0000-4000-8000-000000000001', 'sec-9/s-9');
INSERT INTO public.reminders_sent (user_id, session_id) VALUES
  ('d1000000-0000-4000-8000-000000000001', 'legacy session id');
