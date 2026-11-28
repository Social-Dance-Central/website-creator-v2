-- After upgrade-from-34-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-34 festival project to schema 35 (the poll became a points pool).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 35) THEN
    RAISE EXCEPTION 'upgrade did not record schema 35';
  END IF;
  -- The pre-upgrade vote survived (no data lost when the poll became a pool).
  IF NOT EXISTS (SELECT 1 FROM public.poll_votes WHERE poll_id = 'name-the-mascot' AND option_id = 'owly') THEN
    RAISE EXCEPTION 'the pre-upgrade vote was lost';
  END IF;
  -- The free re-voting RPC is retired; the pool pieces are in place.
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'cast_poll_vote') THEN
    RAISE EXCEPTION 'cast_poll_vote should be retired after the upgrade';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'answer_poll')
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'save_poll_options') THEN
    RAISE EXCEPTION 'the points pool functions are missing after the upgrade';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pool_options') THEN
    RAISE EXCEPTION 'pool_options is missing after the upgrade';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'points_awards' AND column_name = 'poll_ref') THEN
    RAISE EXCEPTION 'points_awards.poll_ref is missing after the upgrade';
  END IF;
  -- Attendees can no longer write poll_votes directly (answer_poll is the only writer).
  IF has_table_privilege('authenticated', 'public.poll_votes', 'INSERT') THEN
    RAISE EXCEPTION 'authenticated should not insert poll_votes after the upgrade';
  END IF;
END;
$$;
SELECT 'app schema upgrade (34 → 35) tests passed';
