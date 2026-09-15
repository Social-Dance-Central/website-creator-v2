-- Round-4 audit M-3 (defense-in-depth): complete the search_path/pg_temp sweep
-- that 20260916000000 started. That migration pinned `SET search_path =
-- public, pg_temp` on has_role/is_admin but left the write-authz predicate
-- user_can_edit_page and its siblings (add_collaborator,
-- transfer_page_ownership, get_page_owner_email) on the older
-- `SET search_path = public` (no pg_temp). All four are SECURITY DEFINER and
-- reference tables (pages_v2, page_collaborators) unqualified, so without
-- pg_temp pinned a caller could in theory shadow those unqualified names with
-- a temp-table search_path injection. This migration re-declares all four
-- with the safer search_path, mirroring the has_role/is_admin fix.
--
-- Logic is copied verbatim from each function's latest definition — only the
-- SET search_path clause changes:
--   * user_can_edit_page        <- 20260609000000_admin_full_page_access.sql
--   * add_collaborator          <- 20260911040000_add_collaborator_allow_admin.sql
--   * transfer_page_ownership   <- 20260611000000_transfer_page_ownership.sql
--   * get_page_owner_email      <- 20260611000000_transfer_page_ownership.sql
-- (20260915130000_authz_definer_execute_hardening.sql only REVOKEs/GRANTs on
-- these four — it does not redefine their bodies.) CREATE OR REPLACE
-- preserves the ACL set by 20260915130000, so no grants are touched here.
-- Migrations auto-apply on deploy (no manual db push step).
BEGIN;

-- 1. Write-authz predicate (SAVE path + RLS write gate via
--    current_user_can_edit_page). Copy of 20260609000000_admin_full_page_access.sql.
CREATE OR REPLACE FUNCTION user_can_edit_page(p_page_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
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

-- 2. Collaborator invite RPC. Copy of
--    20260911040000_add_collaborator_allow_admin.sql.
CREATE OR REPLACE FUNCTION add_collaborator(
  p_page_id uuid,
  p_email text,
  p_role text DEFAULT 'editor'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner  uuid;
  v_target uuid;
  v_role   text;
  v_email  text;
BEGIN
  -- Caller must be the page owner OR an app-admin.
  SELECT owner_id INTO v_owner FROM pages_v2 WHERE id = p_page_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'page not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_owner IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  v_role := lower(coalesce(p_role, 'editor'));
  IF v_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION 'invalid role' USING ERRCODE = '22023';
  END IF;

  v_email := lower(trim(coalesce(p_email, '')));
  IF v_email = '' THEN
    RAISE EXCEPTION 'email required' USING ERRCODE = '22023';
  END IF;

  -- Resolve the email to an existing auth user (case-insensitive).
  SELECT id INTO v_target FROM auth.users WHERE lower(email) = v_email LIMIT 1;
  IF v_target IS NULL THEN
    RETURN jsonb_build_object('status', 'user_not_found');
  END IF;

  IF v_target = v_owner THEN
    RETURN jsonb_build_object('status', 'is_owner');
  END IF;

  -- Idempotent: re-adding updates the role/email and (re)accepts.
  INSERT INTO page_collaborators (page_id, user_id, role, invited_email, invited_by, accepted_at)
  VALUES (p_page_id, v_target, v_role, v_email, auth.uid(), now())
  ON CONFLICT (page_id, user_id) DO UPDATE
    SET role          = EXCLUDED.role,
        invited_email = EXCLUDED.invited_email,
        invited_by    = EXCLUDED.invited_by,
        accepted_at   = COALESCE(page_collaborators.accepted_at, EXCLUDED.accepted_at);

  RETURN jsonb_build_object('status', 'ok', 'user_id', v_target, 'role', v_role);
END;
$$;

-- 3. Admin-only owner lookup. Copy of
--    20260611000000_transfer_page_ownership.sql.
CREATE OR REPLACE FUNCTION public.get_page_owner_email(p_page_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT u.email INTO v_email
  FROM pages_v2 p
  JOIN auth.users u ON u.id = p.owner_id
  WHERE p.id = p_page_id;

  RETURN v_email;
END;
$$;

-- 4. Admin-only ownership transfer. Copy of
--    20260611000000_transfer_page_ownership.sql.
CREATE OR REPLACE FUNCTION public.transfer_page_ownership(
  p_page_id uuid,
  p_email text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner  uuid;
  v_slug   text;
  v_target uuid;
  v_email  text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT owner_id, slug INTO v_owner, v_slug FROM pages_v2 WHERE id = p_page_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'page not found' USING ERRCODE = 'P0002';
  END IF;

  v_email := lower(trim(coalesce(p_email, '')));
  IF v_email = '' THEN
    RAISE EXCEPTION 'email required' USING ERRCODE = '22023';
  END IF;

  -- Resolve the email to an existing auth user (case-insensitive).
  SELECT id INTO v_target FROM auth.users WHERE lower(email) = v_email LIMIT 1;
  IF v_target IS NULL THEN
    RETURN jsonb_build_object('status', 'user_not_found');
  END IF;

  IF v_target = v_owner THEN
    RETURN jsonb_build_object('status', 'already_owner');
  END IF;

  -- Guard the UNIQUE(owner_id, slug) constraint on pages_v2: if the target user
  -- already owns a DIFFERENT page with this slug, the UPDATE would throw a raw
  -- unique-violation. Surface it as a friendly status instead.
  IF EXISTS (
    SELECT 1 FROM pages_v2
    WHERE owner_id = v_target AND slug = v_slug AND id <> p_page_id
  ) THEN
    RETURN jsonb_build_object('status', 'slug_conflict');
  END IF;

  -- protect_advanced_fields only guards github_repo_name, and auth.uid() inside
  -- this definer still resolves to the calling admin, so its is_admin() check
  -- passes and the trigger is a no-op here.
  UPDATE pages_v2 SET owner_id = v_target, updated_at = now() WHERE id = p_page_id;

  RETURN jsonb_build_object('status', 'ok', 'user_id', v_target, 'email', v_email);
END;
$$;

COMMIT;
