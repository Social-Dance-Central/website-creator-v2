-- A festival project at schema 11 (migrations 0001–0011 only), before attendee rows
-- refused password sessions: an attendee account with a bookmark and a device, an
-- anonymous attendee, and a subscription stored with a push key longer than schema 12
-- accepts (schema 1 allowed 256). scripts/test-db-security.sh then runs the full
-- setup.sql and upgrade-from-11.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 11 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-11 project';
  END IF;
  IF to_regprocedure('public.is_trusted_attendee_session()') IS NOT NULL THEN
    RAISE EXCEPTION 'fixture: a schema-11 project has no trusted-session check';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('eb000000-0000-4000-8000-000000000001', 'dancer@fest.test', now(), false),
  ('eb000000-0000-4000-8000-000000000002', NULL, NULL, true);
INSERT INTO public.bookmarks (user_id, session_id) VALUES
  ('eb000000-0000-4000-8000-000000000001', 'sec-11/s-1'),
  ('eb000000-0000-4000-8000-000000000002', 'sec-11/s-2');
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) VALUES
  ('eb000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/account-phone', 'p', 'x', 'phone'),
  ('eb000000-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/oversized-key', repeat('p', 150), repeat('a', 40), 'old');
-- At schema 11 a password session of the account still reads its rows (what schema 12 closes).
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'eb000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"eb000000-0000-4000-8000-000000000001","is_anonymous":false,"amr":[{"method":"password","timestamp":1}]}', false);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookmarks) <> 1 THEN
    RAISE EXCEPTION 'fixture: at schema 11 a password session reads the account''s bookmarks';
  END IF;
END;
$$;
RESET ROLE;
