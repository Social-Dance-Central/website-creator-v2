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
SELECT 'app schema re-run tests passed';
