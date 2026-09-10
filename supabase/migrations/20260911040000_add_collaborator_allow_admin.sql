-- Allow app-admins (not just the page owner) to add collaborators.
--
-- Background: add_collaborator (20260530000000) gated the caller to the page
-- owner only, raising 42501 for anyone else. App-admins already manage
-- page_collaborators rows directly under the "Explicit admins manage" FOR ALL
-- policy (20260910000002), so listing / role-change / remove already work for
-- them — but the invite-by-email path goes through this SECURITY DEFINER RPC
-- (it must read auth.users), so the owner-only gate blocked admins from adding.
--
-- This CREATE OR REPLACE is byte-identical to 20260530000000's add_collaborator
-- except the authorization check now also accepts is_admin(). Everything else —
-- role validation, email resolution, is_owner short-circuit, idempotent upsert,
-- return shape — is unchanged.
--
-- Version note: first shipped as 20260911030000, which collided with
-- 20260911030000_navigation_trigger_perf (merged independently). The runner keys
-- on the numeric version, saw 20260911030000 already applied, and SKIPPED this
-- one — so admins kept getting 42501. Renumbered to 20260911040000 so it applies.
-- Idempotent (CREATE OR REPLACE): safe to re-run.

CREATE OR REPLACE FUNCTION add_collaborator(
  p_page_id uuid,
  p_email text,
  p_role text DEFAULT 'editor'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
