-- Role-priority conflict resolution: owner(3) > editor(2) > admin(1).
-- A stale expected version is rejected (40001 / serialization_failure) ONLY when the
-- caller's priority is strictly lower than the last writer's. Equal/higher priority
-- wins (last-writer-wins among peers) — including the same owner's two tabs.
-- Runs after security.sql, so test_support.* and the global admin (…0003) exist.
-- Every writing save uses a DISTINCT payload (unique meta_title) so it is a real
-- write, not a no-op (see 20260911070000 — an identical re-save short-circuits).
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
DECLARE v bigint; n int := 0;
  pid uuid := 'a2000000-0000-4000-8000-000000000001';
  o uuid := 'a1000000-0000-4000-8000-000000000001';   -- owner
  ed uuid := 'a1000000-0000-4000-8000-000000000002';  -- editor
  ad uuid := '10000000-0000-4000-8000-000000000003';  -- global admin
BEGIN
  -- Distinct settings per write so nothing is a no-op.
  -- Owner writes last → stamps priority 3.
  PERFORM set_config('request.jwt.claim.sub', o::text, false);
  n := n + 1;
  PERFORM public.save_full_page_v2(pid,'{}', jsonb_build_object('meta_title','rp-'||n), '[]','{}',
    (SELECT version FROM pages_v2 WHERE id=pid), '{}');
  SELECT version INTO v FROM pages_v2 WHERE id=pid;
  PERFORM test_support.assert_true(
    (SELECT last_write_priority = 3 FROM pages_v2 WHERE id=pid), 'owner save stamps priority 3');

  -- Admin (1) with a stale version cannot overwrite the owner (3).
  PERFORM set_config('request.jwt.claim.sub', ad::text, false);
  n := n + 1;
  BEGIN
    PERFORM public.save_full_page_v2(pid,'{}', jsonb_build_object('meta_title','rp-'||n), '[]','{}', v - 1, '{}');
    RAISE EXCEPTION 'admin overwrote a higher-priority owner (expected 40001)';
  EXCEPTION WHEN serialization_failure THEN NULL; END;

  -- Admin CAN write with a matching version → becomes last writer (priority 1).
  n := n + 1;
  PERFORM public.save_full_page_v2(pid,'{}', jsonb_build_object('meta_title','rp-'||n), '[]','{}',
    (SELECT version FROM pages_v2 WHERE id=pid), '{}');
  SELECT version INTO v FROM pages_v2 WHERE id=pid;
  PERFORM test_support.assert_true(
    (SELECT last_write_priority = 1 FROM pages_v2 WHERE id=pid), 'admin save stamps priority 1');

  -- Owner (3) with a stale version WINS over the admin's last write.
  PERFORM set_config('request.jwt.claim.sub', o::text, false);
  n := n + 1;
  PERFORM public.save_full_page_v2(pid,'{}', jsonb_build_object('meta_title','rp-'||n), '[]','{}', v - 1, '{}');
  PERFORM test_support.assert_true(
    (SELECT last_write_priority = 3 FROM pages_v2 WHERE id=pid), 'owner (3) overwrites a stale admin (1) save');

  -- Equal priority (owner vs owner, i.e. two tabs) with a stale version wins.
  SELECT version INTO v FROM pages_v2 WHERE id=pid;
  n := n + 1;
  PERFORM public.save_full_page_v2(pid,'{}', jsonb_build_object('meta_title','rp-'||n), '[]','{}', v - 1, '{}');
  PERFORM test_support.assert_true(
    (SELECT version > v FROM pages_v2 WHERE id=pid), 'equal-priority stale save still succeeds (last-writer-wins)');

  -- Editor (2) with a stale version defers to the owner (3).
  PERFORM set_config('request.jwt.claim.sub', ed::text, false);
  SELECT version INTO v FROM pages_v2 WHERE id=pid;
  n := n + 1;
  BEGIN
    PERFORM public.save_full_page_v2(pid,'{}', jsonb_build_object('meta_title','rp-'||n), '[]','{}', v - 1, '{}');
    RAISE EXCEPTION 'editor overwrote a higher-priority owner (expected 40001)';
  EXCEPTION WHEN serialization_failure THEN NULL; END;

  -- Editor (2) beats admin (1): make admin the last writer, then editor overwrites stale.
  PERFORM set_config('request.jwt.claim.sub', ad::text, false);
  n := n + 1;
  PERFORM public.save_full_page_v2(pid,'{}', jsonb_build_object('meta_title','rp-'||n), '[]','{}',
    (SELECT version FROM pages_v2 WHERE id=pid), '{}');
  SELECT version INTO v FROM pages_v2 WHERE id=pid;
  PERFORM set_config('request.jwt.claim.sub', ed::text, false);
  n := n + 1;
  PERFORM public.save_full_page_v2(pid,'{}', jsonb_build_object('meta_title','rp-'||n), '[]','{}', v - 1, '{}');
  PERFORM test_support.assert_true(
    (SELECT last_write_priority = 2 FROM pages_v2 WHERE id=pid), 'editor (2) overwrites a stale admin (1) save');
END;
$$;
RESET ROLE;

-- No-op guard: an identical re-save returns the current version WITHOUT bumping it
-- (a runaway/looping client re-sending the same payload can't churn writes/version),
-- while a genuinely changed payload still advances the version.
SET ROLE authenticated;
DO $$
DECLARE v1 bigint; v2 bigint; v3 bigint;
  pid uuid := 'a2000000-0000-4000-8000-000000000001';
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', false); -- owner
  -- A distinct payload writes and advances the version, stamping a fresh digest.
  PERFORM public.save_full_page_v2(pid,'{}','{"meta_title":"noop-probe"}','[]','{}',
    (SELECT version FROM pages_v2 WHERE id=pid), '{}');
  SELECT version INTO v1 FROM pages_v2 WHERE id=pid;
  -- Re-sending the IDENTICAL payload is a no-op: same version, no bump.
  PERFORM public.save_full_page_v2(pid,'{}','{"meta_title":"noop-probe"}','[]','{}', v1, '{}');
  SELECT version INTO v2 FROM pages_v2 WHERE id=pid;
  PERFORM test_support.assert_true(v2 = v1, 'identical re-save must not bump version (no-op guard)');
  -- A changed payload still advances the version (guard never blocks a real edit).
  PERFORM public.save_full_page_v2(pid,'{}','{"meta_title":"noop-probe-2"}','[]','{}', v2, '{}');
  SELECT version INTO v3 FROM pages_v2 WHERE id=pid;
  PERFORM test_support.assert_true(v3 > v2, 'a changed re-save still advances the version');
END;
$$;
RESET ROLE;
