-- Role-priority conflict resolution: owner(3) > editor(2) > admin(1).
-- A stale expected version is rejected (40001 / serialization_failure) ONLY when the
-- caller's priority is strictly lower than the last writer's. Equal/higher priority
-- wins (last-writer-wins among peers) — including the same owner's two tabs.
-- Runs after security.sql, so test_support.* and the global admin (…0003) exist.
INSERT INTO auth.users(id, email) VALUES
  ('a1000000-0000-4000-8000-000000000001', 'rp-owner@example.com'),
  ('a1000000-0000-4000-8000-000000000002', 'rp-editor@example.com');
INSERT INTO public.pages_v2(id, owner_id, slug) VALUES
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'rp-page');
INSERT INTO public.sections(id, page_id, type, label) VALUES
  ('a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'about', 'RP original');
INSERT INTO public.page_collaborators(page_id, user_id, role, accepted_at) VALUES
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'editor', now());

SET ROLE authenticated;
DO $$
DECLARE v bigint;
BEGIN
  -- Owner writes last → stamps priority 3.
  PERFORM set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', false);
  PERFORM public.save_full_page_v2('a2000000-0000-4000-8000-000000000001','{}','{}','[]','{}',
    (SELECT version FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001'), '{}');
  SELECT version INTO v FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001';
  PERFORM test_support.assert_true(
    (SELECT last_write_priority = 3 FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001'),
    'owner save stamps priority 3');

  -- Admin (1) with a stale version cannot overwrite the owner (3).
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', false);
  BEGIN
    PERFORM public.save_full_page_v2('a2000000-0000-4000-8000-000000000001','{}','{}','[]','{}', v - 1, '{}');
    RAISE EXCEPTION 'admin overwrote a higher-priority owner (expected 40001)';
  EXCEPTION WHEN serialization_failure THEN NULL; END;

  -- Admin CAN write with a matching version → becomes last writer (priority 1).
  PERFORM public.save_full_page_v2('a2000000-0000-4000-8000-000000000001','{}','{}','[]','{}',
    (SELECT version FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001'), '{}');
  SELECT version INTO v FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001';
  PERFORM test_support.assert_true(
    (SELECT last_write_priority = 1 FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001'),
    'admin save stamps priority 1');

  -- Owner (3) with a stale version WINS over the admin's last write.
  PERFORM set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', false);
  PERFORM public.save_full_page_v2('a2000000-0000-4000-8000-000000000001','{}','{}','[]','{}', v - 1, '{}');
  PERFORM test_support.assert_true(
    (SELECT last_write_priority = 3 FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001'),
    'owner (3) overwrites a stale admin (1) save');

  -- Equal priority (owner vs owner, i.e. two tabs) with a stale version wins.
  SELECT version INTO v FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001';
  PERFORM public.save_full_page_v2('a2000000-0000-4000-8000-000000000001','{}','{}','[]','{}', v - 1, '{}');
  PERFORM test_support.assert_true(
    (SELECT version > v FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001'),
    'equal-priority stale save still succeeds (last-writer-wins)');

  -- Editor (2) with a stale version defers to the owner (3).
  PERFORM set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000002', false);
  SELECT version INTO v FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001';
  BEGIN
    PERFORM public.save_full_page_v2('a2000000-0000-4000-8000-000000000001','{}','{}','[]','{}', v - 1, '{}');
    RAISE EXCEPTION 'editor overwrote a higher-priority owner (expected 40001)';
  EXCEPTION WHEN serialization_failure THEN NULL; END;

  -- Editor (2) beats admin (1): make admin the last writer, then editor overwrites stale.
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', false);
  PERFORM public.save_full_page_v2('a2000000-0000-4000-8000-000000000001','{}','{}','[]','{}',
    (SELECT version FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001'), '{}');
  SELECT version INTO v FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001';
  PERFORM set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000002', false);
  PERFORM public.save_full_page_v2('a2000000-0000-4000-8000-000000000001','{}','{}','[]','{}', v - 1, '{}');
  PERFORM test_support.assert_true(
    (SELECT last_write_priority = 2 FROM pages_v2 WHERE id='a2000000-0000-4000-8000-000000000001'),
    'editor (2) overwrites a stale admin (1) save');
END;
$$;
RESET ROLE;
