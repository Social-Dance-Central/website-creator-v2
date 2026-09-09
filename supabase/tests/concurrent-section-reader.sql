SET application_name = 'sdc-security-collision-reader';
SET statement_timeout = '15s';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
SELECT test_support.assert_denied($q$
  SELECT test_support.save('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', 'Concurrent attack')
$q$);
RESET ROLE;
