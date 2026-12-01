-- Authorization invariants of the festival app schema (supabase-app/migrations),
-- against REAL PostgreSQL. Fails with a nonzero psql exit on any violation.
CREATE SCHEMA test_support;
CREATE FUNCTION test_support.assert_true(actual boolean, message text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM true THEN RAISE EXCEPTION '%', message; END IF;
END;
$$;
CREATE FUNCTION test_support.assert_denied(statement text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN;
  END;
  RAISE EXCEPTION 'Expected SQLSTATE 42501 from: %', statement;
END;
$$;
-- Act as a signed-in user with the session GoTrue issues: auth.uid(), the JWT's
-- is_anonymous claim and its amr (how the session was established). An anonymous
-- sign-in carries [{"method":"anonymous"}]; everyone else here signed in with an
-- emailed code, [{"method":"otp"}] (the shape GoTrue v2.197 puts in the token).
CREATE FUNCTION test_support.act_amr(uid uuid, anonymous boolean, amr jsonb)
RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', uid::text, false),
         set_config('request.jwt.claims',
           (jsonb_build_object('sub', uid, 'is_anonymous', anonymous)
             || CASE WHEN amr IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('amr', amr) END)::text, false);
$$;
CREATE FUNCTION test_support.act(uid uuid, anonymous boolean)
RETURNS void LANGUAGE sql AS $$
  SELECT test_support.act_amr(uid, anonymous, jsonb_build_array(jsonb_build_object(
    'method', CASE WHEN anonymous THEN 'anonymous' ELSE 'otp' END, 'timestamp', 1793571369)));
$$;
GRANT USAGE ON SCHEMA test_support TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA test_support TO anon, authenticated, service_role;

INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('a0000000-0000-4000-8000-000000000001', NULL, NULL, true),                         -- attendee A
  ('a0000000-0000-4000-8000-000000000002', NULL, NULL, true),                         -- attendee B
  ('a0000000-0000-4000-8000-000000000003', 'Org@Fest.test', now(), false),            -- organizer
  ('a0000000-0000-4000-8000-000000000004', 'someone@fest.test', now(), false),        -- signed in, not listed
  ('a0000000-0000-4000-8000-000000000005', 'pending@fest.test', NULL, false),         -- listed, email unconfirmed
  ('a0000000-0000-4000-8000-000000000006', 'anon-listed@fest.test', now(), true);     -- listed, but anonymous
INSERT INTO public.app_organizers (email) VALUES
  ('org@fest.test'), ('pending@fest.test'), ('anon-listed@fest.test');

-- Static guarantees: RLS on every public table; no client access to service-only tables.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') LOOP
    PERFORM test_support.assert_true(
      (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass), 'RLS off on ' || t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['app_organizers', 'reminders_sent'] LOOP
    PERFORM test_support.assert_true(
      NOT has_table_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege('authenticated', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE'),
      t || ' must be service-role only');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['announcement_deliveries', 'app_schema_version'] LOOP
    PERFORM test_support.assert_true(
      NOT has_table_privilege('anon', 'public.' || t, 'INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege('authenticated', 'public.' || t, 'INSERT,UPDATE,DELETE'),
      t || ' must not be client-writable');
  END LOOP;
  PERFORM test_support.assert_true(
    NOT has_table_privilege('anon', 'public.announcements', 'INSERT,UPDATE,DELETE'), 'anon cannot write announcements');
  PERFORM test_support.assert_true(
    NOT has_column_privilege('authenticated', 'public.announcements', 'sent_at', 'INSERT,UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.announcements', 'created_by', 'INSERT,UPDATE'),
    'organizers cannot set sent_at / created_by');
  -- Schema 10: organizers write the announcement type; anon never does.
  PERFORM test_support.assert_true(
    has_column_privilege('authenticated', 'public.announcements', 'kind', 'INSERT,UPDATE')
    AND NOT has_column_privilege('anon', 'public.announcements', 'kind', 'INSERT,UPDATE')
    AND has_column_privilege('anon', 'public.announcements', 'kind', 'SELECT'),
    'organizers write the announcement kind; everyone reads it');
  PERFORM test_support.assert_true(
    NOT has_function_privilege('anon', 'public.app_rls_status()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.app_rls_status()', 'EXECUTE')
    AND has_function_privilege('service_role', 'public.app_rls_status()', 'EXECUTE'),
    'app_rls_status is service-role only');
  PERFORM test_support.assert_true(
    NOT has_function_privilege('anon', 'public.register_push_subscription(text,text,text,text,text)', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.register_push_subscription(text,text,text,text,text)', 'EXECUTE'),
    'anon cannot register push subscriptions');
  -- Schema 9 replaced the 4-argument version (two overloads would make PostgREST refuse the call).
  PERFORM test_support.assert_true(
    to_regprocedure('public.register_push_subscription(text,text,text,text)') IS NULL
    AND to_regprocedure('public.claim_session_reminders(text[])') IS NULL,
    'the pre-schema-9 overloads are gone');
  -- Schema 6: profiles are private by default, and organizers cannot publish them.
  PERFORM test_support.assert_true(
    (SELECT column_default FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'attendees' AND column_name = 'profile_public') = 'false',
    'profile_public defaults to false');
  PERFORM test_support.assert_true(
    NOT has_column_privilege('authenticated', 'public.attendees', 'profile_public', 'INSERT')
    AND NOT has_column_privilege('authenticated', 'public.attendees', 'profile_public', 'UPDATE')
    AND has_column_privilege('authenticated', 'public.attendees', 'name', 'INSERT,UPDATE'),
    'organizers write attendees but never profile_public');
  PERFORM test_support.assert_true(
    NOT has_function_privilege('anon', 'public.organizer_push_stats()', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.organizer_push_stats()', 'EXECUTE'),
    'organizer_push_stats is for signed-in callers only (it answers organizers)');
  -- Attendees (schema 2): organizers only; the trigger owns the timestamps and created_by.
  PERFORM test_support.assert_true(
    NOT has_table_privilege('anon', 'public.attendees', 'SELECT,INSERT,UPDATE,DELETE'), 'anon has no access to attendees');
  PERFORM test_support.assert_true(
    NOT has_column_privilege('authenticated', 'public.attendees', 'created_by', 'INSERT,UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.attendees', 'created_at', 'INSERT,UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.attendees', 'updated_at', 'INSERT,UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.attendees', 'wristband_attached_at', 'INSERT,UPDATE'),
    'organizers cannot set attendee bookkeeping columns');
  PERFORM test_support.assert_true(
    has_function_privilege('anon', 'public.public_profile(text)', 'EXECUTE'), 'anon may look up a public profile');
  -- The app server (service_role) needs explicit table privileges on current projects (schema 3).
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') LOOP
    PERFORM test_support.assert_true(
      has_table_privilege('service_role', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE'),
      'service_role lacks table privileges on ' || t);
  END LOOP;
END;
$$;
-- The current schema version: scripts/test-db-security.sh sets :app_version from the highest
-- migration, which scripts/__tests__/app-setup-sql.test.ts ties to EXPECTED_APP_SCHEMA_VERSION.
SELECT test_support.assert_true(
  (SELECT max(version) FROM public.app_schema_version) = :app_version, 'the current schema version is recorded');

-- Service role (the app server): seeds one published and one scheduled announcement.
SET ROLE service_role;
INSERT INTO public.announcements (id, title, publish_at) VALUES
  ('b0000000-0000-4000-8000-000000000001', 'Doors open', now() - interval '1 minute'),
  ('b0000000-0000-4000-8000-000000000002', 'Secret afterparty', now() + interval '1 day');
INSERT INTO public.announcement_deliveries (announcement_id, sent, failed)
  VALUES ('b0000000-0000-4000-8000-000000000001', 10, 1);
SELECT test_support.assert_true(
  (SELECT count(*) = 32 AND bool_and(rls_enabled) FROM public.app_rls_status()), 'app_rls_status reports every table with RLS on');
RESET ROLE;

-- Visitors without a session: published announcements only, nothing else.
SET ROLE anon;
SELECT test_support.assert_true((SELECT count(*) FROM public.announcements) = 1, 'anon sees only published announcements');
-- The inbox read (schema 10): the published one with its type, rows from before the type default to info.
SELECT test_support.assert_true(
  (SELECT kind = 'info' FROM public.announcements WHERE id = 'b0000000-0000-4000-8000-000000000001'),
  'anon reads the kind of a published announcement (default info)');
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.announcements WHERE id = 'b0000000-0000-4000-8000-000000000002'),
  'anon never reads a scheduled announcement, even by id');
SELECT test_support.assert_denied($q$UPDATE public.announcements SET kind = 'urgent'$q$);
SELECT test_support.assert_denied($q$INSERT INTO public.announcements (title) VALUES ('spam')$q$);
SELECT test_support.assert_denied($q$SELECT * FROM public.bookmarks$q$);
SELECT test_support.assert_denied($q$SELECT * FROM public.push_subscriptions$q$);
SELECT test_support.assert_denied($q$SELECT * FROM public.app_organizers$q$);
RESET ROLE;

-- Anonymous attendee A: own bookmarks/subscriptions only.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
INSERT INTO public.bookmarks (session_id) VALUES ('sec-1/s-1'), ('sec-1/s-2');
INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES ('https://fcm.googleapis.com/fcm/send/a', 'p', 'x');
SELECT test_support.assert_denied($q$INSERT INTO public.bookmarks (user_id, session_id) VALUES ('a0000000-0000-4000-8000-000000000002', 'sec-1/forged')$q$);
SELECT test_support.assert_denied($q$INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ('a0000000-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/forged', 'p', 'x')$q$);
-- Schema 6: only the browsers' push services are accepted as endpoints (no blind SSRF).
INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES
  ('https://updates.push.services.mozilla.com/wpush/v2/a', 'p', 'x'),
  ('https://web.push.apple.com/a', 'p', 'x'),
  ('https://wns2-by3p.notify.windows.com/w/?token=a', 'p', 'x');
DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY[
    'https://push.example/a', 'https://169.254.169.254/latest/meta-data/', 'https://fcm.googleapis.com.evil.test/x',
    'https://fcm.googleapis.com@evil.test/x', 'https://evilpush.apple.com/x', 'https://web.push.apple.com:8443/x'
  ] LOOP
    BEGIN
      INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES (bad, 'p', 'x');
      RAISE EXCEPTION 'non-push-service endpoint accepted: %', bad;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
      PERFORM public.register_push_subscription(bad, 'p', 'x');
      RAISE EXCEPTION 'register_push_subscription accepted: %', bad;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
END;
$$;
DELETE FROM public.push_subscriptions WHERE endpoint <> 'https://fcm.googleapis.com/fcm/send/a';
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'an anonymous attendee is not an organizer');
SELECT test_support.assert_true((SELECT count(*) FROM public.announcements) = 1, 'attendee sees only published announcements');
SELECT test_support.assert_denied($q$INSERT INTO public.announcements (title) VALUES ('fake news')$q$);
SELECT test_support.assert_true((SELECT count(*) FROM public.announcement_deliveries) = 0, 'attendee cannot read delivery logs');
SELECT test_support.assert_true((SELECT count(*) FROM public.organizer_push_stats()) = 0, 'attendee gets no push statistics');
SELECT test_support.assert_denied($q$SELECT * FROM public.reminders_sent$q$);
SELECT test_support.assert_denied($q$SELECT * FROM public.app_organizers$q$);
SELECT test_support.assert_denied($q$SELECT * FROM public.app_rls_status()$q$);

-- Attendee B cannot see or touch A's rows, but may reclaim A's push endpoint
-- (same browser, new anonymous session) through the RPC.
SELECT test_support.act('a0000000-0000-4000-8000-000000000002', true);
SELECT test_support.assert_true((SELECT count(*) FROM public.bookmarks) = 0, 'B cannot see A''s bookmarks');
SELECT test_support.assert_true((SELECT count(*) FROM public.push_subscriptions) = 0, 'B cannot see A''s subscriptions');
DELETE FROM public.bookmarks WHERE session_id = 'sec-1/s-1';
UPDATE public.push_subscriptions SET failed_count = 99;
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/a', 'p2', 'y', 'test-agent');
SELECT test_support.assert_true((SELECT count(*) FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/a') = 1, 'B reclaimed the endpoint');
RESET ROLE;
SELECT test_support.assert_true((SELECT count(*) FROM public.bookmarks WHERE user_id = 'a0000000-0000-4000-8000-000000000001') = 2, 'B''s delete did not touch A''s bookmarks');
SELECT test_support.assert_true(
  (SELECT user_id = 'a0000000-0000-4000-8000-000000000002' AND failed_count = 0 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/a'),
  'the endpoint now belongs to B and B''s blind UPDATE did not touch A''s row');

-- Not organizers: a signed-in unlisted user, a listed but unconfirmed email, a listed anonymous user.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'unlisted user is not an organizer');
SELECT test_support.assert_denied($q$INSERT INTO public.announcements (title) VALUES ('nope')$q$);
SELECT test_support.act('a0000000-0000-4000-8000-000000000005', false);
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'unconfirmed email is not an organizer');
SELECT test_support.assert_denied($q$INSERT INTO public.announcements (title) VALUES ('nope')$q$);
SELECT test_support.act('a0000000-0000-4000-8000-000000000006', true);
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'anonymous user is never an organizer');
SELECT test_support.act('a0000000-0000-4000-8000-000000000006', false);
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'a forged is_anonymous=false claim does not beat auth.users');
-- Schema 8: only a session established with an emailed code makes a listed,
-- confirmed user an organizer. A password session for the same account (someone
-- pre-registered the address with a password, or signed it up while "Confirm
-- email" was off) is not, nor is a session without an amr claim or one that only
-- passed a second factor.
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000003', false, '[{"method":"password","timestamp":1793571371}]');
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'a password session for an organizer email is not an organizer');
SELECT test_support.assert_true((SELECT count(*) FROM public.announcements) = 1, 'a password session sees only published announcements');
SELECT test_support.assert_denied($q$INSERT INTO public.announcements (title) VALUES ('phish')$q$);
SELECT test_support.assert_true((SELECT count(*) FROM public.organizer_push_stats()) = 0, 'a password session gets no push statistics');
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000003', false, '[{"method":"totp","timestamp":2},{"method":"password","timestamp":1}]');
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'a password + second-factor session is not an organizer');
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000003', false, NULL);
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'a session without an amr claim is not an organizer');
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000003', false, '"otp"');
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'a malformed amr claim is not an organizer');
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000006', false, '[{"method":"anonymous","timestamp":1}]');
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'an anonymous session that later set an organizer email is not an organizer');
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'a code session for an unlisted email is not an organizer');
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000003', false, '[{"method":"otp","timestamp":1793571369},{"method":"totp","timestamp":1793571400}]');
SELECT test_support.assert_true(public.is_app_organizer(), 'a code session that also passed a second factor is still an organizer');

-- The organizer: full announcement management + delivery logs, but not sent_at.
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT test_support.assert_true(public.is_app_organizer(), 'listed confirmed user is an organizer (email case-insensitive)');
SELECT test_support.assert_true((SELECT count(*) FROM public.announcements) = 2, 'organizer sees scheduled announcements too');
INSERT INTO public.announcements (title, body, url, kind) VALUES ('Workshop moved', 'Room B', '/schedule', 'schedule');
SELECT test_support.assert_true(
  (SELECT kind = 'schedule' FROM public.announcements WHERE title = 'Workshop moved'), 'organizer writes the announcement kind');
UPDATE public.announcements SET kind = 'urgent' WHERE title = 'Workshop moved';
SELECT test_support.assert_true(
  (SELECT kind = 'urgent' FROM public.announcements WHERE title = 'Workshop moved'), 'organizer changes the announcement kind');
DO $$
BEGIN
  BEGIN
    INSERT INTO public.announcements (title, kind) VALUES ('x', 'party');
    RAISE EXCEPTION 'unknown announcement kind accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.announcements (title, kind) VALUES ('x', NULL);
    RAISE EXCEPTION 'null announcement kind accepted';
  EXCEPTION WHEN not_null_violation THEN NULL;
  END;
END;
$$;
SELECT test_support.assert_true(
  (SELECT created_by = 'a0000000-0000-4000-8000-000000000003' FROM public.announcements WHERE title = 'Workshop moved'),
  'created_by defaults to the organizer');
UPDATE public.announcements SET title = 'Doors open at 8' WHERE id = 'b0000000-0000-4000-8000-000000000001';
SELECT test_support.assert_denied($q$UPDATE public.announcements SET sent_at = now()$q$);
SELECT test_support.assert_true((SELECT sent = 10 FROM public.announcement_deliveries), 'organizer reads delivery logs');
SELECT test_support.assert_true(
  (SELECT subscribers = 1 AND stale = 0 FROM public.organizer_push_stats()),
  'organizer counts push subscriptions without reading them');
SELECT test_support.assert_true((SELECT count(*) FROM public.push_subscriptions) = 0, 'organizer still cannot read the subscription rows themselves');
SELECT test_support.assert_denied($q$INSERT INTO public.announcement_deliveries (announcement_id) VALUES ('b0000000-0000-4000-8000-000000000002')$q$);
DELETE FROM public.announcements WHERE id = 'b0000000-0000-4000-8000-000000000002';
SELECT test_support.assert_denied($q$SELECT * FROM public.app_organizers$q$);
-- Live scores: organizers publish.
INSERT INTO public.live_scores (team_id, points) VALUES ('red', 12), ('blue', 7.5);
INSERT INTO public.live_scores_meta (id) VALUES (1);
UPDATE public.live_scores SET points = 13 WHERE team_id = 'red';
UPDATE public.live_scores_meta SET updated_at = now();
-- The editor's "Publish scores" with a festival backend (organizer-api publishLiveScores):
-- upsert the points, drop the teams that left, then delete + re-insert the meta row so
-- the PROJECT's clock (the column default) stamps the publish.
INSERT INTO public.live_scores (team_id, points) VALUES ('red', 13), ('gone', 1)
  ON CONFLICT (team_id) DO UPDATE SET points = excluded.points;
DELETE FROM public.live_scores WHERE team_id NOT IN ('red', 'blue');
DELETE FROM public.live_scores_meta WHERE id = 1;
INSERT INTO public.live_scores_meta (id) VALUES (1);
SELECT test_support.assert_true(
  (SELECT count(*) = 2 FROM public.live_scores) AND (SELECT updated_at > now() - interval '1 minute' FROM public.live_scores_meta),
  'the organizer publish sequence leaves the scoreboard and a fresh publish time');
RESET ROLE;

-- Everyone reads live scores; only organizers write them.
SET ROLE anon;
SELECT test_support.assert_true((SELECT points = 13 FROM public.live_scores WHERE team_id = 'red'), 'anon reads live scores');
SELECT test_support.assert_true((SELECT count(*) = 1 FROM public.live_scores_meta), 'anon reads live scores meta');
SELECT test_support.assert_denied($q$INSERT INTO public.live_scores (team_id, points) VALUES ('green', 1)$q$);
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
SELECT test_support.assert_true((SELECT count(*) = 2 FROM public.live_scores), 'attendee reads live scores');
SELECT test_support.assert_denied($q$INSERT INTO public.live_scores (team_id, points) VALUES ('green', 1)$q$);
UPDATE public.live_scores SET points = 1000;
DELETE FROM public.live_scores;
DELETE FROM public.live_scores_meta;
SELECT test_support.assert_denied($q$INSERT INTO public.live_scores_meta (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET updated_at = now()$q$);
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_denied($q$INSERT INTO public.live_scores (team_id, points) VALUES ('green', 1)$q$);
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 2 AND max(points) = 13 FROM public.live_scores), 'non-organizer updates/deletes on live scores were no-ops');
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM public.live_scores_meta), 'a non-organizer cannot delete the publish time (the app would fall back to its last copy)');
SELECT test_support.assert_true(
  (SELECT count(*) FROM public.announcements) = 2 AND
  (SELECT title FROM public.announcements WHERE id = 'b0000000-0000-4000-8000-000000000001') = 'Doors open at 8',
  'organizer writes landed');

-- Content checks reject unsafe links (schema 6: also links that only look like a path).
DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY['javascript:alert(1)', '//evil.test/p', '/\evil.test/p', '/' || chr(9) || '/evil.test/p', '/x' || chr(10) || 'y', 'http://evil.test/'] LOOP
    BEGIN
      INSERT INTO public.announcements (title, url) VALUES ('x', bad);
      RAISE EXCEPTION 'unsafe url accepted: %', bad;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  INSERT INTO public.announcements (title, url) VALUES ('ok path', '/schedule?day=fri#sat'), ('ok link', 'https://tickets.example/bb26');
  DELETE FROM public.announcements WHERE title IN ('ok path', 'ok link');
END;
$$;

-- ── Attendees, tickets and wristbands (schema 2) ─────────────────────────────
-- Organizer: adds attendees, attaches wristbands; ids must be canonical and unique.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
INSERT INTO public.attendees (id, name, email, ticket_id, instagram) VALUES
  ('c0000000-0000-4000-8000-000000000001', 'Ana Dancer', 'ana@fest.test', 'TT-1001', 'ana.dances'),
  ('c0000000-0000-4000-8000-000000000002', 'Private Pete', NULL, 'TT-1002', NULL),
  ('c0000000-0000-4000-8000-000000000003', 'No Band Yet', NULL, 'TT-1003', NULL);
SELECT test_support.assert_true(
  (SELECT wristband_attached_at IS NULL AND created_by = 'a0000000-0000-4000-8000-000000000003'
   FROM public.attendees WHERE id = 'c0000000-0000-4000-8000-000000000001'),
  'new attendee: no wristband yet, created_by defaults to the organizer');
UPDATE public.attendees SET wristband_id = '7K3M9QX2' WHERE id = 'c0000000-0000-4000-8000-000000000001';
UPDATE public.attendees SET wristband_id = 'ABCDEFG0' WHERE id = 'c0000000-0000-4000-8000-000000000002';
-- Schema 6: new profiles are private; organizers can neither publish nor pre-set them.
SELECT test_support.assert_true(
  (SELECT count(*) = 3 AND bool_and(NOT profile_public) FROM public.attendees), 'new attendee profiles are private by default');
SELECT test_support.assert_denied($q$UPDATE public.attendees SET profile_public = true WHERE id = 'c0000000-0000-4000-8000-000000000001'$q$);
SELECT test_support.assert_denied($q$INSERT INTO public.attendees (name, profile_public) VALUES ('Eager Org', true)$q$);
SELECT test_support.assert_true(
  (SELECT wristband_attached_at IS NOT NULL AND updated_at >= created_at FROM public.attendees WHERE id = 'c0000000-0000-4000-8000-000000000001'),
  'attaching a wristband stamps wristband_attached_at');
SELECT test_support.assert_denied($q$UPDATE public.attendees SET created_by = NULL$q$);
SELECT test_support.assert_denied($q$UPDATE public.attendees SET wristband_attached_at = now()$q$);
SELECT test_support.assert_denied($q$INSERT INTO public.attendees (name, created_by) VALUES ('x', 'a0000000-0000-4000-8000-000000000004')$q$);
DO $$
BEGIN
  BEGIN
    UPDATE public.attendees SET wristband_id = '7K3M9QX2' WHERE id = 'c0000000-0000-4000-8000-000000000003';
    RAISE EXCEPTION 'duplicate wristband accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.attendees SET wristband_id = '7k3m9qx2' WHERE id = 'c0000000-0000-4000-8000-000000000003';
    RAISE EXCEPTION 'lowercase wristband id accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.attendees SET wristband_id = '7K3M9QXU' WHERE id = 'c0000000-0000-4000-8000-000000000003';
    RAISE EXCEPTION 'wristband id outside the alphabet accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.attendees (name, ticket_id) VALUES ('Dup Ticket', 'TT-1001');
    RAISE EXCEPTION 'duplicate ticket accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.attendees SET photo_url = 'javascript:alert(1)' WHERE id = 'c0000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'javascript: photo url accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$$;
SELECT test_support.assert_true((SELECT count(*) = 3 FROM public.attendees), 'organizer reads every attendee');
-- Detaching clears the attach timestamp; re-attaching sets a new one.
UPDATE public.attendees SET wristband_id = NULL WHERE id = 'c0000000-0000-4000-8000-000000000002';
SELECT test_support.assert_true(
  (SELECT wristband_attached_at IS NULL FROM public.attendees WHERE id = 'c0000000-0000-4000-8000-000000000002'), 'detaching clears wristband_attached_at');
UPDATE public.attendees SET wristband_id = 'ABCDEFG0' WHERE id = 'c0000000-0000-4000-8000-000000000002';
-- A private profile is never served, not even its name.
RESET ROLE;
SET ROLE anon;
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.public_profile('7K3M9QX2')), 'a default (private) profile is not served');
RESET ROLE;
-- Ana makes her profile public (stands in for the future attendee opt-in; no client role may do this yet).
UPDATE public.attendees SET profile_public = true WHERE id = 'c0000000-0000-4000-8000-000000000001';
SET ROLE authenticated;
-- Signed-in non-organizers see nothing and write nothing.
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.attendees), 'unlisted user sees no attendees');
SELECT test_support.assert_denied($q$INSERT INTO public.attendees (name) VALUES ('nope')$q$);
UPDATE public.attendees SET name = 'hacked';
DELETE FROM public.attendees;
-- Schema 8: the organizer's own account, signed in with a password, gets no attendee data either.
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000003', false, '[{"method":"password","timestamp":1793571371}]');
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.attendees), 'a password session for an organizer email sees no attendees');
SELECT test_support.assert_denied($q$INSERT INTO public.attendees (name) VALUES ('nope')$q$);
UPDATE public.attendees SET name = 'hacked';
DELETE FROM public.attendees;
-- Anonymous attendees see nothing either, but may open a public profile.
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.attendees), 'attendee sees no attendees');
SELECT test_support.assert_true((SELECT name = 'Ana Dancer' FROM public.public_profile('7K3M9QX2')), 'attendee opens a public profile');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 3 AND bool_and(name <> 'hacked') FROM public.attendees), 'non-organizer updates/deletes on attendees were no-ops');

-- Visitors: only the public fields of a public profile, by exact id (any case); never the table.
SET ROLE anon;
SELECT test_support.assert_denied($q$SELECT * FROM public.attendees$q$);
SELECT test_support.assert_true(
  (SELECT name = 'Ana Dancer' AND instagram = 'ana.dances' AND photo_url IS NULL FROM public.public_profile('7k3m9qx2')), 'anon reads a public profile (case-insensitive id)');
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.public_profile('ABCDEFG0')), 'a private profile is not served');
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.public_profile('ZZZZZZZZ')), 'an unknown wristband is not served');
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'public_profile'), 'public_profile exposes no table');
RESET ROLE;

-- ── Generated wristband codes (schema 4) ───────────────────────────────────────
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
INSERT INTO public.wristband_codes (id, batch, base_url) VALUES
  ('7K3M9QX2', 'Batch 1', 'https://social.fest.test'),
  ('ZZZZZZZF', 'Batch 1', 'https://social.fest.test');
SELECT test_support.assert_true(
  (SELECT count(*) = 2 AND bool_and(created_by = 'a0000000-0000-4000-8000-000000000003') FROM public.wristband_codes),
  'organizer generates codes; created_by defaults to them');
SELECT test_support.assert_denied($q$INSERT INTO public.wristband_codes (id, batch, base_url, created_by) VALUES ('ABCDEFGN', 'x', 'https://social.fest.test', NULL)$q$);
SELECT test_support.assert_denied($q$UPDATE public.wristband_codes SET batch = 'renamed'$q$);
-- The app inserts batches with ON CONFLICT DO NOTHING (PostgREST ignore-duplicates) and
-- regenerates whatever collided: allowed for organizers, and a collision returns no row.
DO $$
DECLARE inserted int;
BEGIN
  WITH ins AS (
    INSERT INTO public.wristband_codes (id, batch, base_url)
    VALUES ('7K3M9QX2', 'Batch 2', 'https://social.fest.test'), ('ABCDEFGN', 'Batch 2', 'https://social.fest.test')
    ON CONFLICT (id) DO NOTHING RETURNING id
  ) SELECT count(*) INTO inserted FROM ins;
  PERFORM test_support.assert_true(inserted = 1, 'ignore-duplicates insert returns only the new code');
END;
$$;
DELETE FROM public.wristband_codes WHERE id = 'ABCDEFGN';
DO $$
BEGIN
  BEGIN
    INSERT INTO public.wristband_codes (id, batch, base_url) VALUES ('7K3M9QX2', 'Batch 2', 'https://social.fest.test');
    RAISE EXCEPTION 'duplicate code accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.wristband_codes (id, batch, base_url) VALUES ('7k3m9qx3', 'Batch 2', 'https://social.fest.test');
    RAISE EXCEPTION 'lowercase code accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.wristband_codes (id, batch, base_url) VALUES ('ABCDEFGN', 'Batch 2', 'http://social.fest.test');
    RAISE EXCEPTION 'non-https base url accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.wristband_codes (id, batch, base_url) VALUES ('ABCDEFGN', 'Batch 2', 'https://social.fest.test/path');
    RAISE EXCEPTION 'base url with a path accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$$;
DELETE FROM public.wristband_codes WHERE id = 'ZZZZZZZF';
-- Non-organizers and attendees see and write nothing.
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.wristband_codes), 'unlisted user sees no codes');
SELECT test_support.assert_denied($q$INSERT INTO public.wristband_codes (id, batch, base_url) VALUES ('ABCDEFGN', 'x', 'https://social.fest.test')$q$);
DELETE FROM public.wristband_codes;
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.wristband_codes), 'attendee sees no codes');
RESET ROLE;
SET ROLE anon;
SELECT test_support.assert_denied($q$SELECT * FROM public.wristband_codes$q$);
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 1 AND min(id) = '7K3M9QX2' FROM public.wristband_codes), 'organizer delete landed; non-organizer delete was a no-op');

-- ── Bookmark reminders (schema 7) ───────────────────────────────────────────
-- Only the app server claims reminders; nobody else may even call the claim.
SELECT test_support.assert_true(
  NOT has_function_privilege('anon', 'public.claim_session_reminders(text[],integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.claim_session_reminders(text[],integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.claim_session_reminders(text[],integer)', 'EXECUTE'),
  'claim_session_reminders is service-role only');
SELECT test_support.assert_true(
  has_table_privilege('authenticated', 'public.bookmarks', 'SELECT,INSERT,DELETE')
  AND NOT has_table_privilege('authenticated', 'public.bookmarks', 'UPDATE')
  AND NOT has_table_privilege('anon', 'public.bookmarks', 'SELECT,INSERT,UPDATE,DELETE'),
  'attendees read, add and delete bookmarks (their own, under RLS); anon nothing');
SELECT test_support.assert_true(
  EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'bookmarks_session_id_idx'),
  'bookmarks are indexed by session for the dispatcher');
SET ROLE anon;
SELECT test_support.assert_denied($q$SELECT * FROM public.claim_session_reminders(ARRAY['sec-1/s-1'])$q$);
SELECT test_support.assert_denied($q$INSERT INTO public.bookmarks (session_id) VALUES ('sec-1/anon')$q$);
RESET ROLE;

SET ROLE authenticated;
-- Attendee B bookmarks two sessions (B holds the reclaimed push endpoint from above).
SELECT test_support.act('a0000000-0000-4000-8000-000000000002', true);
INSERT INTO public.bookmarks (session_id) VALUES ('sec-1/s-1'), ('sec-1/s-3');
SELECT test_support.assert_true((SELECT count(*) = 2 FROM public.bookmarks), 'B sees only B''s bookmarks');
SELECT test_support.assert_denied($q$SELECT * FROM public.claim_session_reminders(ARRAY['sec-1/s-1'])$q$);
SELECT test_support.assert_denied($q$SELECT * FROM public.reminders_sent$q$);
-- Keys are `<section id>/<session id>` in a URL-safe alphabet.
DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY['no-slash', '/s-1', 'sec-1/', 'sec-1/s 1', 'sec-1/s,1', 'sec-1/s)1', 'a/b/c', 'sec-1/' || repeat('x', 100)] LOOP
    BEGIN
      INSERT INTO public.bookmarks (session_id) VALUES (bad);
      RAISE EXCEPTION 'malformed bookmark key accepted: %', bad;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
END;
$$;
-- Attendee A: removes one of their own bookmarks; B's identical key is untouched.
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
DELETE FROM public.bookmarks WHERE session_id = 'sec-1/s-1';
SELECT test_support.assert_true((SELECT count(*) = 1 FROM public.bookmarks), 'A deleted their own bookmark');
INSERT INTO public.bookmarks (session_id) VALUES ('sec-1/s-1');
-- The per-attendee cap (1000) holds for bulk inserts too.
DO $$
BEGIN
  BEGIN
    INSERT INTO public.bookmarks (session_id) SELECT 'cap/s-' || g FROM generate_series(1, 999) g;
    RAISE EXCEPTION 'bookmark cap not enforced';
  EXCEPTION WHEN program_limit_exceeded THEN NULL;
  END;
END;
$$;
SELECT test_support.assert_true((SELECT count(*) = 2 FROM public.bookmarks), 'the capped bulk insert left nothing behind');
RESET ROLE;

-- The app server claims: A has bookmarks but no push subscription yet → only B is claimed.
SET ROLE service_role;
SELECT test_support.assert_true(
  (SELECT array_agg(user_id::text || ' ' || session_id ORDER BY session_id) FROM public.claim_session_reminders(ARRAY['sec-1/s-1', 'sec-1/s-2']))
    = ARRAY['a0000000-0000-4000-8000-000000000002 sec-1/s-1'],
  'claim returns exactly the attendees with a subscription who bookmarked a due session');
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.claim_session_reminders(ARRAY['sec-1/s-1', 'sec-1/s-2'])),
  'a second claim (restart, second instance) returns nothing: never sent twice');
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
  VALUES ('a0000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/a-reminders', 'p', 'x');
SELECT test_support.assert_true(
  (SELECT array_agg(user_id::text || ' ' || session_id ORDER BY session_id) FROM public.claim_session_reminders(ARRAY['sec-1/s-1', 'sec-1/s-2']))
    = ARRAY['a0000000-0000-4000-8000-000000000001 sec-1/s-1', 'a0000000-0000-4000-8000-000000000001 sec-1/s-2'],
  'an attendee who turned notifications on later is still reminded, once');
-- Only the first 200 keys of one call are read.
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.claim_session_reminders(array_append(array_fill('sec-1/none'::text, ARRAY[200]), 'sec-1/s-3'))),
  'claim reads at most 200 sessions per call');
SELECT test_support.assert_true(
  (SELECT count(*) = 3 FROM public.reminders_sent), 'reminders_sent holds one row per (attendee, session)');
DELETE FROM public.reminders_sent;
DELETE FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/a-reminders';
RESET ROLE;

-- ── Push delivery (schema 9) ────────────────────────────────────────────────
-- 1. Each subscription records the push key it was made with (NULL = unknown).
SELECT test_support.assert_true(
  NOT has_function_privilege('anon', 'public.release_session_reminders(uuid[],text[])', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.release_session_reminders(uuid[],text[])', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.release_session_reminders(uuid[],text[])', 'EXECUTE'),
  'release_session_reminders is service-role only');
SELECT test_support.assert_true(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=public, pg_temp'] FROM pg_proc
   WHERE oid = 'public.register_push_subscription(text,text,text,text,text)'::regprocedure),
  'register_push_subscription stays a pinned SECURITY DEFINER function');
SET ROLE anon;
SELECT test_support.assert_denied($q$SELECT public.release_session_reminders(ARRAY['a0000000-0000-4000-8000-000000000001']::uuid[], ARRAY['sec-1/s-1'])$q$);
SELECT test_support.assert_denied($q$SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/anon', 'p', 'x', null, null)$q$);
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
SELECT test_support.assert_denied($q$SELECT public.release_session_reminders(ARRAY['a0000000-0000-4000-8000-000000000001']::uuid[], ARRAY['sec-1/s-1'])$q$);
SELECT test_support.assert_denied($q$SELECT * FROM public.claim_session_reminders(ARRAY['sec-1/s-1'], 1)$q$);
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/keyed', 'p', 'x', 'ua', 'B' || repeat('A', 86));
SELECT test_support.assert_true(
  (SELECT push_public_key = 'B' || repeat('A', 86) FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/keyed'),
  'the push key the subscription was made with is stored');
-- An app published before schema 9 still registers (named arguments, no key): the key becomes unknown.
SELECT public.register_push_subscription(p_endpoint => 'https://fcm.googleapis.com/fcm/send/keyed', p_p256dh => 'p', p_auth => 'x', p_user_agent => 'ua');
SELECT test_support.assert_true(
  (SELECT push_public_key IS NULL FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/keyed'),
  'a registration without a key records it as unknown');
DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY['', 'short', 'B' || repeat('A', 85), 'B' || repeat('A', 87), 'B' || repeat('A', 85) || '=', 'B' || repeat('A', 85) || '+'] LOOP
    BEGIN
      PERFORM public.register_push_subscription('https://fcm.googleapis.com/fcm/send/keyed', 'p', 'x', null, bad);
      RAISE EXCEPTION 'malformed push key accepted: %', bad;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
END;
$$;
DELETE FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/keyed';
RESET ROLE;

-- 2. Reminders are claimed in chunks: 1001 attendees bookmarked one session.
INSERT INTO auth.users (id, is_anonymous)
  SELECT ('f0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, true FROM generate_series(1, 1001) g;
INSERT INTO public.bookmarks (user_id, session_id)
  SELECT ('f0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'sec-9/big' FROM generate_series(1, 1001) g;
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
  SELECT ('f0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'https://fcm.googleapis.com/fcm/send/big-' || g, 'p', 'x' FROM generate_series(1, 1001) g;
SET ROLE service_role;
SELECT test_support.assert_true(
  (SELECT count(*) = 500 FROM public.claim_session_reminders(ARRAY['sec-9/big'])),
  'without p_limit a call claims (and returns) at most 500 rows');
SELECT test_support.assert_true(
  (SELECT count(*) = 501 FROM public.claim_session_reminders(ARRAY['sec-9/big'], 5000)),
  'the next call claims only rows not recorded yet');
SELECT test_support.assert_true(
  (SELECT count(*) = 1001 FROM public.reminders_sent WHERE session_id = 'sec-9/big'),
  'every attendee was claimed exactly once across the chunks');
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.claim_session_reminders(ARRAY['sec-9/big'], 500)), 'nothing is left to claim');
DELETE FROM public.reminders_sent WHERE session_id = 'sec-9/big';
SELECT test_support.assert_true(
  (SELECT count(*) = 1000 FROM public.claim_session_reminders(ARRAY['sec-9/big'], 5000)),
  'one call never returns more than 1000 rows (PostgREST''s response cap)');
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM public.claim_session_reminders(ARRAY['sec-9/big'], 0))
  AND (SELECT count(*) = 0 FROM public.claim_session_reminders(ARRAY['sec-9/big'], NULL)),
  'p_limit below 1 still claims one row; NULL means the default');
-- 3. Reminders that reached no one are given back, and only those.
SELECT test_support.assert_true(
  public.release_session_reminders(
    ARRAY['f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002']::uuid[],
    ARRAY['sec-9/big', 'sec-9/big', 'sec-9/other']) = 2,
  'release deletes exactly the given (attendee, session) pairs');
SELECT test_support.assert_true(
  (SELECT count(*) = 999 FROM public.reminders_sent WHERE session_id = 'sec-9/big'), 'the other claims stay recorded');
SELECT test_support.assert_true(
  (SELECT array_agg(user_id::text ORDER BY user_id) FROM public.claim_session_reminders(ARRAY['sec-9/big'], 500))
    = ARRAY['f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000002'],
  'a released reminder is claimed again by the next pass');
DELETE FROM public.reminders_sent WHERE session_id = 'sec-9/big';
RESET ROLE;
DELETE FROM auth.users WHERE id::text LIKE 'f0000000-0000-4000-8000-%';
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.bookmarks WHERE session_id = 'sec-9/big')
  AND NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint LIKE 'https://fcm.googleapis.com/fcm/send/big-%'),
  'chunk fixture cleaned up');

-- ── Attendee accounts (schema 11) ───────────────────────────────────────────
-- An account used on many devices: the 11th device is never refused; the least
-- recently seen ones make room, and a device re-claimed from another identity counts too.
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('a0000000-0000-4000-8000-000000000011', 'dancer@fest.test', now(), false);
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, last_seen_at)
  SELECT 'a0000000-0000-4000-8000-000000000011', 'https://fcm.googleapis.com/fcm/send/dev-' || g, 'p', 'x', now() - g * interval '1 day'
  FROM generate_series(1, 10) g;
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
  VALUES ('a0000000-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/old-anon', 'p', 'x');
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000011', false);
SELECT test_support.assert_true(NOT public.is_app_organizer(), 'an attendee account is not an organizer');
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/dev-new', 'p', 'x', 'ua', null);
SELECT test_support.assert_true((SELECT count(*) = 10 FROM public.push_subscriptions), 'the account keeps 10 devices after adding an 11th');
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/dev-10')
  AND EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/dev-new'),
  'the least recently seen device made room for the new one');
-- Re-registering a device the account already has drops nothing.
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/dev-9', 'p', 'x', 'ua', null);
SELECT test_support.assert_true((SELECT count(*) = 10 FROM public.push_subscriptions), 're-registering a known device keeps every device');
SELECT test_support.assert_true(EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/dev-8'), 'no device was dropped for a known one');
-- A device signing in moves its endpoint from its anonymous identity to the account, within the cap.
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/old-anon', 'p', 'x', 'ua', null);
SELECT test_support.assert_true((SELECT count(*) = 10 FROM public.push_subscriptions), 'a re-claimed device also stays within the cap');
SELECT test_support.assert_true(
  EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/old-anon')
  AND NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/dev-8'),
  'the re-claimed device made room by dropping the least recently seen one');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT user_id = 'a0000000-0000-4000-8000-000000000011' FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/old-anon'),
  'the device now belongs to the account');
-- Direct inserts (the table grant) still meet the row cap.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000011', false);
DO $$
BEGIN
  INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES ('https://fcm.googleapis.com/fcm/send/direct', 'p', 'x');
  RAISE EXCEPTION 'a direct insert past the cap was accepted';
EXCEPTION WHEN program_limit_exceeded THEN NULL;
END;
$$;
RESET ROLE;
DELETE FROM auth.users WHERE id = 'a0000000-0000-4000-8000-000000000011';

-- ── Attendee rows refuse password sessions (schema 12) ───────────────────────
-- An attendee account whose address someone pre-registered with a password: the
-- attendee signs in with a code (amr otp); the attacker's password session for the
-- SAME user must see and change nothing.
SELECT test_support.assert_true(
  (SELECT NOT prosecdef AND proconfig @> ARRAY['search_path=public, pg_temp'] FROM pg_proc
   WHERE oid = 'public.is_trusted_attendee_session()'::regprocedure)
  AND NOT has_function_privilege('anon', 'public.is_trusted_attendee_session()', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.is_trusted_attendee_session()', 'EXECUTE'),
  'is_trusted_attendee_session is a pinned invoker function for signed-in callers');
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('a0000000-0000-4000-8000-000000000012', 'victim@fest.test', now(), false);
SET ROLE authenticated;
-- The attendee's own code session: full use of their rows.
SELECT test_support.act('a0000000-0000-4000-8000-000000000012', false);
SELECT test_support.assert_true(public.is_trusted_attendee_session(), 'an emailed-code session is trusted');
INSERT INTO public.bookmarks (session_id) VALUES ('sec-12/s-1');
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/victim', 'p', 'x', 'victim-phone', null);
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM public.bookmarks) AND (SELECT count(*) = 1 FROM public.push_subscriptions),
  'the code session reads its own bookmarks and devices');
-- The same user with a PASSWORD session (the pre-registration): nothing.
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000012', false, '[{"method":"password","timestamp":1793571371}]');
SELECT test_support.assert_true(NOT public.is_trusted_attendee_session(), 'a password session is not trusted');
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.bookmarks) AND (SELECT count(*) = 0 FROM public.push_subscriptions),
  'a password session reads none of the account''s bookmarks or devices');
SELECT test_support.assert_denied($q$INSERT INTO public.bookmarks (session_id) VALUES ('sec-12/forged')$q$);
SELECT test_support.assert_denied($q$INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES ('https://fcm.googleapis.com/fcm/send/attacker', 'p', 'x')$q$);
SELECT test_support.assert_denied($q$SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/attacker', 'p', 'x', null, null)$q$);
-- Re-claiming the victim's device by its endpoint is refused too.
SELECT test_support.assert_denied($q$SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/victim', 'p', 'x', null, null)$q$);
DELETE FROM public.bookmarks;
DELETE FROM public.push_subscriptions;
UPDATE public.push_subscriptions SET failed_count = 7;
-- Neither a session without an amr claim, nor a password+totp one.
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000012', false, NULL);
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.bookmarks), 'a session without amr reads nothing');
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000012', false, '[{"method":"totp","timestamp":2},{"method":"password","timestamp":1}]');
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.push_subscriptions), 'password + totp reads nothing');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM public.bookmarks WHERE user_id = 'a0000000-0000-4000-8000-000000000012')
  AND (SELECT user_id = 'a0000000-0000-4000-8000-000000000012' AND failed_count = 0 AND user_agent = 'victim-phone'
       FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/victim')
  AND NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/attacker'),
  'the password session''s deletes, update and registrations changed nothing');
-- Anonymous attendees (no email, nothing to pre-register) keep working.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
SELECT test_support.assert_true(public.is_trusted_attendee_session(), 'an anonymous session is trusted');
INSERT INTO public.bookmarks (session_id) VALUES ('sec-12/anon');
DELETE FROM public.bookmarks WHERE session_id = 'sec-12/anon';
-- Bounded push keys (the app server reads subscriptions a page at a time under a size cap).
DO $$
BEGIN
  BEGIN
    PERFORM public.register_push_subscription('https://fcm.googleapis.com/fcm/send/long-key', repeat('p', 101), 'x', null, null);
    RAISE EXCEPTION 'a p256dh longer than 100 characters was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES ('https://fcm.googleapis.com/fcm/send/long-auth', 'p', repeat('a', 33));
    RAISE EXCEPTION 'an auth secret longer than 32 characters was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$$;
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/real-sized', 'B' || repeat('A', 86), repeat('a', 22), null, null);
DELETE FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/real-sized';
RESET ROLE;
DELETE FROM auth.users WHERE id = 'a0000000-0000-4000-8000-000000000012';

-- ── One-transaction score publish (schema 13) ───────────────────────────────
SELECT test_support.assert_true(
  (SELECT NOT prosecdef AND proconfig @> ARRAY['search_path=public, pg_temp'] FROM pg_proc
   WHERE oid = 'public.publish_live_scores(jsonb)'::regprocedure)
  AND NOT has_function_privilege('anon', 'public.publish_live_scores(jsonb)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.publish_live_scores(jsonb)', 'EXECUTE'),
  'publish_live_scores is a pinned invoker function for signed-in callers');
-- The scoreboard before: red 13, blue 7.5 (the organizer section above).
SET ROLE anon;
SELECT test_support.assert_denied($q$SELECT public.publish_live_scores('{"red": 1}'::jsonb)$q$);
RESET ROLE;
SET ROLE authenticated;
-- An anonymous attendee, a signed-in non-organizer, and the organizer's PASSWORD session: refused.
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
SELECT test_support.assert_denied($q$SELECT public.publish_live_scores('{"red": 1}'::jsonb)$q$);
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_denied($q$SELECT public.publish_live_scores('{"red": 1}'::jsonb)$q$);
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000003', false, '[{"method":"password","timestamp":1793571371}]');
SELECT test_support.assert_denied($q$SELECT public.publish_live_scores('{"red": 1}'::jsonb)$q$);
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 2 AND max(points) = 13 FROM public.live_scores), 'refused publishes changed no score');
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
-- Shape and bounds (organizer-api.ts LIVE_SCORE_*; live-scores-bounds.parity.test.ts): refused before any write.
DO $$
DECLARE bad jsonb;
BEGIN
  FOREACH bad IN ARRAY ARRAY[
    'null'::jsonb, '[]'::jsonb, '"red"'::jsonb,
    '{"": 1}'::jsonb, jsonb_build_object(repeat('x', 81), 1),
    '{"red": "12"}'::jsonb, '{"red": null}'::jsonb, '{"red": 1000000001}'::jsonb, '{"red": -1000000001}'::jsonb,
    (SELECT jsonb_object_agg('team-' || g, g) FROM generate_series(1, 201) g)
  ] LOOP
    BEGIN
      PERFORM public.publish_live_scores(bad);
      RAISE EXCEPTION 'publish_live_scores accepted %', left(bad::text, 60);
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
  END LOOP;
  BEGIN
    PERFORM public.publish_live_scores(NULL);
    RAISE EXCEPTION 'publish_live_scores accepted NULL';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 2 AND max(points) = 13 FROM public.live_scores), 'an invalid publish changed no score');
UPDATE public.live_scores_meta SET updated_at = now() - interval '1 day';
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
-- One publish: red updated, blue dropped, green added, the publish time stamped by the project and returned.
SELECT test_support.assert_true(
  public.publish_live_scores('{"red": 20, "green": -3.5, "x": 1000000000}'::jsonb) > now() - interval '1 minute',
  'the organizer publishes and gets the new publish time');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT jsonb_object_agg(team_id, points) FROM public.live_scores) = '{"red": 20, "green": -3.5, "x": 1000000000}'::jsonb
  AND (SELECT count(*) = 1 AND bool_and(updated_at > now() - interval '1 minute') FROM public.live_scores_meta),
  'the scoreboard is exactly the published points, with a fresh publish time');
-- Exactly 200 teams fit; an empty scoreboard clears every team and still stamps the time.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.publish_live_scores((SELECT jsonb_object_agg('team-' || g, g) FROM generate_series(1, 200) g));
RESET ROLE;
SELECT test_support.assert_true((SELECT count(*) = 200 FROM public.live_scores), '200 teams are published');
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.publish_live_scores('{}'::jsonb);
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.live_scores) AND (SELECT count(*) = 1 FROM public.live_scores_meta),
  'an empty publish clears the scoreboard and keeps one publish time');
-- Atomic: when the LAST write (the publish time) fails, after the points were upserted and
-- the teams that left deleted, nothing of the publish remains (a trigger added for the test).
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.publish_live_scores('{"red": 1, "blue": 2}'::jsonb);
RESET ROLE;
-- A known time to compare with (the schema-34 trigger never lets the time go back: off for this write).
ALTER TABLE public.live_scores_meta DISABLE TRIGGER live_scores_meta_forward;
UPDATE public.live_scores_meta SET updated_at = '2026-01-01T00:00:00Z';
ALTER TABLE public.live_scores_meta ENABLE TRIGGER live_scores_meta_forward;
CREATE FUNCTION test_support.refuse_meta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'meta write refused (test)' USING ERRCODE = 'P0099';
END;
$$;
CREATE TRIGGER test_refuse_meta BEFORE INSERT OR UPDATE ON public.live_scores_meta
  FOR EACH ROW EXECUTE FUNCTION test_support.refuse_meta();
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
DO $$
BEGIN
  PERFORM public.publish_live_scores('{"red": 5, "green": 1}'::jsonb);
  RAISE EXCEPTION 'the publish with a refused meta write was accepted';
EXCEPTION WHEN SQLSTATE 'P0099' THEN NULL;
END;
$$;
RESET ROLE;
DROP TRIGGER test_refuse_meta ON public.live_scores_meta;
DROP FUNCTION test_support.refuse_meta();
SELECT test_support.assert_true(
  (SELECT jsonb_object_agg(team_id, points) FROM public.live_scores) = '{"red": 1, "blue": 2}'::jsonb
  AND (SELECT updated_at = '2026-01-01T00:00:00Z' FROM public.live_scores_meta),
  'a publish that failed at its last write changed neither the points, the teams nor the publish time');

-- ── Points pool (schema 35, formerly the poll) ──────────────────────────────
-- Attendees only READ their own locked answer now; writes go through answer_poll, which
-- also awards the points — no one writes poll_votes directly, and the old free re-voting
-- RPC is gone.
SELECT test_support.assert_true(
  has_table_privilege('authenticated', 'public.poll_votes', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.poll_votes', 'INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege('anon', 'public.poll_votes', 'SELECT,INSERT,UPDATE,DELETE'),
  'accounts read only their own answer; nobody writes poll_votes directly');
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'cast_poll_vote'),
  'cast_poll_vote is retired by the points pool');
SELECT test_support.assert_true(
  NOT has_function_privilege('anon', 'public.answer_poll(text,text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.answer_poll(text,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.save_poll_options(text,jsonb)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.save_poll_options(text,jsonb)', 'EXECUTE'),
  'answering and publishing weights are for signed-in sessions only');
-- The trusted per-option weights: organizers read them; no one writes them directly.
SELECT test_support.assert_true(
  has_table_privilege('authenticated', 'public.pool_options', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.pool_options', 'INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege('anon', 'public.pool_options', 'SELECT'),
  'organizers read the published weights; save_poll_options is the only writer');

-- Only an organizer publishes option weights; a plain account cannot.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
DO $$
BEGIN
  PERFORM public.save_poll_options('name-the-mascot', '[{"option_id":"eledancers","points":3}]'::jsonb);
  RAISE EXCEPTION 'a non-organizer published option weights';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
SELECT test_support.assert_denied($q$INSERT INTO public.pool_options (poll_id, option_id, points) VALUES ('name-the-mascot', 'eledancers', 3)$q$);
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_poll_options('name-the-mascot',
  '[{"option_id":"eledancers","points":3,"label":"Eledancers"},{"option_id":"spinvokers","points":2},{"option_id":"piroufae","points":1}]'::jsonb);
SELECT test_support.assert_true(
  (SELECT points FROM public.pool_options WHERE poll_id = 'name-the-mascot' AND option_id = 'eledancers') = 3
  AND (SELECT count(*) = 3 FROM public.pool_options WHERE poll_id = 'name-the-mascot'),
  'the organizer publishes the trusted per-option weights');
-- Re-publishing a smaller set drops the options no longer offered.
SELECT public.save_poll_options('name-the-mascot',
  '[{"option_id":"eledancers","points":3},{"option_id":"spinvokers","points":2}]'::jsonb);
SELECT test_support.assert_true(
  (SELECT count(*) = 2 FROM public.pool_options WHERE poll_id = 'name-the-mascot')
  AND NOT EXISTS (SELECT 1 FROM public.pool_options WHERE poll_id = 'name-the-mascot' AND option_id = 'piroufae'),
  're-publishing removes options that are gone');
RESET ROLE;

-- Answering is account-only AND pass-linked; neither an anonymous session, an unlinked
-- account, nor a direct insert gets in. (The full award + lock flow is in points-pool.sql,
-- which has a linked attendee.)
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
DO $$
BEGIN
  PERFORM public.answer_poll('name-the-mascot', 'eledancers');
  RAISE EXCEPTION 'an anonymous session answered a pool';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
DO $$
BEGIN
  PERFORM public.answer_poll('name-the-mascot', 'eledancers');
  RAISE EXCEPTION 'an account with no linked pass earned points';
EXCEPTION WHEN SQLSTATE '22023' THEN NULL;  -- no_pass
END;
$$;
SELECT test_support.assert_denied($q$INSERT INTO public.poll_votes (poll_id, option_id) VALUES ('name-the-mascot', 'eledancers')$q$);
RESET ROLE;

-- Schema 37: question settings (explanations, free-text kind) and anonymous text answers.
SELECT test_support.assert_true(
  NOT has_function_privilege('anon', 'public.save_poll_question(text,text,int,text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.save_poll_question(text,text,int,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.answer_poll_text(text,text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.answer_poll_text(text,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.my_pool_answers()', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.my_pool_answers()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.pool_text_answer_list()', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.pool_text_answer_list()', 'EXECUTE'),
  'the schema-37 pool functions are for signed-in sessions only');
SELECT test_support.assert_true(
  NOT has_table_privilege('authenticated', 'public.pool_text_answers', 'SELECT,INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege('anon', 'public.pool_text_answers', 'SELECT,INSERT,UPDATE,DELETE')
  AND has_table_privilege('authenticated', 'public.pool_questions', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.pool_questions', 'INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege('anon', 'public.pool_questions', 'SELECT'),
  'free-text answers are read only through the organizer RPC; question settings are organizer-read, RPC-written');
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
DO $$
BEGIN
  PERFORM public.save_poll_question('feedback', 'text', 1, 'Thanks!');
  RAISE EXCEPTION 'a non-organizer saved a question';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
DO $$
BEGIN
  PERFORM public.pool_text_answer_list();
  RAISE EXCEPTION 'a non-organizer read the free-text answers';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
RESET ROLE;

-- Schema 39: surveys. Answers and submissions are reached only through the RPCs.
SELECT test_support.assert_true(
  NOT has_function_privilege('anon', 'public.save_survey(text,text,int,boolean,jsonb)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.save_survey(text,text,int,boolean,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.submit_survey(text,jsonb)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.submit_survey(text,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.survey_status(text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.survey_status(text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.survey_report()', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.survey_report()', 'EXECUTE'),
  'the schema-39 survey functions are for signed-in sessions only');
SELECT test_support.assert_true(
  NOT has_table_privilege('authenticated', 'public.survey_responses', 'SELECT,INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege('anon', 'public.survey_responses', 'SELECT,INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege('authenticated', 'public.survey_submissions', 'SELECT,INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege('anon', 'public.survey_submissions', 'SELECT,INSERT,UPDATE,DELETE')
  AND has_table_privilege('authenticated', 'public.surveys', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.surveys', 'INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege('anon', 'public.surveys', 'SELECT'),
  'survey answers and submissions are RPC-only; survey settings are organizer-read, RPC-written');
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
DO $$
BEGIN
  PERFORM public.save_survey('feedback', 'Feedback', 1, true, '{}'::jsonb);
  RAISE EXCEPTION 'a non-organizer saved a survey';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
DO $$
BEGIN
  PERFORM public.survey_report();
  RAISE EXCEPTION 'a non-organizer read the survey report';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.surveys), 'a non-organizer reads no survey settings');
RESET ROLE;

-- Aggregated answer counts stay organizer-only; a plain account is refused.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
DO $$
BEGIN
  PERFORM public.poll_vote_counts();
  RAISE EXCEPTION 'a non-organizer read the answer counts';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT test_support.assert_true(
  jsonb_typeof(public.poll_vote_counts()) = 'array',
  'organizers read the per-option answer counts');
RESET ROLE;

-- Re-running the setup is safe (idempotent) — exercised by the runner applying it twice.
SELECT 'app schema RLS tests passed';
