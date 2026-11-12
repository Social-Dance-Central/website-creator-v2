-- After upgrade-from-23-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-23 festival project to schema 24 (each team's private WhatsApp group).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 24) THEN
    RAISE EXCEPTION 'upgrade did not record schema 24';
  END IF;
  IF to_regclass('public.team_groups') IS NULL
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.team_groups'::regclass)
     OR has_table_privilege('authenticated', 'public.team_groups', 'SELECT')
     OR has_table_privilege('anon', 'public.team_groups', 'SELECT') THEN
    RAISE EXCEPTION 'team_groups is missing, without RLS or readable by the API roles';
  END IF;
  IF to_regprocedure('public.set_team_group(text,text[],text)') IS NULL
     OR has_function_privilege('anon', 'public.set_team_group(text,text[],text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.set_team_group(text,text[],text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.team_groups()', 'EXECUTE') THEN
    RAISE EXCEPTION 'the team group functions are missing, open to anon or closed to signed-in sessions';
  END IF;
  IF (SELECT count(*) FROM public.team_groups) <> 0
     OR NOT EXISTS (SELECT 1 FROM public.attendees WHERE name = 'Tom Team' AND team = 'Blue House') THEN
    RAISE EXCEPTION 'the upgrade invented a link or changed a team';
  END IF;
END;
$$;
SELECT 'app schema upgrade (23 → 24) tests passed';
