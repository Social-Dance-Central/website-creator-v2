-- A festival project at schema 8 (migrations 0001–0008 only), before the schema-9
-- upgrade: subscriptions carry no push key, register_push_subscription() takes four
-- arguments and claim_session_reminders() claims every due row in one call.
-- scripts/test-db-security.sh then runs the full setup.sql and upgrade-from-8.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 8 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-8 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('e8000000-0000-4000-8000-000000000001', NULL, NULL, true),
  ('e8000000-0000-4000-8000-000000000002', NULL, NULL, true),
  ('e8000000-0000-4000-8000-000000000003', NULL, NULL, true);
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES
  ('e8000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/before-9-a', 'p', 'x'),
  ('e8000000-0000-4000-8000-000000000002', 'https://web.push.apple.com/before-9-b', 'p', 'x'),
  ('e8000000-0000-4000-8000-000000000003', 'https://web.push.apple.com/before-9-c', 'p', 'x');
INSERT INTO public.bookmarks (user_id, session_id) VALUES
  ('e8000000-0000-4000-8000-000000000001', 'sec-8/s-1'),
  ('e8000000-0000-4000-8000-000000000002', 'sec-8/s-1'),
  ('e8000000-0000-4000-8000-000000000003', 'sec-8/s-1');
-- One reminder already sent before the upgrade.
SET ROLE service_role;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.claim_session_reminders(ARRAY['sec-8/none'])) <> 0 THEN
    RAISE EXCEPTION 'fixture: schema 8 claim should find nothing for an unbookmarked session';
  END IF;
END;
$$;
RESET ROLE;
INSERT INTO public.reminders_sent (user_id, session_id) VALUES ('e8000000-0000-4000-8000-000000000001', 'sec-8/s-1');
