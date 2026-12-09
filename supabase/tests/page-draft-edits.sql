-- page_draft_edits (20261209120000): who can log, read, mark undone and clear Claude's draft
-- edits for a page.
--   (a) the owner logs a batch through log_page_draft_edits: rows carry their id and the
--       database clock; more than 40 edits are refused;
--   (b) a stranger sees nothing, cannot log, mark undone or delete;
--   (c) a co-editor reads the owner's edits and marks one undone in their own name, but cannot
--       rewrite a logged value, mark it undone in someone else's name, or log in another's name;
--   (d) anon can do none of it.
-- Self-contained (BEGIN/ROLLBACK + RAISE), same conventions as page-search-setup-proposals.sql.
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users(id, email) VALUES
  ('54000000-0000-4000-8000-000000000001', 'draft-owner@example.test'),
  ('54000000-0000-4000-8000-000000000002', 'draft-stranger@example.test'),
  ('54000000-0000-4000-8000-000000000003', 'draft-coeditor@example.test');
INSERT INTO public.pages_v2(id, owner_id, slug, status, default_locale, hero_layout, hero_content, nav_mode)
VALUES ('64000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
        'draft-page', 'published', 'es', 'centered', '{}', 'menu');
INSERT INTO public.page_collaborators(page_id, user_id, role, accepted_at) VALUES
  ('64000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000003', 'editor', now());

-- (a) the owner logs a batch.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '54000000-0000-4000-8000-000000000001';
DO $$
DECLARE
  n integer;
BEGIN
  n := public.log_page_draft_edits('64000000-0000-4000-8000-000000000001', gen_random_uuid(), 'tidy titles',
    '[{"target":"page.seo_description","before":"Old","after":"New"},{"target":"page.business_phone","before":"","after":"+34 600 000 000"}]'::jsonb);
  IF n <> 2 THEN RAISE EXCEPTION 'two edits should be logged, got %', n; END IF;
  IF (SELECT count(*) FROM public.page_draft_edits
      WHERE edited_by = '54000000-0000-4000-8000-000000000001' AND reason = 'tidy titles' AND undone_at IS NULL) <> 2 THEN
    RAISE EXCEPTION 'logged edits should name the caller and the reason';
  END IF;
  BEGIN
    PERFORM public.log_page_draft_edits('64000000-0000-4000-8000-000000000001', gen_random_uuid(), NULL,
      (SELECT jsonb_agg(jsonb_build_object('target', 'page.title', 'before', '', 'after', 'x')) FROM generate_series(1, 41)));
    RAISE EXCEPTION 'more than 40 edits must be refused';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END $$;

-- (b) a stranger sees nothing and changes nothing.
SET LOCAL request.jwt.claim.sub = '54000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.page_draft_edits) <> 0 THEN
    RAISE EXCEPTION 'a stranger must not read another page''s draft edits';
  END IF;
  BEGIN
    PERFORM public.log_page_draft_edits('64000000-0000-4000-8000-000000000001', gen_random_uuid(), NULL,
      '[{"target":"page.title","before":"","after":"forged"}]'::jsonb);
    RAISE EXCEPTION 'a stranger must not log edits for a page they cannot edit';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.page_draft_edits SET undone_at = now() WHERE page_id = '64000000-0000-4000-8000-000000000001';
  IF FOUND THEN RAISE EXCEPTION 'a stranger must not mark edits undone'; END IF;
  DELETE FROM public.page_draft_edits WHERE page_id = '64000000-0000-4000-8000-000000000001';
  IF FOUND THEN RAISE EXCEPTION 'a stranger must not delete draft edits'; END IF;
END $$;

-- (c) a co-editor reads, marks undone in their own name only, and cannot rewrite values.
SET LOCAL request.jwt.claim.sub = '54000000-0000-4000-8000-000000000003';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.page_draft_edits) <> 2 THEN
    RAISE EXCEPTION 'a co-editor should read the page''s draft edits';
  END IF;
  UPDATE public.page_draft_edits SET undone_at = now(), undone_by = '54000000-0000-4000-8000-000000000003'
  WHERE target = 'page.seo_description';
  IF NOT FOUND THEN RAISE EXCEPTION 'a co-editor should mark an edit undone'; END IF;
  BEGIN
    UPDATE public.page_draft_edits SET after_value = 'forged' WHERE target = 'page.seo_description';
    RAISE EXCEPTION 'a logged value must not be rewritten';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.page_draft_edits SET undone_by = '54000000-0000-4000-8000-000000000001'
    WHERE target = 'page.business_phone';
    RAISE EXCEPTION 'an edit must not be marked undone in someone else''s name';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.page_draft_edits(page_id, batch_id, target, before_value, after_value, edited_by)
    VALUES ('64000000-0000-4000-8000-000000000001', gen_random_uuid(), 'page.title', '', 'x',
            '54000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'a co-editor must not log an edit in the owner''s name';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- (d) anon can do none of it.
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM count(*) FROM public.page_draft_edits;
    RAISE EXCEPTION 'anon must not read draft edits';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.log_page_draft_edits('64000000-0000-4000-8000-000000000001', gen_random_uuid(), NULL, '[]'::jsonb);
    RAISE EXCEPTION 'anon must not log draft edits';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

ROLLBACK;
