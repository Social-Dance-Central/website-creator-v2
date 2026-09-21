-- Fails with a nonzero psql exit on any violated authorization invariant.
CREATE SCHEMA test_support;
CREATE FUNCTION test_support.assert_true(actual boolean, message text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM true THEN RAISE EXCEPTION '%', message; END IF;
END;
$$;
CREATE FUNCTION test_support.assert_denied(statement text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN;
  END;
  RAISE EXCEPTION 'Expected SQLSTATE 42501 from: %', statement;
END;
$$;
CREATE FUNCTION test_support.save(page_id uuid, section_id uuid, label text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  -- Mirror the collab onAuthenticate gate: the edit-permission check the removed
  -- save_full_page_v2 enforced inline now lives at the collab boundary
  -- (user_can_edit_page). Enforce it here under the caller's auth.uid(), then
  -- delegate the actual normalized write to the service-role projection writer.
  IF NOT public.user_can_edit_page(page_id, auth.uid()) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  PERFORM public.save_full_page_service(
    page_id,
    jsonb_build_object('slug', 'updated-page'),
    jsonb_build_object('meta_title', label, 'settings', jsonb_build_object('marker', label)),
    jsonb_build_array(jsonb_build_object('id', section_id, 'type', 'about', 'label', label)),
    jsonb_build_object(
      'page', jsonb_build_array(jsonb_build_object('locale', 'es', 'meta_title', label)),
      'sections', jsonb_build_array(jsonb_build_object('section_id', section_id, 'locale', 'es', 'label', label))
    ),
    '{}'::jsonb
  );
END;
$$;
GRANT USAGE ON SCHEMA test_support TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA test_support TO anon, authenticated, service_role;

INSERT INTO auth.users(id, email) VALUES
  ('10000000-0000-4000-8000-000000000001', 'owner-a@example.com'),
  ('10000000-0000-4000-8000-000000000002', 'owner-b@example.com'),
  ('10000000-0000-4000-8000-000000000003', 'admin@example.com'),
  ('10000000-0000-4000-8000-000000000004', 'editor@example.com'),
  ('10000000-0000-4000-8000-000000000005', 'viewer@example.com');
INSERT INTO public.user_roles(user_id, role)
VALUES ('10000000-0000-4000-8000-000000000003', 'admin');
INSERT INTO public.pages_v2(id, owner_id, slug) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'page-a'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'page-b');
INSERT INTO public.sections(id, page_id, type, label) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'about', 'A original'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'about', 'B original');
INSERT INTO public.page_collaborators(page_id, user_id, role, accepted_at) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 'editor', now()),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'viewer', now());

DO $$
DECLARE fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public._build_full_page(uuid)'::regprocedure,
    'public.get_full_page_service(uuid)'::regprocedure
  ] LOOP
    PERFORM test_support.assert_true(NOT has_function_privilege('anon', fn, 'EXECUTE'), 'anon RPC ACL');
    PERFORM test_support.assert_true(NOT has_function_privilege('authenticated', fn, 'EXECUTE'), 'authenticated RPC ACL');
    PERFORM test_support.assert_true(has_function_privilege('service_role', fn, 'EXECUTE'), 'service RPC ACL');
  END LOOP;
END;
$$;

-- Oracle closure (20260915130000): the arbitrary-uid SECURITY DEFINER predicates
-- must not be executable by anon/authenticated (no admin enumeration / no
-- cross-tenant page-access probing); only the self-scoped auth.uid()-bound
-- wrappers are, and the export worker keeps the arbitrary-uid write predicate.
DO $$
DECLARE fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.has_role(uuid, public.app_role)'::regprocedure,
    'public.user_can_access_page(uuid, uuid)'::regprocedure,
    'public.user_can_edit_page(uuid, uuid)'::regprocedure
  ] LOOP
    PERFORM test_support.assert_true(NOT has_function_privilege('anon', fn, 'EXECUTE'), 'anon oracle ACL');
    PERFORM test_support.assert_true(NOT has_function_privilege('authenticated', fn, 'EXECUTE'), 'authenticated oracle ACL');
  END LOOP;
  PERFORM test_support.assert_true(
    has_function_privilege('service_role', 'public.user_can_edit_page(uuid, uuid)'::regprocedure, 'EXECUTE'),
    'service keeps arbitrary-uid write predicate');
  FOREACH fn IN ARRAY ARRAY[
    'public.current_user_can_access_page(uuid)'::regprocedure,
    'public.current_user_can_edit_page(uuid)'::regprocedure,
    'public.is_admin()'::regprocedure
  ] LOOP
    PERFORM test_support.assert_true(has_function_privilege('anon', fn, 'EXECUTE'), 'anon self-scoped ACL');
    PERFORM test_support.assert_true(has_function_privilege('authenticated', fn, 'EXECUTE'), 'authenticated self-scoped ACL');
  END LOOP;
END;
$$;

SET ROLE anon;
SELECT test_support.assert_denied($q$SELECT public._build_full_page('20000000-0000-4000-8000-000000000001')$q$);
SELECT test_support.assert_denied($q$SELECT public.get_full_page_service('20000000-0000-4000-8000-000000000001')$q$);
SELECT test_support.assert_denied($q$SELECT public.get_full_page('20000000-0000-4000-8000-000000000001')$q$);
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
SELECT test_support.assert_true(public.get_full_page('20000000-0000-4000-8000-000000000001') IS NOT NULL, 'authorized wrapper still works');
-- Oracle closed at runtime: cannot probe an arbitrary user id, only self.
SELECT test_support.assert_denied($q$SELECT public.has_role('10000000-0000-4000-8000-000000000003', 'admin')$q$);
SELECT test_support.assert_denied($q$SELECT public.user_can_edit_page('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002')$q$);
SELECT test_support.assert_true(public.current_user_can_edit_page('20000000-0000-4000-8000-000000000001'), 'self edit wrapper works for owner');
SELECT test_support.assert_true(NOT public.current_user_can_edit_page('20000000-0000-4000-8000-000000000002'), 'self edit wrapper denies a foreign page');
SELECT test_support.assert_denied($q$SELECT public._build_full_page('20000000-0000-4000-8000-000000000002')$q$);
SELECT test_support.assert_denied($q$SELECT public.get_full_page_service('20000000-0000-4000-8000-000000000002')$q$);
SELECT test_support.assert_denied($q$SELECT public.get_full_page('20000000-0000-4000-8000-000000000002')$q$);
SELECT test_support.save('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Owner saved');
SELECT test_support.assert_true(
  (SELECT label = 'Owner saved' FROM sections WHERE id = '30000000-0000-4000-8000-000000000001'),
  'owner can save own section'
);

-- Verify rollback across the ENTIRE saved page, including settings/translations,
-- rather than checking only that the foreign section retained its old content.
DO $$
DECLARE before_page jsonb;
BEGIN
  before_page := public.get_full_page('20000000-0000-4000-8000-000000000001');
  PERFORM test_support.assert_denied($q$
    SELECT test_support.save('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'Attack')
  $q$);
  PERFORM test_support.assert_true(
    public.get_full_page('20000000-0000-4000-8000-000000000001') = before_page,
    'cross-page rejection must roll back all earlier writes'
  );
END;
$$;
SELECT test_support.assert_denied($q$
  SELECT test_support.save('20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 'Attack')
$q$);

SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', false);
SELECT test_support.save('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Editor saved');
SELECT test_support.assert_true(
  public.get_full_page('20000000-0000-4000-8000-000000000001')->'sections'->0->'section'->>'label' = 'Editor saved',
  'accepted editor can save'
);
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000005', false);
SELECT test_support.assert_denied($q$
  SELECT test_support.save('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Viewer attempt')
$q$);

-- Even an admin who can edit both pages cannot cross their section boundaries.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', false);
SELECT test_support.save('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Admin saved');
SELECT test_support.assert_denied($q$
  SELECT test_support.save('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'Admin cross-page attempt')
$q$);
RESET ROLE;

SET ROLE service_role;
SELECT test_support.assert_true(public.get_full_page_service('20000000-0000-4000-8000-000000000002') IS NOT NULL, 'service wrapper still works');
SELECT test_support.assert_true(public._build_full_page('20000000-0000-4000-8000-000000000002') IS NOT NULL, 'service builder still works');
SELECT test_support.assert_true(
  (SELECT label = 'B original' FROM sections WHERE id = '30000000-0000-4000-8000-000000000002'),
  'foreign section survived every attack unchanged'
);
RESET ROLE;
