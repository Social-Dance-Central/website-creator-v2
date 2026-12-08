-- page_search_setup_proposals (20261209100000): who can store, read and remove a search setup
-- proposal (site name, focus keyword, other search phrases) for a page.
--   (a) the owner stores a proposal, stamped with the database clock and their id; storing
--       again replaces it (one row per page); the table refuses a non-object proposal;
--   (b) a stranger sees nothing, cannot store, replace or delete one;
--   (c) a co-editor reads the owner's proposal, cannot store one in the owner's name, and
--       replacing it makes the proposal theirs;
--   (d) anon can do none of it.
-- Self-contained (BEGIN/ROLLBACK + RAISE), same conventions as page-visibility-checks.sql.
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users(id, email) VALUES
  ('53000000-0000-4000-8000-000000000001', 'setup-owner@example.test'),
  ('53000000-0000-4000-8000-000000000002', 'setup-stranger@example.test'),
  ('53000000-0000-4000-8000-000000000003', 'setup-coeditor@example.test');
INSERT INTO public.pages_v2(id, owner_id, slug, status, default_locale, hero_layout, hero_content, nav_mode)
VALUES ('63000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001',
        'setup-page', 'published', 'es', 'centered', '{}', 'menu'),
       ('63000000-0000-4000-8000-000000000002', '53000000-0000-4000-8000-000000000001',
        'setup-page-other', 'draft', 'es', 'centered', '{}', 'menu');
INSERT INTO public.page_collaborators(page_id, user_id, role, accepted_at) VALUES
  ('63000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000003', 'editor', now());

-- (a) the owner stores and replaces a proposal.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '53000000-0000-4000-8000-000000000001';
DO $$
DECLARE
  stored timestamptz;
  row_now public.page_search_setup_proposals;
BEGIN
  stored := public.propose_page_search_setup('63000000-0000-4000-8000-000000000001',
    '{"schema":"sdc-search-setup/1","summary":"first"}'::jsonb);
  SELECT * INTO row_now FROM public.page_search_setup_proposals WHERE page_id = '63000000-0000-4000-8000-000000000001';
  IF row_now.proposed_at IS DISTINCT FROM stored OR row_now.proposed_by IS DISTINCT FROM '53000000-0000-4000-8000-000000000001'
     OR row_now.proposal->>'summary' <> 'first' THEN
    RAISE EXCEPTION 'a stored proposal should be stamped and owned by the caller: %', row_now;
  END IF;
  PERFORM public.propose_page_search_setup('63000000-0000-4000-8000-000000000001',
    '{"schema":"sdc-search-setup/1","summary":"second"}'::jsonb);
  IF (SELECT count(*) FROM public.page_search_setup_proposals) <> 1
     OR (SELECT proposal->>'summary' FROM public.page_search_setup_proposals) <> 'second' THEN
    RAISE EXCEPTION 'storing again should replace the page''s one proposal';
  END IF;
  BEGIN
    PERFORM public.propose_page_search_setup('63000000-0000-4000-8000-000000000001', '"text"'::jsonb);
    RAISE EXCEPTION 'a non-object proposal must be refused';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- (b) a stranger sees nothing and changes nothing.
SET LOCAL request.jwt.claim.sub = '53000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.page_search_setup_proposals) <> 0 THEN
    RAISE EXCEPTION 'a stranger must not read another page''s proposal';
  END IF;
  BEGIN
    PERFORM public.propose_page_search_setup('63000000-0000-4000-8000-000000000001',
      '{"schema":"sdc-search-setup/1","summary":"forged"}'::jsonb);
    RAISE EXCEPTION 'a stranger must not replace another page''s proposal';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.propose_page_search_setup('63000000-0000-4000-8000-000000000002',
      '{"schema":"sdc-search-setup/1","summary":"forged"}'::jsonb);
    RAISE EXCEPTION 'a stranger must not store a proposal for a page they cannot edit';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  DELETE FROM public.page_search_setup_proposals WHERE page_id = '63000000-0000-4000-8000-000000000001';
  IF FOUND THEN RAISE EXCEPTION 'a stranger must not delete another page''s proposal'; END IF;
END $$;
RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.page_search_setup_proposals
                 WHERE page_id = '63000000-0000-4000-8000-000000000001' AND proposal->>'summary' = 'second') THEN
    RAISE EXCEPTION 'the owner''s proposal was changed by another user';
  END IF;
END $$;

-- (c) a co-editor reads it, cannot write in the owner's name, and replacing makes it theirs.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '53000000-0000-4000-8000-000000000003';
DO $$
BEGIN
  IF (SELECT proposal->>'summary' FROM public.page_search_setup_proposals
      WHERE page_id = '63000000-0000-4000-8000-000000000001') IS DISTINCT FROM 'second' THEN
    RAISE EXCEPTION 'a co-editor should read the page''s proposal';
  END IF;
  BEGIN
    UPDATE public.page_search_setup_proposals SET proposal = '{"summary":"forged"}'::jsonb
     WHERE page_id = '63000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'a co-editor must not rewrite a proposal in another person''s name';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM public.propose_page_search_setup('63000000-0000-4000-8000-000000000001',
    '{"schema":"sdc-search-setup/1","summary":"co-editor"}'::jsonb);
  IF (SELECT proposed_by FROM public.page_search_setup_proposals
      WHERE page_id = '63000000-0000-4000-8000-000000000001') IS DISTINCT FROM '53000000-0000-4000-8000-000000000003' THEN
    RAISE EXCEPTION 'replacing a proposal should make it the co-editor''s';
  END IF;
END $$;
RESET ROLE;

-- (d) anon.
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM public.page_search_setup_proposals;
    RAISE EXCEPTION 'anon must not read search setup proposals';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.propose_page_search_setup('63000000-0000-4000-8000-000000000001', '{}'::jsonb);
    RAISE EXCEPTION 'anon must not execute propose_page_search_setup';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

SELECT 'page_search_setup_proposals tests passed';
ROLLBACK;
