-- Admin page-ownership transfer.
--
-- Admins can already load/edit any page, but there was no way to (a) see who
-- OWNS a page or (b) hand a page over to a different user. The browser uses the
-- anon key and cannot read auth.users, so both operations go through SECURITY
-- DEFINER RPCs — the same pattern as add_collaborator
-- (20260530000000_collaborator_edit_and_invites.sql).
--
-- 1. get_page_owner_email(page_id) -> owner's email (admin-only).
-- 2. transfer_page_ownership(page_id, email) -> reassigns owner_id to the auth
--    user with that email (admin-only). Clean handover: the previous owner is
--    NOT kept as a collaborator. Unregistered email is rejected (no invite).
--
-- Idempotent: safe to re-run. APPLY MANUALLY (supabase db push or the SQL editor)
-- against the project — migrations do NOT auto-apply on deploy.

-- 1. Resolve a page's owner_id to an email. Admin-only: SECURITY DEFINER so it
--    can read auth.users (the browser cannot).
CREATE OR REPLACE FUNCTION public.get_page_owner_email(p_page_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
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

-- 2. Transfer page ownership to the user with the given email. Admin-only (this
--    is stricter than add_collaborator's owner-only check, by design).
--    Returns a jsonb status:
--      {status:'ok', user_id, email}
--      {status:'user_not_found'}   -- email is not a registered auth user
--      {status:'already_owner'}    -- target already owns this page
--      {status:'slug_conflict'}    -- target already owns a page with this slug
--    Raises 42501 if the caller is not an admin, P0002 if the page is missing,
--    22023 if the email is blank.
CREATE OR REPLACE FUNCTION public.transfer_page_ownership(
  p_page_id uuid,
  p_email text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
