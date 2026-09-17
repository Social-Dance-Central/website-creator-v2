SET application_name = 'sdc-collab-activation-reader';
SET statement_timeout = '15s';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
DO $$
DECLARE revision bigint;
BEGIN
  SELECT page_version INTO revision
  FROM test_support.collab_activation_observed;
  BEGIN
    PERFORM public.save_full_page_v2(
      '20000000-0000-4000-8000-000000000001',
      jsonb_build_object('title', 'Must not win activation race'),
      '{}', '[]', '{}', revision, '{}'
    );
    RAISE EXCEPTION 'Legacy writer won the collaboration activation race';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
  END;
END;
$$;
RESET ROLE;
