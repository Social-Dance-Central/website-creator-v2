-- Collaboration authority transition and protected-setting checks.
INSERT INTO public.page_ydoc(page_id, ydoc)
VALUES ('20000000-0000-4000-8000-000000000001', decode('00', 'hex'));

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
DO $$
DECLARE revision bigint;
BEGIN
  SELECT version INTO revision FROM public.pages_v2
  WHERE id = '20000000-0000-4000-8000-000000000001';
  BEGIN
    PERFORM public.save_full_page_v2(
      '20000000-0000-4000-8000-000000000001', '{}', '{}', '[]', '{}', revision, '{}'
    );
    RAISE EXCEPTION 'Legacy writer was accepted while collaboration was active';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
  END;
END;
$$;
SELECT test_support.assert_denied($q$
  SELECT public.set_page_github_repo_name(
    '20000000-0000-4000-8000-000000000001', 'owner-must-not-change-this'
  )
$q$);
RESET ROLE;

SET ROLE service_role;
SELECT test_support.assert_true(
  public.deactivate_page_collaboration('20000000-0000-4000-8000-000000000001') = 2,
  'deactivation increments the authority epoch'
);
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
SELECT test_support.save(
  '20000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  'Legacy save after safe deactivation'
);

SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', false);
SELECT public.set_page_github_repo_name(
  '20000000-0000-4000-8000-000000000001', 'admin-repository'
);
SELECT test_support.assert_true(
  (SELECT github_repo_name = 'admin-repository' FROM public.pages_v2
   WHERE id = '20000000-0000-4000-8000-000000000001'),
  'admin repository RPC persists the protected field'
);
RESET ROLE;

