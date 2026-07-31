-- ============================================================
-- Persist per-language content through save_full_page.
--
-- BUG: the editor stores per-language content in memory (page.translations →
-- page-level fields + section content overrides) and renders it in the preview,
-- but save_full_page never wrote the page_translations / section_translations
-- tables. Every save silently dropped all non-default-language content, so a page
-- could never actually hold three languages — it collapsed to one on reload.
--
-- FIX: add a `p_translations` argument and full-replace both translation tables
-- from it (mirroring how the RPC already full-replaces sections). The read side
-- (_build_full_page via row_to_json) already returns these rows, so no read RPC
-- change is needed.
--
-- p_translations shape (produced by appPageToDbWrites):
--   { "page":     [ { locale, hero_content, meta_title, meta_description } ],
--     "sections": [ { section_id, locale, content, label, description } ] }
--
-- Body is copied VERBATIM from 20260612000001_save_full_page_preserve_custom_css.sql;
-- the only additions are the new parameter and step 6 (translations).
-- ============================================================

-- Translated section headings/descriptions need somewhere to live. section_translations
-- previously held only `content`; add label/description so they round-trip. Because
-- _build_full_page reads section_translations via row_to_json(st.*), the new columns
-- flow through the read path automatically.
ALTER TABLE section_translations
  ADD COLUMN IF NOT EXISTS label text,
  ADD COLUMN IF NOT EXISTS description text;

-- Drop the previous 4-arg overload so the new signature is unambiguous (the sole
-- caller — queries.ts savePage — now always passes p_translations).
DROP FUNCTION IF EXISTS save_full_page(uuid, jsonb, jsonb, jsonb);

CREATE OR REPLACE FUNCTION save_full_page(
  p_page_id uuid,
  p_page jsonb,
  p_settings jsonb,
  p_sections jsonb,
  p_translations jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  section_data jsonb;
  incoming_ids uuid[];
  translation_data jsonb;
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

  -- 6. Full-replace translations. Runs AFTER the section upsert/delete so
  --    section_translations FK targets exist and rows for removed sections are
  --    already gone (the sections delete cascades, but we re-derive from the live
  --    section set anyway).

  -- 6a. Page-level translations
  DELETE FROM page_translations WHERE page_id = p_page_id;
  FOR translation_data IN
    SELECT jsonb_array_elements(COALESCE(p_translations->'page', '[]'::jsonb))
  LOOP
    INSERT INTO page_translations (page_id, locale, hero_content, meta_title, meta_description)
    VALUES (
      p_page_id,
      translation_data->>'locale',
      COALESCE(translation_data->'hero_content', '{}'::jsonb),
      translation_data->>'meta_title',
      translation_data->>'meta_description'
    );
  END LOOP;

  -- 6b. Section-level translations (only for sections that belong to this page)
  DELETE FROM section_translations
  WHERE section_id IN (SELECT id FROM sections WHERE page_id = p_page_id);
  FOR translation_data IN
    SELECT jsonb_array_elements(COALESCE(p_translations->'sections', '[]'::jsonb))
  LOOP
    IF EXISTS (
      SELECT 1 FROM sections
      WHERE id = (translation_data->>'section_id')::uuid AND page_id = p_page_id
    ) THEN
      INSERT INTO section_translations (section_id, locale, content, label, description)
      VALUES (
        (translation_data->>'section_id')::uuid,
        translation_data->>'locale',
        COALESCE(translation_data->'content', '{}'::jsonb),
        translation_data->>'label',
        translation_data->>'description'
      );
    END IF;
  END LOOP;
END;
$$;
