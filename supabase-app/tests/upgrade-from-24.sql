-- After upgrade-from-24-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-24 festival project to schema 25 (house announcements).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 25) THEN
    RAISE EXCEPTION 'upgrade did not record schema 25';
  END IF;
  IF to_regprocedure('public.team_push_subscriptions(text[])') IS NULL
     OR has_function_privilege('authenticated', 'public.team_push_subscriptions(text[])', 'EXECUTE')
     OR to_regprocedure('public.app_in_team(text[])') IS NULL THEN
    RAISE EXCEPTION 'the house functions are missing or open to attendees';
  END IF;
  IF (SELECT count(*) FROM public.announcements WHERE team IS NULL AND NOT team_only AND team_keys = '{}') <> 2 THEN
    RAISE EXCEPTION 'the upgrade changed an announcement';
  END IF;
END;
$$;
SELECT 'app schema upgrade (24 → 25) tests passed';
