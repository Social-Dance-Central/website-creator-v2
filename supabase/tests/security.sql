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
-- Blog post on page-b so the service/editor blog_posts split is observable.
INSERT INTO public.blog_posts(page_id, slug, title, content, published) VALUES
  ('20000000-0000-4000-8000-000000000002', 'hello', 'Hello', 'body', true);

DO $$
DECLARE fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public._build_full_page(uuid)'::regprocedure,
    'public._build_full_page_no_blog(uuid)'::regprocedure,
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
-- The service wrapper omits blog_posts (all callers discard them); the editor
-- builder still assembles them. See 20260929000000_full_page_service_skip_blog.sql.
SELECT test_support.assert_true(
  public.get_full_page_service('20000000-0000-4000-8000-000000000002')->'blog_posts' = '[]'::jsonb,
  'service wrapper omits blog_posts');
SELECT test_support.assert_true(
  jsonb_array_length(public._build_full_page('20000000-0000-4000-8000-000000000002')->'blog_posts') = 1,
  'editor builder still includes blog_posts');
SELECT test_support.assert_true(
  (SELECT label = 'B original' FROM sections WHERE id = '30000000-0000-4000-8000-000000000002'),
  'foreign section survived every attack unchanged'
);
RESET ROLE;

-- M2: page_collaborators writes must stay owner/admin-gated even when
-- attempted directly (not only through add_collaborator's in-body 42501
-- check). Use a page-b collaborator distinct from the page-a fixture rows,
-- since collab-authority.sql later asserts page-a has exactly 2 accepted
-- collaborators.
INSERT INTO auth.users(id, email) VALUES
  ('10000000-0000-4000-8000-000000000006', 'collab-target@example.com');

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', false);
-- Positive: page-b's owner can add and update a collaborator, both via
-- add_collaborator and via a direct write under "Owners can manage
-- collaborators".
SELECT test_support.assert_true(
  (public.add_collaborator('20000000-0000-4000-8000-000000000002', 'collab-target@example.com', 'viewer')->>'status') = 'ok',
  'owner can add a collaborator via add_collaborator'
);
SELECT test_support.assert_true(
  (SELECT role FROM public.page_collaborators
     WHERE page_id = '20000000-0000-4000-8000-000000000002'
       AND user_id = '10000000-0000-4000-8000-000000000006') = 'viewer',
  'add_collaborator created the row with the requested role'
);
UPDATE public.page_collaborators SET role = 'editor'
  WHERE page_id = '20000000-0000-4000-8000-000000000002'
    AND user_id = '10000000-0000-4000-8000-000000000006';
SELECT test_support.assert_true(
  (SELECT role FROM public.page_collaborators
     WHERE page_id = '20000000-0000-4000-8000-000000000002'
       AND user_id = '10000000-0000-4000-8000-000000000006') = 'editor',
  'owner can directly update a collaborator role'
);
RESET ROLE;

-- Negative: a non-owner, non-admin user (here, a collaborator on the
-- *other* fixture page, unrelated to page-b) must not be able to write
-- page_collaborators rows for a page they don't own: neither by inserting
-- themselves, nor by escalating an existing row, nor by deleting someone
-- else's membership.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_denied($q$
  INSERT INTO public.page_collaborators (page_id, user_id, role, accepted_at)
  VALUES ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'owner', now())
$q$);
-- Unlike INSERT's WITH CHECK, a denied UPDATE/DELETE under a USING-only FOR
-- ALL policy raises no error: RLS simply hides the foreign row from the
-- command, so the assertion is on ROW_COUNT, matching remediation.sql's
-- convention for this shape of check.
DO $$ DECLARE n integer; BEGIN
  UPDATE public.page_collaborators SET role = 'owner'
    WHERE page_id = '20000000-0000-4000-8000-000000000002'
      AND user_id = '10000000-0000-4000-8000-000000000006';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'Non-owner escalated a foreign collaborator row'; END IF;
  DELETE FROM public.page_collaborators
    WHERE page_id = '20000000-0000-4000-8000-000000000002'
      AND user_id = '10000000-0000-4000-8000-000000000006';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'Non-owner deleted a foreign collaborator row'; END IF;
END $$;
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT role FROM public.page_collaborators
     WHERE page_id = '20000000-0000-4000-8000-000000000002'
       AND user_id = '10000000-0000-4000-8000-000000000006') = 'editor',
  'denied writes left the foreign collaborator row unchanged'
);

-- Close the lifecycle: the owner can still remove the collaborator directly.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', false);
DELETE FROM public.page_collaborators
  WHERE page_id = '20000000-0000-4000-8000-000000000002'
    AND user_id = '10000000-0000-4000-8000-000000000006';
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.page_collaborators
     WHERE page_id = '20000000-0000-4000-8000-000000000002'
       AND user_id = '10000000-0000-4000-8000-000000000006'),
  'owner can directly delete a collaborator row'
);
RESET ROLE;
