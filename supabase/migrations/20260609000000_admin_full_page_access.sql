-- Grant global admins full editor access (load + save) to ANY page.
--
-- Background: two SECURITY DEFINER functions gate editor access with their own
-- explicit checks that predate the admin role layer (20260602000000), so they
-- never honor is_admin():
--   * get_full_page()      -> owner OR accepted collaborator   (LOAD path)
--   * user_can_edit_page() -> owner OR owner/editor collaborator (SAVE path,
--                              used by save_full_page + RLS)
-- Result: an admin who is neither owner nor collaborator sees the page in their
-- list (admin RLS SELECT policy) but hits "Failed to load page data" on open and
-- "not authorized" on save. Fixed here by adding an admin check to both gates:
-- get_full_page uses is_admin() (it authorizes the session user), while
-- user_can_edit_page authorizes its p_user_id argument via
-- has_role(p_user_id, 'admin') to stay consistent with its other branches. Both
-- helpers (20260602000000) are SECURITY DEFINER, so they are safe to call from
-- inside these definer functions.
--
-- Idempotent (CREATE OR REPLACE). APPLY MANUALLY (supabase db push or the SQL
-- editor) — migrations do NOT auto-apply on deploy. This file MUST sort after
-- 20260602000000 so is_admin() already exists.

-- 1. LOAD path: get_full_page — copy of 20260601120000_full_page_service_rpc.sql,
--    with `OR public.is_admin()` added to the access gate.
CREATE OR REPLACE FUNCTION public.get_full_page(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pages_v2 p
    WHERE p.id = p_page_id
      AND (
        p.owner_id = auth.uid()
        OR public.is_admin()
        OR EXISTS (
          SELECT 1 FROM page_collaborators c
          WHERE c.page_id = p.id
            AND c.user_id = auth.uid()
            AND c.accepted_at IS NOT NULL
        )
      )
  ) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  RETURN public._build_full_page(p_page_id);
END;
$$;

-- 2. SAVE path: user_can_edit_page — copy of 20260530000000_collaborator_edit_and_invites.sql,
--    with `OR public.has_role(p_user_id, 'admin')` added (authorizes the helper's
--    p_user_id argument, not the session user). save_full_page (and any RLS using
--    this helper) delegates here, so admins gain save access without touching it.
CREATE OR REPLACE FUNCTION user_can_edit_page(p_page_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(p_user_id, 'admin')
  OR EXISTS (
    SELECT 1 FROM pages_v2
    WHERE id = p_page_id AND owner_id = p_user_id
  )
  OR EXISTS (
    SELECT 1 FROM page_collaborators
    WHERE page_id = p_page_id
      AND user_id = p_user_id
      AND accepted_at IS NOT NULL
      AND role IN ('owner', 'editor')
  );
$$;
