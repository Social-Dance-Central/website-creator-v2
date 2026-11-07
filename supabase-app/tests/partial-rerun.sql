-- Runs after a re-run of setup.sql that FAILED partway (scripts/test-db-security.sh
-- injects an error after 0002, i.e. after 0001 re-created the pre-schema-8
-- is_app_organizer() and the 4-argument register_push_subscription(), and 0002
-- re-granted organizers profile_public). setup.sql is one transaction (SEC-APP-3),
-- so none of that may survive: the project is exactly as before the failed run.
SELECT test_support.assert_true(
  pg_get_functiondef(coalesce(to_regprocedure('public.app_organizer_role()'), 'public.is_app_organizer()'::regprocedure)) LIKE '%amr%',
  'a failed re-run left the pre-schema-8 organizer check active');
SELECT test_support.assert_true(
  NOT has_column_privilege('authenticated', 'public.attendees', 'profile_public', 'INSERT,UPDATE'),
  'a failed re-run handed profile_public back to organizers');
SELECT test_support.assert_true(
  to_regprocedure('public.register_push_subscription(text,text,text,text)') IS NULL
  AND to_regprocedure('public.claim_session_reminders(text[])') IS NULL
  AND to_regprocedure('public.register_push_subscription(text,text,text,text,text)') IS NOT NULL
  AND to_regprocedure('public.claim_session_reminders(text[],integer)') IS NOT NULL,
  'a failed re-run left the pre-schema-9 overloads behind');
SELECT test_support.assert_true(
  (SELECT max(version) FROM public.app_schema_version) = :app_version, 'schema version unchanged by the failed re-run');
-- 0001 re-created the attendee policies without schema 12's session check: rolled back too.
SELECT test_support.assert_true(
  (SELECT count(*) = 7 FROM pg_policies
   WHERE schemaname = 'public' AND tablename IN ('bookmarks', 'push_subscriptions')
     AND coalesce(qual, with_check) LIKE '%is_trusted_attendee_session%'),
  'a failed re-run left an attendee policy without the trusted-session check');
SELECT 'app schema failed re-run tests passed';
