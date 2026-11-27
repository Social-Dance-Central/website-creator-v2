-- Runs after rls.sql and ANOTHER run of setup.sql (scripts/test-db-security.sh):
-- the schema-6 backfill made every profile private exactly once, while upgrading
-- from a schema before 6. Running the setup again later must never undo an
-- attendee's opt-in (rls.sql made Ana's profile public).
SELECT test_support.assert_true(
  (SELECT profile_public FROM public.attendees WHERE id = 'c0000000-0000-4000-8000-000000000001'),
  'running the setup SQL again kept a public profile public (backfill is one-time)');
SELECT test_support.assert_true(
  (SELECT NOT profile_public FROM public.attendees WHERE id = 'c0000000-0000-4000-8000-000000000002'),
  'a private profile stays private');
SELECT test_support.assert_true(
  NOT has_column_privilege('authenticated', 'public.attendees', 'profile_public', 'INSERT,UPDATE'),
  'running the setup SQL again does not hand profile_public back to organizers');
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM pg_constraint WHERE conname = 'push_subscriptions_endpoint_push_service')
  AND (SELECT count(*) = 1 FROM pg_constraint WHERE conname = 'announcements_url_check'),
  'schema 6 constraints exist once after re-running the setup');
-- Schema 8's organizer check survives a re-run (0001 re-creates the pre-amr version; 0008 replaces it).
SELECT test_support.assert_true(
  pg_get_functiondef('public.is_app_organizer()'::regprocedure) LIKE '%app_organizer_role%'
  AND pg_get_functiondef('public.app_organizer_role()'::regprocedure) LIKE '%amr%',
  'is_app_organizer keeps the emailed-code (amr) check (schema 16: through app_organizer_role) after re-running the setup');
-- Schema 9: re-running drops the overloads 0001/0007 re-create; the key check exists once.
SELECT test_support.assert_true(
  to_regprocedure('public.register_push_subscription(text,text,text,text)') IS NULL
  AND to_regprocedure('public.claim_session_reminders(text[])') IS NULL
  AND to_regprocedure('public.register_push_subscription(text,text,text,text,text)') IS NOT NULL
  AND to_regprocedure('public.claim_session_reminders(text[],integer)') IS NOT NULL
  AND (SELECT count(*) = 1 FROM pg_constraint WHERE conname = 'push_subscriptions_push_public_key_format'),
  'schema 9 functions and constraint exist once after re-running the setup');
-- Schema 10: re-running keeps every announcement's type (0001 re-states the old column
-- grants, 0010 adds kind back) and the kind check exists once.
SELECT test_support.assert_true(
  (SELECT kind = 'urgent' FROM public.announcements WHERE title = 'Workshop moved')
  AND (SELECT kind = 'info' FROM public.announcements WHERE id = 'b0000000-0000-4000-8000-000000000001')
  AND has_column_privilege('authenticated', 'public.announcements', 'kind', 'INSERT,UPDATE')
  AND (SELECT count(*) = 1 FROM pg_constraint WHERE conname = 'announcements_kind_check'),
  'schema 10 announcement types and grants survive re-running the setup');
-- Schema 12: 0001 re-creates the attendee policies without the session check; 0012 puts it back on all seven.
SELECT test_support.assert_true(
  (SELECT count(*) = 7 FROM pg_policies
   WHERE schemaname = 'public' AND tablename IN ('bookmarks', 'push_subscriptions')
     AND coalesce(qual, with_check) LIKE '%is_trusted_attendee_session%')
  AND pg_get_functiondef('public.register_push_subscription(text,text,text,text,text)'::regprocedure) LIKE '%is_trusted_attendee_session%'
  AND (SELECT count(*) = 1 FROM pg_constraint WHERE conname = 'push_subscriptions_key_lengths'),
  'schema 12 session checks and key bounds survive re-running the setup');
-- Schema 13: the publish function exists once, still an invoker closed to anon, and the scores rls.sql published are kept.
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM pg_proc WHERE proname = 'publish_live_scores' AND pronamespace = 'public'::regnamespace)
  AND (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.publish_live_scores(jsonb)'::regprocedure)
  AND NOT has_function_privilege('anon', 'public.publish_live_scores(jsonb)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.publish_live_scores(jsonb)', 'EXECUTE')
  AND (SELECT count(*) = 2 FROM public.live_scores),
  'schema 13 publish function, its grants and the published scores survive re-running the setup');
-- Schema 14: the legacy-ticket copy is one-time (rls.sql's TT-100x were entered after the
-- first setup, so they never become tickets); refs are stable; the attendee triggers are
-- the schema-14 ones (plus schema 34's scoreboard stamp on a team change); organizers keep
-- the kind column.
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.tickets WHERE source = 'manual')
  AND (SELECT ref FROM public.attendees WHERE name = 'Maria Garcia') = (SELECT value FROM test_support.vars WHERE name = 'maria_ref')
  AND pg_get_functiondef('public.attendees_before_write()'::regprocedure) LIKE '%wristband_blocks%'
  AND (SELECT count(*) = 3 FROM pg_trigger WHERE tgrelid = 'public.attendees'::regclass AND NOT tgisinternal)
  AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.attendees'::regclass AND tgname = 'attendees_team_stamp_live_scores')
  AND has_column_privilege('authenticated', 'public.attendees', 'kind', 'INSERT,UPDATE')
  AND NOT has_column_privilege('authenticated', 'public.attendees', 'user_id', 'INSERT,UPDATE')
  AND (SELECT count(*) = 1 FROM pg_constraint WHERE conname = 'attendees_ref_format'),
  'schema 14 backfill, refs, triggers and grants survive re-running the setup');
SELECT 'app schema re-run tests passed';
