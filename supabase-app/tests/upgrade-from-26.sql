-- After upgrade-from-26-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-26 festival project to schema 27 (admins add points to a team from the app).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 27) THEN
    RAISE EXCEPTION 'upgrade did not record schema 27';
  END IF;
  -- The new tables exist.
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'team_points_presets')
     OR NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'team_points_awards') THEN
    RAISE EXCEPTION 'team points tables are missing';
  END IF;
  -- The existing scoreboard is untouched by the upgrade.
  IF (SELECT points FROM public.live_scores WHERE team_id = 'reds') IS DISTINCT FROM 12 THEN
    RAISE EXCEPTION 'the upgrade changed the existing scoreboard';
  END IF;
  -- adjust_team_score is organizers-only: a session that is not one is refused (42501),
  -- so the scoreboard stays as it was.
  BEGIN
    PERFORM public.adjust_team_score('reds', 5, NULL, NULL);
    RAISE EXCEPTION 'adjust_team_score did not refuse a non-organizer';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
  IF (SELECT points FROM public.live_scores WHERE team_id = 'reds') IS DISTINCT FROM 12 THEN
    RAISE EXCEPTION 'a refused adjustment still changed the scoreboard';
  END IF;
END;
$$;
SELECT 'app schema upgrade (26 → 27) tests passed';
