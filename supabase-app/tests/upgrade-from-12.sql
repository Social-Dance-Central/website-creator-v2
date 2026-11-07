-- After upgrade-from-12-fixture.sql and the full setup.sql: upgrading a live
-- schema-12 festival project to schema 13 (one-transaction score publish).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 13) THEN
    RAISE EXCEPTION 'upgrade did not record schema 13';
  END IF;
  -- The scoreboard and its publish time are kept as they were.
  IF (SELECT jsonb_object_agg(team_id, points) FROM public.live_scores) IS DISTINCT FROM '{"red": 10, "blue": 4}'::jsonb
     OR (SELECT updated_at FROM public.live_scores_meta) IS DISTINCT FROM '2026-11-01T18:00:00Z'::timestamptz THEN
    RAISE EXCEPTION 'upgrade changed the published scores or their time';
  END IF;
  IF has_function_privilege('anon', 'public.publish_live_scores(jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.publish_live_scores(jsonb)', 'EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid = 'public.publish_live_scores(jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'schema 13 grants are wrong after the upgrade';
  END IF;
  IF pg_get_functiondef(coalesce(to_regprocedure('public.app_organizer_role()'), 'public.is_app_organizer()'::regprocedure)) NOT LIKE '%amr%' THEN
    RAISE EXCEPTION 'the upgrade brought back the pre-schema-8 organizer check';
  END IF;
END;
$$;

SET ROLE authenticated;
-- The organizer (a code session) publishes with one call; the old requests keep working too
-- (an editor from before schema 13).
SELECT set_config('request.jwt.claim.sub', 'ec000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000001","email":"org@fest.test","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
SELECT public.publish_live_scores('{"red": 11, "green": 2}'::jsonb);
RESET ROLE;
DO $$
BEGIN
  IF (SELECT jsonb_object_agg(team_id, points) FROM public.live_scores) IS DISTINCT FROM '{"red": 11, "green": 2}'::jsonb
     OR (SELECT updated_at < now() - interval '1 minute' FROM public.live_scores_meta) THEN
    RAISE EXCEPTION 'the organizer''s publish after the upgrade did not land';
  END IF;
END;
$$;
SET ROLE authenticated;
INSERT INTO public.live_scores (team_id, points) VALUES ('red', 12)
  ON CONFLICT (team_id) DO UPDATE SET points = excluded.points;
DELETE FROM public.live_scores_meta WHERE id = 1;
INSERT INTO public.live_scores_meta (id) VALUES (1);
-- Anyone else is refused.
SELECT set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000001","email":"org@fest.test","is_anonymous":false,"amr":[{"method":"password","timestamp":1}]}', false);
DO $$
BEGIN
  PERFORM public.publish_live_scores('{"red": 0}'::jsonb);
  RAISE EXCEPTION 'a password session published scores';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
RESET ROLE;
DO $$
BEGIN
  IF (SELECT points FROM public.live_scores WHERE team_id = 'red') IS DISTINCT FROM 12::numeric
     OR (SELECT count(*) FROM public.live_scores_meta) <> 1 THEN
    RAISE EXCEPTION 'the old publish requests stopped working, or a refused publish changed a score';
  END IF;
END;
$$;
SELECT 'app schema upgrade (12 → 13) tests passed';
