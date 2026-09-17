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
    '20000000-0000-4000-8000-000000000001', 'owner-must-not-change-this', NULL
  )
$q$);
RESET ROLE;

-- If a legacy save commits after hydration read but before activation, the
-- stale snapshot must be rejected. A fresh activation using the new revision
-- can then establish authority without overwriting that normalized save.
CREATE TEMP TABLE stale_activation_version AS
SELECT version FROM public.pages_v2
WHERE id = '20000000-0000-4000-8000-000000000002';
GRANT SELECT ON stale_activation_version TO service_role;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', false);
SELECT test_support.save(
  '20000000-0000-4000-8000-000000000002',
  '30000000-0000-4000-8000-000000000002',
  'Legacy save won before activation'
);
RESET ROLE;
SET ROLE service_role;
DO $$
BEGIN
  BEGIN
    PERFORM public.activate_page_collaboration(
      '20000000-0000-4000-8000-000000000002',
      decode('00', 'hex'),
      (SELECT version FROM stale_activation_version),
      NULL,
      6
    );
    RAISE EXCEPTION 'Stale collaboration hydration was accepted';
  EXCEPTION WHEN SQLSTATE '40001' THEN NULL;
  END;
END;
$$;
SELECT test_support.assert_true(
  NOT EXISTS (
    SELECT 1 FROM public.page_ydoc
    WHERE page_id = '20000000-0000-4000-8000-000000000002'
  ),
  'failed stale activation must not create an authoritative Y.Doc'
);
SELECT test_support.assert_true(
  public.activate_page_collaboration(
    '20000000-0000-4000-8000-000000000002',
    decode('01', 'hex'),
    (SELECT version FROM public.pages_v2
     WHERE id = '20000000-0000-4000-8000-000000000002'),
    NULL,
    6
  ) = 1,
  'fresh activation succeeds after the winning legacy save'
);
SELECT test_support.assert_true(
  public.persist_page_ydoc(
    '20000000-0000-4000-8000-000000000002', decode('02', 'hex'), 1, 6
  ),
  'current-schema persistence succeeds through the fenced RPC'
);
SELECT test_support.assert_true(
  NOT public.migrate_page_ydoc_schema(
    '20000000-0000-4000-8000-000000000002',
    decode('01', 'hex'),
    1,
    6,
    decode('03', 'hex'),
    2,
    7
  ),
  'schema migration CAS compares the complete source bytes'
);
SELECT test_support.assert_denied($q$
  UPDATE public.page_ydoc
  SET ydoc = decode('04', 'hex')
  WHERE page_id = '20000000-0000-4000-8000-000000000002'
$q$);
RESET ROLE;

SET ROLE service_role;
SELECT test_support.assert_true(
  public.deactivate_page_collaboration('20000000-0000-4000-8000-000000000001') = 2,
  'deactivation increments the authority epoch'
);
DO $$
BEGIN
  BEGIN
    PERFORM public.deactivate_page_collaboration('20000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Inactive collaboration authority was reported as deactivated';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL;
  END;
END;
$$;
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
  '20000000-0000-4000-8000-000000000001', 'admin-repository', NULL
);
SELECT test_support.assert_true(
  (SELECT github_repo_name = 'admin-repository' FROM public.pages_v2
   WHERE id = '20000000-0000-4000-8000-000000000001'),
  'admin repository RPC persists the protected field'
);
DO $$
BEGIN
  BEGIN
    PERFORM public.set_page_github_repo_name(
      '20000000-0000-4000-8000-000000000001',
      'stale-draft-must-not-win',
      NULL
    );
    RAISE EXCEPTION 'Stale repository draft overwrote a newer admin value';
  EXCEPTION WHEN SQLSTATE '40001' THEN NULL;
  END;
END;
$$;
SELECT test_support.assert_true(
  (SELECT github_repo_name = 'admin-repository' FROM public.pages_v2
   WHERE id = '20000000-0000-4000-8000-000000000001'),
  'repository compare-and-swap preserves the newer admin value'
);
RESET ROLE;
