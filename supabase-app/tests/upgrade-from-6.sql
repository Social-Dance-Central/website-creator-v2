-- After upgrade-from-6-fixture.sql and the full setup.sql: what upgrading a live
-- schema-6 festival project to schema 7 (bookmark reminders) does to its rows.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 7) THEN
    RAISE EXCEPTION 'upgrade did not record schema 7';
  END IF;
  -- The key check is NOT VALID: rows stored before schema 7 do not abort the upgrade…
  IF (SELECT count(*) FROM public.bookmarks) <> 2 OR (SELECT count(*) FROM public.reminders_sent) <> 1 THEN
    RAISE EXCEPTION 'upgrade lost bookmarks or reminder bookkeeping';
  END IF;
  -- …but new rows must use the `<section id>/<session id>` key.
  BEGIN
    INSERT INTO public.bookmarks (user_id, session_id) VALUES ('d1000000-0000-4000-8000-000000000001', 'another legacy id');
    RAISE EXCEPTION 'malformed bookmark key accepted after the upgrade';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'bookmarks_session_id_idx') THEN
    RAISE EXCEPTION 'upgrade did not index bookmarks by session';
  END IF;
  IF has_function_privilege('authenticated', 'public.claim_session_reminders(text[],integer)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.claim_session_reminders(text[],integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'claim_session_reminders must be service-role only after the upgrade';
  END IF;
END;
$$;
-- The claim works on upgraded data and skips what was already recorded.
SET ROLE service_role;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.claim_session_reminders(ARRAY['legacy session id', 'sec-9/s-9'])) <> 1 THEN
    RAISE EXCEPTION 'claim on upgraded data should return only the unrecorded reminder';
  END IF;
END;
$$;
RESET ROLE;
SELECT 'app schema upgrade (6 → 7) tests passed';
