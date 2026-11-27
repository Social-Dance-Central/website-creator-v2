-- After upgrade-from-33-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-33 festival project to schema 34 (a team's score includes its members' points).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 34) THEN
    RAISE EXCEPTION 'upgrade did not record schema 34';
  END IF;
  -- Points scanned before the upgrade count for the team at once (computed, no backfill).
  IF public.team_member_points() IS DISTINCT FROM '{"eledancers": 8}'::jsonb THEN
    RAISE EXCEPTION 'the members'' points before the upgrade do not count: %', public.team_member_points();
  END IF;
  -- The scoreboard (admin adds) and the personal points are untouched.
  IF (SELECT points FROM public.live_scores WHERE team_id = 'eledancers') <> 10 THEN
    RAISE EXCEPTION 'the upgrade changed the team scoreboard';
  END IF;
  IF (SELECT sum(points) FROM public.points_awards) <> 12 THEN
    RAISE EXCEPTION 'the upgrade changed personal points';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgname IN ('points_awards_stamp_live_scores', 'attendees_team_stamp_live_scores', 'live_scores_meta_forward') AND NOT tgisinternal) <> 3 THEN
    RAISE EXCEPTION 'the scoreboard stamp triggers are missing (or doubled by the re-run)';
  END IF;
END;
$$;
SELECT 'app schema upgrade (33 → 34) tests passed';
