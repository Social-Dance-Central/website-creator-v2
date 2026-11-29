-- After upgrade-from-37-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-37 festival project to schema 38 (vote questions, not for your own team).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 38) THEN
    RAISE EXCEPTION 'upgrade did not record schema 38';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'pool_options' AND column_name = 'team') THEN
    RAISE EXCEPTION 'pool_options.team is missing after the upgrade';
  END IF;
  IF EXISTS (SELECT 1 FROM public.pool_options WHERE poll_id = 'quiz' AND team IS NOT NULL) THEN
    RAISE EXCEPTION 'existing options got a team';
  END IF;
  IF (SELECT kind || ':' || points || ':' || explanation FROM public.pool_questions WHERE poll_id = 'quiz') <> 'choice:1:Because.' THEN
    RAISE EXCEPTION 'the upgrade changed an existing question';
  END IF;
  -- A vote question is now allowed.
  INSERT INTO public.pool_questions (poll_id, kind, points) VALUES ('upgrade-vote', 'vote', 0);
  DELETE FROM public.pool_questions WHERE poll_id = 'upgrade-vote';
END;
$$;
SELECT 'app schema upgrade (37 → 38) tests passed';
