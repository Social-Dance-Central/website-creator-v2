-- After upgrade-from-36-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-36 festival project to schema 37 (quiz explanations and free-text questions).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 37) THEN
    RAISE EXCEPTION 'upgrade did not record schema 37';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pool_questions')
     OR NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pool_text_answers') THEN
    RAISE EXCEPTION 'the schema-37 tables are missing after the upgrade';
  END IF;
  -- The locked schema-36 answer is untouched.
  IF (SELECT option_id || ':' || correct::text FROM public.poll_votes WHERE poll_id = 'quiz') IS DISTINCT FROM 'wrong:false' THEN
    RAISE EXCEPTION 'the upgrade changed an existing answer';
  END IF;
  IF (SELECT count(DISTINCT p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname IN ('answer_poll', 'answer_poll_text', 'save_poll_question', 'my_pool_answers', 'pool_text_answer_list')) <> 5 THEN
    RAISE EXCEPTION 'the pool functions are missing after the upgrade';
  END IF;
END;
$$;
SELECT 'app schema upgrade (36 → 37) tests passed';
