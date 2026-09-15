-- Defensive hardening from the 2026-09-15 deep audit (round 3), addressing two
-- low-severity findings without touching any DEFINER boolean-oracle EXECUTE
-- grants (has_role / user_can_edit_page / user_can_access_page were already
-- REVOKEd from PUBLIC/anon/authenticated by
-- 20260915130000_authz_definer_execute_hardening.sql — they are now reachable
-- only via SECURITY DEFINER wrappers such as current_user_can_edit_page /
-- current_user_can_access_page, or by service_role; narrowing that oracle
-- further is left to a future design change, not this migration):
--
--   * L-5 / L-9 (persistence) — `page_settings.password_hash` is deprecated,
--     unused (both `get_full_page` and `get_full_page_service` already strip it
--     via `to_jsonb(ps.*) - 'password_hash'` before it reaches any client), and
--     readable by a viewer collaborator through a direct PostgREST SELECT
--     because the table-level RLS policy has no column-level restriction. The
--     RPC-side strip becomes a harmless no-op once the column itself is gone,
--     so drop it outright instead of adding a REVOKE SELECT (column).
--   * Round-1 finding — `has_role` and `is_admin` are SECURITY DEFINER
--     functions that set `search_path = public` but omit `pg_temp`, unlike the
--     repo convention (`SET search_path = public, pg_temp`, e.g.
--     save_full_page_v2). Re-declare both with the safer search_path. Logic is
--     copied verbatim from their current definitions in
--     20260602000000_admin_role_layer.sql — only the SET clause changes.
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Drop the deprecated, unused password_hash column. It was never written
--    or read by app code (only a doc comment referenced it, plus the harmless
--    to_jsonb(ps.*) - 'password_hash' strip in _build_full_page, which becomes
--    a no-op once the column is gone).
-- ---------------------------------------------------------------------------
ALTER TABLE public.page_settings DROP COLUMN IF EXISTS password_hash;

-- ---------------------------------------------------------------------------
-- 2. Pin search_path on has_role / is_admin (logic unchanged).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.has_role(auth.uid(), 'admin')
$$;

COMMIT;
