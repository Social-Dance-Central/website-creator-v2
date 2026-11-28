-- After upgrade-from-35-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-35 festival project to schema 36 (a quiz answer locks on the first try).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 36) THEN
    RAISE EXCEPTION 'upgrade did not record schema 36';
  END IF;
  -- A schema-35 correct answer (it holds the poll's award) is backfilled as correct.
  IF (SELECT correct FROM public.poll_votes WHERE poll_id = 'quiz') IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'the earlier correct answer was not marked correct';
  END IF;
  -- A row with no award (an old schema-32 vote) is left unknown.
  IF (SELECT correct FROM public.poll_votes WHERE poll_id = 'name-the-mascot') IS NOT NULL THEN
    RAISE EXCEPTION 'a vote without an award was marked';
  END IF;
  -- Personal points are untouched.
  IF (SELECT sum(points) FROM public.points_awards WHERE poll_ref = 'quiz') <> 1 THEN
    RAISE EXCEPTION 'the upgrade changed quiz awards';
  END IF;
END;
$$;
SELECT 'app schema upgrade (35 → 36) tests passed';
