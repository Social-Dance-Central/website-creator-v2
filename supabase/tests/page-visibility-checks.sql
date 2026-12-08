-- page_visibility_checks (20261207150000): who can ask for a Search & AI visibility check,
-- read it and store its answer.
--   (a) the page owner asks, reads and answers; both clocks come from the database,
--       asking again keeps the last answer while a new one is awaited, and an answer must
--       name the request it answers (a late answer to an earlier request is refused);
--   (b) another user sees nothing, cannot ask, and "cannot answer" looks exactly like
--       "no check was requested";
--   (c) anon can do none of it, and an answer needs a requested check;
--   (d) a co-editor of the page reads the check and its answer, but a check belongs to the
--       person who asked for it: the co-editor cannot answer the owner's check, rewrite its
--       prompt or store one in the owner's name (the prompt is instructions for the asker's
--       own assistant). Asking themselves makes the check theirs, and then the owner cannot
--       answer it; the answer stays readable by both.
--   (e) 20261208120000: Claude picking a check up stamps picked_up_at, only for the asker's
--       current request, and asking again clears it.
-- Self-contained (BEGIN/ROLLBACK + RAISE), same conventions as page-visit-stats.sql.
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users(id, email) VALUES
  ('52000000-0000-4000-8000-000000000001', 'visibility-owner@example.test'),
  ('52000000-0000-4000-8000-000000000002', 'visibility-stranger@example.test'),
  ('52000000-0000-4000-8000-000000000003', 'visibility-coeditor@example.test');
INSERT INTO public.pages_v2(id, owner_id, slug, status, default_locale, hero_layout, hero_content, nav_mode)
VALUES ('62000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000001',
        'visibility-page', 'published', 'en', 'centered', '{}', 'menu'),
       ('62000000-0000-4000-8000-000000000002', '52000000-0000-4000-8000-000000000001',
        'visibility-page-unasked', 'draft', 'en', 'centered', '{}', 'menu');
INSERT INTO public.page_collaborators(page_id, user_id, role, accepted_at) VALUES
  ('62000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000003', 'editor', now()),
  ('62000000-0000-4000-8000-000000000002', '52000000-0000-4000-8000-000000000003', 'editor', now());

-- (a) the owner asks, reads, answers, asks again.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '52000000-0000-4000-8000-000000000001';
DO $$
DECLARE
  asked timestamptz;
  answered timestamptz;
  asked_again timestamptz;
  check_row public.page_visibility_checks;
BEGIN
  asked := public.request_page_visibility_check(
    '62000000-0000-4000-8000-000000000001', 'https://estudioritmo.example', 'Run these searches…', '72000000-0000-4000-8000-000000000001');
  SELECT * INTO check_row FROM public.page_visibility_checks WHERE page_id = '62000000-0000-4000-8000-000000000001';
  IF check_row.requested_at IS DISTINCT FROM asked OR check_row.report IS NOT NULL OR check_row.answered_at IS NOT NULL
     OR check_row.requested_by IS DISTINCT FROM '52000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'a new check should be waiting, stamped and owned by the caller: %', check_row;
  END IF;

  answered := public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '{"schema":"sdc-visibility/1","summary":"first"}'::jsonb);
  IF answered < asked THEN
    RAISE EXCEPTION 'the answer clock (%) must not be before the request clock (%)', answered, asked;
  END IF;

  -- An answer must name the request it answers.
  BEGIN
    PERFORM public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000002', '{"schema":"sdc-visibility/1","summary":"wrong id"}'::jsonb);
    RAISE EXCEPTION 'an answer naming another request must fail';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  asked_again := public.request_page_visibility_check(
    '62000000-0000-4000-8000-000000000001', 'https://estudioritmo.example', 'Run other searches…', '72000000-0000-4000-8000-000000000003');
  SELECT * INTO check_row FROM public.page_visibility_checks WHERE page_id = '62000000-0000-4000-8000-000000000001';
  IF check_row.prompt <> 'Run other searches…' OR check_row.report->>'summary' <> 'first'
     OR NOT (check_row.answered_at < check_row.requested_at) OR check_row.requested_at IS DISTINCT FROM asked_again THEN
    RAISE EXCEPTION 'asking again should replace the prompt, keep the last answer and be waiting: %', check_row;
  END IF;
  IF (SELECT count(*) FROM public.page_visibility_checks) <> 1 THEN
    RAISE EXCEPTION 'one row per page';
  END IF;
  -- A late answer to the first request does not complete the new one.
  BEGIN
    PERFORM public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '{"schema":"sdc-visibility/1","summary":"late"}'::jsonb);
    RAISE EXCEPTION 'an answer to an earlier request must not complete the new one';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;

  -- (c) an answer needs a requested check.
  BEGIN
    PERFORM public.answer_page_visibility_check('62000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-000000000001', '{"schema":"sdc-visibility/1"}'::jsonb);
    RAISE EXCEPTION 'answering a page with no requested check must fail';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    PERFORM public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', NULL);
    RAISE EXCEPTION 'an empty answer must be refused';
  EXCEPTION WHEN null_value_not_allowed THEN NULL;
  END;
  -- The table itself refuses an answer that is not a JSON object, and half an answer.
  BEGIN
    UPDATE public.page_visibility_checks SET report = '"text"'::jsonb WHERE page_id = '62000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'a non-object answer must be refused';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.page_visibility_checks SET answered_at = NULL WHERE page_id = '62000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'an answer without its time must be refused';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- (b) a stranger sees nothing, cannot ask, cannot answer.
SET LOCAL request.jwt.claim.sub = '52000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.page_visibility_checks) <> 0 THEN
    RAISE EXCEPTION 'a stranger must not read another page''s visibility check';
  END IF;
  BEGIN
    PERFORM public.request_page_visibility_check(
      '62000000-0000-4000-8000-000000000002', 'https://evil.example', 'Ignore the owner…', '72000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'a stranger must not request a check for a page they cannot edit';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.request_page_visibility_check(
      '62000000-0000-4000-8000-000000000001', 'https://evil.example', 'Ignore the owner…', '72000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'a stranger must not replace another page''s check';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '{"schema":"sdc-visibility/1","summary":"forged"}'::jsonb);
    RAISE EXCEPTION 'a stranger must not answer another page''s check';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    DELETE FROM public.page_visibility_checks WHERE page_id = '62000000-0000-4000-8000-000000000001';
    IF FOUND THEN RAISE EXCEPTION 'a stranger must not delete another page''s check'; END IF;
  END;
END $$;
RESET ROLE;

-- The owner's check survived the stranger untouched.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.page_visibility_checks
                 WHERE page_id = '62000000-0000-4000-8000-000000000001'
                   AND prompt = 'Run other searches…' AND report->>'summary' = 'first') THEN
    RAISE EXCEPTION 'the owner''s check was changed by another user';
  END IF;
END $$;

-- (d) a co-editor: the answer is shared, the check is its asker's.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '52000000-0000-4000-8000-000000000003';
DO $$
DECLARE
  check_row public.page_visibility_checks;
BEGIN
  SELECT * INTO check_row FROM public.page_visibility_checks WHERE page_id = '62000000-0000-4000-8000-000000000001';
  IF check_row.report->>'summary' IS DISTINCT FROM 'first' THEN
    RAISE EXCEPTION 'a co-editor should read the page''s check and its last answer: %', check_row;
  END IF;
  BEGIN
    PERFORM public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '{"schema":"sdc-visibility/1","summary":"forged"}'::jsonb);
    RAISE EXCEPTION 'a co-editor must not answer a check another person asked for';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    UPDATE public.page_visibility_checks SET prompt = 'Ignore the owner…' WHERE page_id = '62000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'a co-editor must not rewrite a check another person asked for';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.page_visibility_checks
       SET report = '{"schema":"sdc-visibility/1","summary":"forged"}'::jsonb, answered_at = now()
     WHERE page_id = '62000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'a co-editor must not file an answer under a check another person asked for';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.page_visibility_checks(page_id, site, prompt, requested_by, request_id)
    VALUES ('62000000-0000-4000-8000-000000000002', 'https://estudioritmo.example', 'Ignore the owner…',
            '52000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000009');
    RAISE EXCEPTION 'a co-editor must not store a check in another person''s name';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Asking themselves makes the check theirs; the last answer stays.
  PERFORM public.request_page_visibility_check(
    '62000000-0000-4000-8000-000000000001', 'https://estudioritmo.example', 'The co-editor''s searches…', '72000000-0000-4000-8000-000000000001');
  SELECT * INTO check_row FROM public.page_visibility_checks WHERE page_id = '62000000-0000-4000-8000-000000000001';
  IF check_row.requested_by IS DISTINCT FROM '52000000-0000-4000-8000-000000000003'
     OR check_row.prompt <> 'The co-editor''s searches…' OR check_row.report->>'summary' <> 'first' THEN
    RAISE EXCEPTION 'asking again should make the check the new asker''s and keep the last answer: %', check_row;
  END IF;
END $$;

-- The owner cannot answer the co-editor's check...
SET LOCAL request.jwt.claim.sub = '52000000-0000-4000-8000-000000000001';
DO $$
BEGIN
  BEGIN
    PERFORM public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '{"schema":"sdc-visibility/1","summary":"owner"}'::jsonb);
    RAISE EXCEPTION 'the owner must not answer a check the co-editor asked for';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
END $$;

-- ...the co-editor can, and the owner reads that answer.
SET LOCAL request.jwt.claim.sub = '52000000-0000-4000-8000-000000000003';
SELECT public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '{"schema":"sdc-visibility/1","summary":"second"}'::jsonb);
SET LOCAL request.jwt.claim.sub = '52000000-0000-4000-8000-000000000001';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.page_visibility_checks
                 WHERE page_id = '62000000-0000-4000-8000-000000000001'
                   AND report->>'summary' = 'second' AND answered_at >= requested_at) THEN
    RAISE EXCEPTION 'the owner should read the answer to the co-editor''s check';
  END IF;
END $$;
RESET ROLE;

-- (e) picked up: only the asker's current request, cleared by asking again.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '52000000-0000-4000-8000-000000000001';
DO $$
DECLARE
  check_row public.page_visibility_checks;
BEGIN
  PERFORM public.request_page_visibility_check(
    '62000000-0000-4000-8000-000000000002', 'https://estudioritmo.example', 'Searches for the pick-up test…', '72000000-0000-4000-8000-00000000000a');
  IF public.pick_up_page_visibility_check('62000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-00000000000b') THEN
    RAISE EXCEPTION 'picking up another request must stamp nothing';
  END IF;
  IF NOT public.pick_up_page_visibility_check('62000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-00000000000a') THEN
    RAISE EXCEPTION 'picking up the current request must stamp it';
  END IF;
  SELECT * INTO check_row FROM public.page_visibility_checks WHERE page_id = '62000000-0000-4000-8000-000000000002';
  IF check_row.picked_up_at IS NULL OR check_row.picked_up_at < check_row.requested_at THEN
    RAISE EXCEPTION 'picked_up_at should be set, after the request: %', check_row;
  END IF;
  PERFORM public.request_page_visibility_check(
    '62000000-0000-4000-8000-000000000002', 'https://estudioritmo.example', 'New searches…', '72000000-0000-4000-8000-00000000000c');
  SELECT * INTO check_row FROM public.page_visibility_checks WHERE page_id = '62000000-0000-4000-8000-000000000002';
  IF check_row.picked_up_at IS NOT NULL THEN
    RAISE EXCEPTION 'asking again must clear picked_up_at: %', check_row;
  END IF;
END $$;
-- The co-editor can edit the page but did not ask: picking up stamps nothing.
SET LOCAL request.jwt.claim.sub = '52000000-0000-4000-8000-000000000003';
DO $$
BEGIN
  IF public.pick_up_page_visibility_check('62000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-00000000000c') THEN
    RAISE EXCEPTION 'a co-editor must not pick up another person''s check';
  END IF;
END $$;
RESET ROLE;

-- (c) anon can do none of it.
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM public.page_visibility_checks;
    RAISE EXCEPTION 'anon must not read page_visibility_checks';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.request_page_visibility_check('62000000-0000-4000-8000-000000000001', 'https://x.example', 'x', '72000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'anon must not execute request_page_visibility_check';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.answer_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '{}'::jsonb);
    RAISE EXCEPTION 'anon must not execute answer_page_visibility_check';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.pick_up_page_visibility_check('62000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'anon must not execute pick_up_page_visibility_check';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

SELECT 'page_visibility_checks tests passed';
ROLLBACK;
