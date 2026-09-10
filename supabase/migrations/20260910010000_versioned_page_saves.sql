-- A-20/A-21/A-26: versioned transactional saves and explicit deletions.
-- Apply before clients. Old clients receive reload-required instead of overwriting data.
BEGIN;
ALTER TABLE public.pages_v2 ADD COLUMN version bigint NOT NULL DEFAULT 0;
CREATE FUNCTION public.bump_page_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.version := OLD.version + 1; RETURN NEW; END $$;
CREATE TRIGGER bump_page_version BEFORE UPDATE ON public.pages_v2
FOR EACH ROW EXECUTE FUNCTION public.bump_page_version();

-- Direct editor/admin child-table writes must invalidate stale editor snapshots too.
CREATE FUNCTION public.touch_parent_page_revision() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old_page uuid; new_page uuid;
BEGIN
  IF TG_TABLE_NAME = 'section_translations' THEN
    IF TG_OP <> 'INSERT' THEN SELECT page_id INTO old_page FROM sections WHERE id = OLD.section_id; END IF;
    IF TG_OP <> 'DELETE' THEN SELECT page_id INTO new_page FROM sections WHERE id = NEW.section_id; END IF;
  ELSE
    IF TG_OP <> 'INSERT' THEN old_page := OLD.page_id; END IF;
    IF TG_OP <> 'DELETE' THEN new_page := NEW.page_id; END IF;
  END IF;
  UPDATE pages_v2 SET updated_at = now() WHERE id IN (old_page, new_page);
  RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sections','page_settings','page_translations','section_translations'] LOOP
    EXECUTE format('CREATE TRIGGER touch_parent_revision AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.touch_parent_page_revision()', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION save_full_page_v2(
  p_page_id uuid,
  p_page jsonb,
  p_settings jsonb,
  p_sections jsonb,
  p_translations jsonb,
  p_expected_version bigint,
  p_deletions jsonb DEFAULT '{}'::jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  section_data jsonb;
  current_version bigint;
  translation_data jsonb;
BEGIN
  -- Verify edit access (owner or accepted editor collaborator)
  IF NOT user_can_edit_page(p_page_id, auth.uid()) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT version INTO current_version FROM pages_v2 WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  IF p_expected_version IS NULL OR p_expected_version <> current_version THEN
    RAISE EXCEPTION 'This page changed in another session. Download your draft and reload.' USING ERRCODE = '40001';
  END IF;
  IF jsonb_typeof(p_sections) IS DISTINCT FROM 'array' OR jsonb_typeof(p_translations) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_page) IS DISTINCT FROM 'object' OR jsonb_typeof(p_settings) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_deletions) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Incomplete save payload' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM sections s WHERE s.page_id <> p_page_id AND s.id IN (
      SELECT (v->>'id')::uuid FROM jsonb_array_elements(p_sections) v
      UNION SELECT (v->>'section_id')::uuid FROM jsonb_array_elements(COALESCE(p_translations->'sections','[]')) v
      UNION SELECT v::uuid FROM jsonb_array_elements_text(COALESCE(p_deletions->'sections','[]')) v
      UNION SELECT (v->>'section_id')::uuid FROM jsonb_array_elements(COALESCE(p_deletions->'sectionTranslations','[]')) v
    )
  ) THEN RAISE EXCEPTION 'Section belongs to another page' USING ERRCODE = '42501'; END IF;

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
        updated_at = now()
      WHERE sections.page_id = p_page_id;
    -- A foreign insert may commit after the preflight check. A scoped no-op
    -- must abort the entire save, including settings and translations.
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Section belongs to another page' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  -- Absence is never deletion. Only explicit tombstones remove saved rows.
  DELETE FROM sections WHERE page_id = p_page_id
    AND id IN (SELECT v::uuid FROM jsonb_array_elements_text(COALESCE(p_deletions->'sections','[]')) v);

  -- 6a. Page-level translations
  DELETE FROM page_translations WHERE page_id = p_page_id
    AND locale IN (SELECT jsonb_array_elements_text(COALESCE(p_deletions->'pageTranslations','[]')));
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
    ) ON CONFLICT (page_id, locale) DO UPDATE SET hero_content = EXCLUDED.hero_content,
      meta_title = EXCLUDED.meta_title, meta_description = EXCLUDED.meta_description;
  END LOOP;

  -- 6b. Section-level translations (only for sections that belong to this page)
  DELETE FROM section_translations
  WHERE section_id IN (SELECT id FROM sections WHERE page_id = p_page_id)
    AND (section_id, locale) IN (
      SELECT (v->>'section_id')::uuid, v->>'locale'
      FROM jsonb_array_elements(COALESCE(p_deletions->'sectionTranslations','[]')) v
    );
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
      ) ON CONFLICT (section_id, locale) DO UPDATE SET content = EXCLUDED.content,
        label = EXCLUDED.label, description = EXCLUDED.description;
    ELSE
      RAISE EXCEPTION 'Translation targets a missing section' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  RETURN (SELECT version FROM pages_v2 WHERE id = p_page_id);
END;
$$;

REVOKE ALL ON FUNCTION public.save_full_page_v2(uuid,jsonb,jsonb,jsonb,jsonb,bigint,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_full_page_v2(uuid,jsonb,jsonb,jsonb,jsonb,bigint,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.save_full_page(p_page_id uuid,p_page jsonb,p_settings jsonb,p_sections jsonb,p_translations jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  RAISE EXCEPTION 'Reload required: download your local draft, then reload the editor before saving.' USING ERRCODE = '55000';
END $$;
COMMIT;
