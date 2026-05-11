-- Add missing columns to sections
ALTER TABLE sections ADD COLUMN label text NOT NULL DEFAULT '';
ALTER TABLE sections ADD COLUMN description text;

-- Update import_full_page to include label and description in the sections INSERT
CREATE OR REPLACE FUNCTION import_full_page(p_data jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  new_page_id uuid;
  section_data jsonb;
  new_section_id uuid;
  translation_data jsonb;
  blog_post_data jsonb;
  settings_data jsonb;
BEGIN
  -- Validate theme access if theme_id is provided
  IF (p_data->'page'->>'theme_id') IS NOT NULL AND (p_data->'page'->>'theme_id') != '' THEN
    IF NOT EXISTS (
      SELECT 1 FROM themes
      WHERE id = (p_data->'page'->>'theme_id')::uuid
        AND (is_system = true OR owner_id = auth.uid())
    ) THEN
      RAISE EXCEPTION 'theme not accessible' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO pages_v2 (
    owner_id, theme_id, slug, status, default_locale,
    hero_layout, hero_content, nav_mode, nav_links, social_links,
    custom_css, custom_head_html, published_at
  )
  SELECT
    auth.uid(),
    NULLIF(p_data->'page'->>'theme_id', '')::uuid,
    p_data->'page'->>'slug',
    COALESCE(p_data->'page'->>'status', 'draft'),
    COALESCE(p_data->'page'->>'default_locale', 'en'),
    COALESCE((p_data->'page'->>'hero_layout')::hero_layout_type, 'centered'),
    COALESCE(p_data->'page'->'hero_content', '{}'::jsonb),
    COALESCE((p_data->'page'->>'nav_mode')::nav_mode, 'menu'),
    COALESCE(p_data->'page'->'nav_links', '[]'::jsonb),
    COALESCE(p_data->'page'->'social_links', '[]'::jsonb),
    p_data->'page'->>'custom_css',
    p_data->'page'->>'custom_head_html',
    NULLIF(p_data->'page'->>'published_at', '')::timestamptz
  RETURNING id INTO new_page_id;

  settings_data := COALESCE(p_data->'settings', '{}'::jsonb);
  INSERT INTO page_settings (
    page_id,
    meta_title, meta_description, og_image_url, favicon_url,
    google_analytics_id, custom_domain, settings
  )
  VALUES (
    new_page_id,
    settings_data->>'meta_title',
    settings_data->>'meta_description',
    settings_data->>'og_image_url',
    settings_data->>'favicon_url',
    settings_data->>'google_analytics_id',
    settings_data->>'custom_domain',
    COALESCE(settings_data->'settings', '{}'::jsonb)
  );

  FOR section_data IN SELECT jsonb_array_elements(COALESCE(p_data->'sections', '[]'::jsonb))
  LOOP
    INSERT INTO sections (
      page_id, type, layout, sort_order, visible,
      label, description,
      bg_type, bg_value, content, design
    )
    SELECT
      new_page_id,
      (section_data->'section'->>'type')::section_type_v2,
      COALESCE((section_data->'section'->>'layout')::section_layout_v2, 'card'),
      COALESCE((section_data->'section'->>'sort_order')::integer, 0),
      COALESCE((section_data->'section'->>'visible')::boolean, true),
      COALESCE(section_data->'section'->>'label', ''),
      section_data->'section'->>'description',
      COALESCE((section_data->'section'->>'bg_type')::section_bg_type_v2, 'default'),
      section_data->'section'->>'bg_value',
      COALESCE(section_data->'section'->'content', '{}'::jsonb),
      COALESCE(section_data->'section'->'design', '{}'::jsonb)
    RETURNING id INTO new_section_id;

    FOR translation_data IN SELECT jsonb_array_elements(COALESCE(section_data->'translations', '[]'::jsonb))
    LOOP
      INSERT INTO section_translations (section_id, locale, content)
      VALUES (
        new_section_id,
        translation_data->>'locale',
        COALESCE(translation_data->'content', '{}'::jsonb)
      );
    END LOOP;
  END LOOP;

  FOR translation_data IN SELECT jsonb_array_elements(COALESCE(p_data->'translations', '[]'::jsonb))
  LOOP
    INSERT INTO page_translations (page_id, locale, hero_content, meta_title, meta_description)
    VALUES (
      new_page_id,
      translation_data->>'locale',
      COALESCE(translation_data->'hero_content', '{}'::jsonb),
      translation_data->>'meta_title',
      translation_data->>'meta_description'
    );
  END LOOP;

  FOR blog_post_data IN SELECT jsonb_array_elements(COALESCE(p_data->'blog_posts', '[]'::jsonb))
  LOOP
    INSERT INTO blog_posts (
      page_id, slug, title, content, excerpt,
      featured_image, featured_image_alt, author,
      seo_title, seo_description, focus_keyword,
      published, published_at, tags
    )
    VALUES (
      new_page_id,
      blog_post_data->>'slug',
      blog_post_data->>'title',
      COALESCE(blog_post_data->>'content', ''),
      COALESCE(blog_post_data->>'excerpt', ''),
      blog_post_data->>'featured_image',
      blog_post_data->>'featured_image_alt',
      COALESCE(blog_post_data->>'author', ''),
      blog_post_data->>'seo_title',
      blog_post_data->>'seo_description',
      blog_post_data->>'focus_keyword',
      COALESCE((blog_post_data->>'published')::boolean, false),
      NULLIF(blog_post_data->>'published_at', '')::timestamptz,
      COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(blog_post_data->'tags')),
        '{}'::text[]
      )
    );
  END LOOP;

  RETURN new_page_id;
END;
$$;

-- Create save_full_page RPC for atomic multi-table writes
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
  -- Verify ownership
  IF NOT EXISTS (
    SELECT 1 FROM pages_v2
    WHERE id = p_page_id
      AND owner_id = auth.uid()
  ) THEN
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
