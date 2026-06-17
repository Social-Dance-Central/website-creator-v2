-- Fix: "New Page" silently failed for everyone (including admins).
--
-- The "Admins can insert pages" policy (20260610000000_admin_only_page_creation.sql)
-- read auth.users directly in its WITH CHECK expression:
--
--   ... OR (SELECT email FROM auth.users WHERE id = auth.uid()) IN ('rodrigo@…', …)
--
-- That subquery runs with the *calling* (authenticated) role's privileges, which
-- have no SELECT on auth.users. Postgres still evaluates the OR's right operand even
-- when is_admin() (left operand) is already true, so every pages_v2 INSERT raised
-- "permission denied for table users" and aborted — making the editor's New Page
-- button look dead.
--
-- Fix: move the bootstrap email lookup into a SECURITY DEFINER helper (mirrors the
-- existing public.is_admin() pattern) so the auth.users read runs with definer
-- rights, and recreate the policy. Behavior is otherwise unchanged: admins and the
-- bootstrap emails may insert; everyone else is denied.
--
-- APPLY MANUALLY (supabase db push or the SQL editor) — migrations do NOT auto-apply
-- on deploy. Depends on public.is_admin() (20260602000000_admin_role_layer.sql).

CREATE OR REPLACE FUNCTION public.is_bootstrap_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (SELECT email FROM auth.users WHERE id = auth.uid())
           IN ('rodrigo@rodrigomompo.com', 'rodrigo@cside.dev')
$$;

DROP POLICY IF EXISTS "Admins can insert pages" ON public.pages_v2;

CREATE POLICY "Admins can insert pages" ON public.pages_v2
  FOR INSERT WITH CHECK (
    auth.uid() = owner_id
    AND (public.is_admin() OR public.is_bootstrap_admin())
  );
