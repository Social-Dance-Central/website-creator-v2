-- Collaborator EDIT support + owner-driven "add collaborator by email".
--
-- Background: get_full_page already honors accepted collaborators (load works),
-- and the page_settings/sections/blog RLS is FOR ALL via user_can_access_page.
-- The two missing pieces:
--   1. save_full_page gates on owner_id = auth.uid() ONLY -> collaborators can
--      open a shared page but cannot save it. Fixed here via user_can_edit_page.
--   2. There is no way to invite someone. page_collaborators.user_id is a hard
--      FK to auth.users and the browser (anon key) cannot read auth.users to
--      resolve an email, so we add a SECURITY DEFINER RPC that does it.
--
-- Idempotent: safe to re-run. APPLY MANUALLY (supabase db push or the SQL editor)
-- against the project — migrations do NOT auto-apply on deploy.

-- 1. Denormalize invite metadata onto page_collaborators so the browser can list
--    collaborators with their email (it cannot read auth.users itself).
ALTER TABLE page_collaborators ADD COLUMN IF NOT EXISTS invited_email text;
ALTER TABLE page_collaborators ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- 2. Helper: can this user EDIT the page? Owner OR an accepted collaborator whose
--    role is owner/editor. Viewers are accepted (can load via get_full_page) but
--    cannot edit. SECURITY DEFINER bypasses RLS to avoid the pages_v2 <->
--    page_collaborators policy recursion (same approach as user_can_access_page).
CREATE OR REPLACE FUNCTION user_can_edit_page(p_page_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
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

-- 3. Recreate save_full_page. ONLY the access gate changed (owner-only ->
--    user_can_edit_page). The rest is byte-identical to
--    20260509000000_add_section_columns_and_save_rpc.sql.
CREATE OR REPLACE FUNCTION save_full_page(
  p_page_id uuid,
  p_page jsonb,
  p_settings jsonb,
  p_sections jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  section_data jsonb;
  incoming_ids uuid[];
BEGIN
  -- Verify edit access (owner or accepted editor collaborator)
  IF NOT user_can_edit_page(p_page_id, auth.uid()) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  -- 1. UPDATE pages_v2 with p_page fields
  UPDATE pages_v2
  SET
    slug             = COALESCE(p_page->>'slug', slug),
    status           = COALESCE(p_page->>'status', status),
    hero_layout      = COALESCE((p_page->>'hero_layout')::hero_layout_type, hero_layout),
    hero_content     = COALESCE(p_page->'hero_content', hero_content),
    nav_mode         = COALESCE((p_page->>'nav_mode')::nav_mode, nav_mode),
    nav_links        = COALESCE(p_page->'nav_links', nav_links),
    social_links     = COALESCE(p_page->'social_links', social_links),
    custom_css       = p_page->>'custom_css',
    custom_head_html = p_page->>'custom_head_html',
    default_locale   = COALESCE(p_page->>'default_locale', default_locale),
    updated_at       = now()
  WHERE id = p_page_id;

  -- 2. UPSERT page_settings with p_settings fields
  INSERT INTO page_settings (page_id, meta_title, meta_description, og_image_url, favicon_url, settings)
  VALUES (
    p_page_id,
    p_settings->>'meta_title',
    p_settings->>'meta_description',
    p_settings->>'og_image_url',
    p_settings->>'favicon_url',
    COALESCE(p_settings->'settings', '{}'::jsonb)
  )
  ON CONFLICT (page_id) DO UPDATE
    SET
      meta_title       = EXCLUDED.meta_title,
      meta_description = EXCLUDED.meta_description,
      og_image_url     = EXCLUDED.og_image_url,
      favicon_url      = EXCLUDED.favicon_url,
      settings         = EXCLUDED.settings,
      updated_at       = now();

  -- 3. Collect incoming section IDs for delete step
  SELECT ARRAY(
    SELECT (s->>'id')::uuid
    FROM jsonb_array_elements(COALESCE(p_sections, '[]'::jsonb)) AS s
    WHERE (s->>'id') IS NOT NULL
  ) INTO incoming_ids;

  -- 4. For each section in p_sections: UPSERT sections
  FOR section_data IN SELECT jsonb_array_elements(COALESCE(p_sections, '[]'::jsonb))
  LOOP
    INSERT INTO sections (
      id, page_id, type, layout, sort_order, visible,
      label, description,
      bg_type, bg_value, content, design
    )
    VALUES (
      COALESCE((section_data->>'id')::uuid, gen_random_uuid()),
      p_page_id,
      (section_data->>'type')::section_type_v2,
      COALESCE((section_data->>'layout')::section_layout_v2, 'card'),
      COALESCE((section_data->>'sort_order')::integer, 0),
      COALESCE((section_data->>'visible')::boolean, true),
      COALESCE(section_data->>'label', ''),
      section_data->>'description',
      COALESCE((section_data->>'bg_type')::section_bg_type_v2, 'default'),
      section_data->>'bg_value',
      COALESCE(section_data->'content', '{}'::jsonb),
      COALESCE(section_data->'design', '{}'::jsonb)
    )
    ON CONFLICT (id) DO UPDATE
      SET
        type       = EXCLUDED.type,
        layout     = EXCLUDED.layout,
        sort_order = EXCLUDED.sort_order,
        visible    = EXCLUDED.visible,
        label      = EXCLUDED.label,
        description = EXCLUDED.description,
        bg_type    = EXCLUDED.bg_type,
        bg_value   = EXCLUDED.bg_value,
        content    = EXCLUDED.content,
        design     = EXCLUDED.design,
        updated_at = now();
  END LOOP;

  -- 5. DELETE sections not in p_sections array (removed by user)
  DELETE FROM sections
  WHERE page_id = p_page_id
    AND id <> ALL(COALESCE(incoming_ids, '{}'::uuid[]));
END;
$$;

-- 4. add_collaborator: owner-only invite-by-email. SECURITY DEFINER so it can
--    resolve the email against auth.users and insert despite RLS. Auto-accepts
--    (accepted_at = now()) — no separate accept step in this MVP.
--    Returns a jsonb status: {status:'ok',...} | {status:'user_not_found'} |
--    {status:'is_owner'}. Raises 42501 if the caller is not the page owner.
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
  -- Caller must be the page owner.
  SELECT owner_id INTO v_owner FROM pages_v2 WHERE id = p_page_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'page not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_owner IS DISTINCT FROM auth.uid() THEN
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
