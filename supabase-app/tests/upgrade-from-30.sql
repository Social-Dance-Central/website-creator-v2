-- After upgrade-from-30-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-30 festival project to schema 31 (attendee poll votes).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 31) THEN
    RAISE EXCEPTION 'upgrade did not record schema 31';
  END IF;
  -- Existing team and class points survive the re-run untouched.
  IF (SELECT class_points FROM public.points_settings WHERE id) <> 7 THEN
    RAISE EXCEPTION 'the upgrade changed the class points';
  END IF;
  IF (SELECT array_agg(email || ':' || role ORDER BY email) FROM public.app_organizers WHERE email LIKE 'upg-%')
     IS DISTINCT FROM ARRAY['upg-admin@fest.test:admin', 'upg-score@fest.test:score'] THEN
    RAISE EXCEPTION 'the upgrade changed existing roles';
  END IF;
  -- The poll_votes table exists with RLS enabled.
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'poll_votes' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'poll_votes is missing or has RLS disabled after upgrade';
  END IF;
  -- The vote/upsert, admin tally and account-gate functions are present.
  IF (SELECT count(DISTINCT p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname IN ('cast_poll_vote', 'poll_vote_counts', 'is_app_account')) <> 3 THEN
    RAISE EXCEPTION 'the poll vote functions are missing after upgrade';
  END IF;
  -- The per-attendee row cap trigger is wired to poll_votes.
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE c.relname = 'poll_votes' AND t.tgname = 'poll_votes_row_cap'
  ) THEN
    RAISE EXCEPTION 'poll_votes is missing the row-cap trigger';
  END IF;
END;
$$;
SELECT 'app schema upgrade (30 → 31) tests passed';
