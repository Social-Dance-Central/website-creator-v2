-- ─────────────────────────────────────────────────────────────────────────────
-- Preserve custom_css / custom_head_html when omitted from a save_full_page call
--
-- Every other column in save_full_page's UPDATE uses
--   COALESCE(p_page->>'field', field)
-- so that a field absent from the incoming p_page JSON keeps its existing value.
-- custom_css and custom_head_html were the two exceptions: they were assigned
-- the raw `p_page->>'...'`, which is NULL whenever the adapter omits the key
-- (it sends `undefined`). The result: every save that didn't explicitly include
-- these fields silently NULLed them — data loss for any page with custom CSS or
-- custom <head> HTML.
--
-- Bring them in line with their neighbors. Omission now preserves the stored
-- value; an explicit empty string ("") still clears it (jsonb ->> returns "",
-- not NULL, so COALESCE keeps the empty string).
--
-- This is a CREATE OR REPLACE of the function as defined in
-- 20260602000000_admin_role_layer.sql, changing only lines 177–178.
-- ─────────────────────────────────────────────────────────────────────────────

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
    custom_css       = COALESCE(p_page->>'custom_css', custom_css),
    custom_head_html = COALESCE(p_page->>'custom_head_html', custom_head_html),
    default_locale   = COALESCE(p_page->>'default_locale', default_locale),
    -- Only admins may change the GitHub repo (mirrors protect_advanced_fields).
    -- Gating here (rather than relying on the trigger) means a NON-admin's save
    -- leaves the column unchanged → the trigger sees NEW = OLD and passes,
    -- instead of aborting the ENTIRE save_full_page transaction.
    github_repo_name = CASE
                         WHEN public.is_admin()
                         THEN COALESCE(p_page->>'github_repo_name', github_repo_name)
                         ELSE github_repo_name
                       END,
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
