-- A-22 (audit tail): close the SECURITY DEFINER "boolean oracle" and audit every
-- definer function's EXECUTE grant so none silently relies on the default
-- `EXECUTE TO PUBLIC`.
--
-- The predicates has_role / user_can_access_page / user_can_edit_page are
-- SECURITY DEFINER and, by default, EXECUTE TO PUBLIC. Because they take an
-- ARBITRARY user id, any authenticated caller could invoke them directly over
-- PostgREST (supabase.rpc(...)) to enumerate admins or probe another user's page
-- access. Revoking them outright would break RLS, since the RLS policies name
-- these same predicates and RLS expressions run with the QUERYING role's
-- privileges (so authenticated/anon need EXECUTE).
--
-- Fix = an internal-vs-public split:
--   * keep the arbitrary-uid forms for internal SECURITY DEFINER callers (they
--     run as the owner) and the worker (service_role), but REVOKE them from
--     PUBLIC so a logged-in user can no longer probe an arbitrary uid;
--   * add self-scoped current_user_can_*_page(page_id) wrappers bound to
--     auth.uid() — safe to expose because they only ever reveal the CALLER'S OWN
--     access — and point every RLS policy (and the one app call site) at them.
--
-- Also audits the remaining definer functions: explicit REVOKE/GRANT so each is
-- reachable only by the role(s) that actually call it.
--
-- APPLY MANUALLY (supabase db push / SQL editor) — migrations do not auto-apply.
BEGIN;

-- ============================================================
-- 1. Self-scoped predicate wrappers (auth.uid()-bound). Distinct names (NOT
--    overloads) to avoid PostgREST overload-resolution ambiguity.
-- ============================================================
CREATE OR REPLACE FUNCTION public.current_user_can_access_page(p_page_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.user_can_access_page(p_page_id, auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.current_user_can_edit_page(p_page_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.user_can_edit_page(p_page_id, auth.uid());
$$;

-- Only ever reveal the caller's own access. Granted to anon too because the
-- read-gate policies (20260524000000) have no TO clause and are therefore
-- evaluated for anon (whose auth.uid() is NULL -> returns false, harmless).
REVOKE ALL ON FUNCTION public.current_user_can_access_page(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_user_can_edit_page(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_can_access_page(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.current_user_can_edit_page(uuid) TO authenticated, anon;

-- ============================================================
-- 2. Point every RLS policy at the self-scoped wrappers. ALTER POLICY swaps only
--    the expression, preserving command/roles/PERMISSIVE-vs-RESTRICTIVE.
-- ============================================================

-- Read gate (20260524000000): 6 permissive policies -> current_user_can_access_page
ALTER POLICY "Collaborators can view pages" ON public.pages_v2
  USING (public.current_user_can_access_page(id));
ALTER POLICY "Users can manage page settings" ON public.page_settings
  USING (public.current_user_can_access_page(page_id));
ALTER POLICY "Users can manage sections" ON public.sections
  USING (public.current_user_can_access_page(page_id));
ALTER POLICY "Users can manage page translations" ON public.page_translations
  USING (public.current_user_can_access_page(page_id));
ALTER POLICY "Users can manage blog posts" ON public.blog_posts
  USING (public.current_user_can_access_page(page_id));
ALTER POLICY "Users can manage section translations" ON public.section_translations
  USING (
    EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = section_translations.section_id
        AND public.current_user_can_access_page(s.page_id)
    )
  );

-- Write gate (20260910000002): RESTRICTIVE "Editors insert/update/delete" on the
-- five child tables -> current_user_can_edit_page. Mirrors the original loop.
DO $$
DECLARE t text; permission text;
BEGIN
  FOREACH t IN ARRAY ARRAY['page_settings','sections','page_translations','section_translations','blog_posts'] LOOP
    permission := CASE WHEN t = 'section_translations'
      THEN 'EXISTS (SELECT 1 FROM public.sections s WHERE s.id = section_id AND public.current_user_can_edit_page(s.page_id))'
      ELSE 'public.current_user_can_edit_page(page_id)' END;
    EXECUTE format('ALTER POLICY "Editors insert" ON public.%I WITH CHECK (%s)', t, permission);
    EXECUTE format('ALTER POLICY "Editors update" ON public.%I USING (%s) WITH CHECK (%s)', t, permission, permission);
    EXECUTE format('ALTER POLICY "Editors delete" ON public.%I USING (%s)', t, permission);
  END LOOP;
END $$;

-- export_jobs (20260915000000): only the WITH CHECK references the predicate.
ALTER POLICY "Users can manage own export jobs" ON public.export_jobs
  WITH CHECK (user_id = auth.uid() AND public.current_user_can_edit_page(page_id));

-- ============================================================
-- 3. Lock down the arbitrary-uid / internal predicates (oracle closure).
--    NB: Supabase (and the test bootstrap) grant EXECUTE on public functions
--    DIRECTLY to anon/authenticated/service_role via ALTER DEFAULT PRIVILEGES,
--    so `REVOKE ... FROM PUBLIC` alone does NOT remove access — we must revoke
--    from anon/authenticated explicitly (mirrors 20260910000001).
-- ============================================================
-- Reached only via internal SECURITY DEFINER callers (run as owner) -> revoke
-- from every client role; service_role (trusted, bypasses RLS) may retain it.
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.user_can_access_page(uuid, uuid) FROM PUBLIC, anon, authenticated;
-- Write predicate: internal callers run as owner; the export worker calls it
-- directly with an arbitrary uid under service_role, so keep only that role.
REVOKE ALL ON FUNCTION public.user_can_edit_page(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_can_edit_page(uuid, uuid) TO service_role;
-- is_admin() takes no arg -> no oracle; anon AND authenticated must keep it
-- because the admin policies in 20260602000000 / 20260909000000 have no TO
-- clause, so anon SELECTs evaluate is_admin() (-> false for anon). Only strip
-- the (meaningless) PUBLIC default and re-assert the intended role grants.
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;

-- ============================================================
-- 4. Audit the remaining callable definer functions: explicit REVOKE + GRANT to
--    exactly the role(s) that reach them from app code. Each still enforces its
--    own owner/admin authorization internally; the grant only lets a logged-in
--    user reach that internal gate.
-- ============================================================
-- Editor-only RPCs: drop anon (never a legitimate caller), keep authenticated.
-- Each still enforces owner/admin authorization internally. service_role (trusted)
-- may retain its default grant.
REVOKE ALL ON FUNCTION public.get_full_page(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_full_page(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.add_collaborator(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_collaborator(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_page_owner_email(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_page_owner_email(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.transfer_page_ownership(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_page_ownership(uuid, text) TO authenticated;

-- Trigger functions are never callable directly (Postgres rejects direct calls
-- to trigger functions and trigger firing ignores EXECUTE grants). Revoke from
-- every client role for a clean "no definer function is client-callable" state;
-- triggers keep firing (they run as the function owner).
REVOKE ALL ON FUNCTION public.protect_advanced_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.touch_parent_page_revision() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_page_navigation() FROM PUBLIC, anon, authenticated;

-- Already split in earlier migrations; left unchanged here (asserted by review):
--   _build_full_page(uuid)        REVOKE PUBLIC/anon/authenticated + GRANT service_role (20260910000001)
--   get_full_page_service(uuid)   REVOKE PUBLIC/anon/authenticated + GRANT service_role (20260910000001)
--   save_full_page_v2(...)        REVOKE PUBLIC + GRANT authenticated (20260910010000)

COMMIT;
