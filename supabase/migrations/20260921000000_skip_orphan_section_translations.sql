-- Skip orphan section translations instead of RAISE 22023.
--
-- A section-level translation is an OVERRIDE for a live section. When its section is
-- no longer on the page (deleted or re-UUID'd — e.g. after a section import that
-- appended fresh-UUID clones), the override becomes an ORPHAN. Both save_full_page_v2
-- and save_full_page_service looped over p_translations->'sections' and, for an
-- override whose section did not exist on the page, did
--   RAISE EXCEPTION 'Translation targets a missing section' USING ERRCODE = '22023'
-- which rolled back the ENTIRE save. On a page carrying such an orphan (observed on
-- the Terra Livre page 2dd49808), the continuous collab projection re-sent the same
-- orphan on every store, so every edit failed with 22023 and the editor stuck on
-- "Not saved — retrying" indefinitely.
--
-- Fix: SKIP the orphan (drop the ELSE branch) rather than raise. A translation that
-- targets a missing section simply has nowhere to land, so ignoring it is correct and
-- can never wedge a save. This is defence-in-depth alongside the shared payload builder
-- (server/shared/save-full-page-payload.ts) now dropping orphan overrides and the editor
-- pruning them on section delete.
--
-- Both function bodies are reproduced VERBATIM from their latest definitions —
-- save_full_page_v2 (20260911070000_noop_save_shortcircuit.sql) and
-- save_full_page_service (20260917020000_save_full_page_service.sql) — with the ONLY
-- change being the section-translation loop's ELSE/RAISE removed. KEEP THE TWO BODIES
-- IN SYNC (they differ only by the edit-authz check and the p_expected_version block).
-- CREATE OR REPLACE preserves existing privileges; the service grants are re-applied
-- to keep them explicit and idempotent.
BEGIN;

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
  translation_data jsonb;
  current_version bigint;
  current_priority smallint;
  caller_priority smallint;
  current_digest text;
  incoming_digest text;
BEGIN
  -- Verify edit access (owner, accepted editor collaborator, or global admin)
  IF NOT user_can_edit_page(p_page_id, auth.uid()) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  -- Caller's priority on this page: owner > editor collaborator > global admin.
  caller_priority := CASE
    WHEN EXISTS (SELECT 1 FROM pages_v2 WHERE id = p_page_id AND owner_id = auth.uid()) THEN 3
    WHEN EXISTS (SELECT 1 FROM page_collaborators
                 WHERE page_id = p_page_id AND user_id = auth.uid()
                   AND accepted_at IS NOT NULL AND role IN ('owner','editor')) THEN 2
    WHEN public.has_role(auth.uid(), 'admin') THEN 1
    ELSE 0
  END;

  -- Lock the page row and read the last writer's revision, priority, and digest.
  SELECT version, last_write_priority, last_save_digest
    INTO current_version, current_priority, current_digest
    FROM pages_v2 WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;

  -- No-op guard: identical payload to the last successful save ⇒ nothing to do.
  -- Return the current version without writing, bumping, or (deliberately) raising
  -- 40001 — an identical re-save is never a real conflict.
  incoming_digest := md5(
    coalesce(p_page::text, '') || '|' || coalesce(p_settings::text, '') || '|' ||
    coalesce(p_sections::text, '') || '|' || coalesce(p_translations::text, '') || '|' ||
    coalesce(p_deletions::text, ''));
  IF current_digest IS NOT NULL AND incoming_digest = current_digest THEN
    RETURN current_version;
  END IF;

  -- Reject only when a strictly lower-priority caller would overwrite a stale
  -- revision. Equal/higher priority wins (last-writer-wins among peers).
  IF p_expected_version IS NOT NULL AND p_expected_version <> current_version
     AND caller_priority < current_priority THEN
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

  -- 1. UPDATE pages_v2 with p_page fields (stamp the writer's priority + digest)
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
    github_repo_name = CASE
                         WHEN public.is_admin()
                         THEN COALESCE(p_page->>'github_repo_name', github_repo_name)
                         ELSE github_repo_name
                       END,
    last_write_priority = caller_priority,
    last_save_digest = incoming_digest,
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

  -- 6b. Section-level translations (only for sections that belong to this page).
  -- An override whose section is not live on this page is an ORPHAN — SKIP it
  -- (no ELSE/RAISE) rather than roll back the whole save with 22023.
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
    END IF;
  END LOOP;
  RETURN (SELECT version FROM pages_v2 WHERE id = p_page_id);
END;
$$;

CREATE OR REPLACE FUNCTION save_full_page_service(
  p_page_id uuid,
  p_page jsonb,
  p_settings jsonb,
  p_sections jsonb,
  p_translations jsonb,
  p_deletions jsonb DEFAULT '{}'::jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  section_data jsonb;
  translation_data jsonb;
  current_version bigint;
  current_priority smallint;
  caller_priority smallint;
  current_digest text;
  incoming_digest text;
BEGIN
  -- No per-call edit check: the collab service authorized the connection at
  -- onAuthenticate (see 20260917020000). auth.uid() is NULL under service_role.

  -- Caller's priority on this page: owner > editor collaborator > global admin.
  -- Under service_role auth.uid() is NULL, so this evaluates to 0 (kept identical
  -- to save_full_page_v2 so last_write_priority is stamped consistently).
  caller_priority := CASE
    WHEN EXISTS (SELECT 1 FROM pages_v2 WHERE id = p_page_id AND owner_id = auth.uid()) THEN 3
    WHEN EXISTS (SELECT 1 FROM page_collaborators
                 WHERE page_id = p_page_id AND user_id = auth.uid()
                   AND accepted_at IS NOT NULL AND role IN ('owner','editor')) THEN 2
    WHEN public.has_role(auth.uid(), 'admin') THEN 1
    ELSE 0
  END;

  -- Lock the page row and read the last writer's revision, priority, and digest.
  SELECT version, last_write_priority, last_save_digest
    INTO current_version, current_priority, current_digest
    FROM pages_v2 WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;

  -- No-op guard: identical payload to the last successful save ⇒ nothing to do.
  -- Return the current version without writing or bumping (the version bump is a
  -- trigger on UPDATE, so short-circuiting the UPDATE keeps the version stable).
  incoming_digest := md5(
    coalesce(p_page::text, '') || '|' || coalesce(p_settings::text, '') || '|' ||
    coalesce(p_sections::text, '') || '|' || coalesce(p_translations::text, '') || '|' ||
    coalesce(p_deletions::text, ''));
  IF current_digest IS NOT NULL AND incoming_digest = current_digest THEN
    RETURN current_version;
  END IF;

  -- No version-conflict (40001) check: the Y.Doc is authoritative (last-projection-wins).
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

  -- 1. UPDATE pages_v2 with p_page fields (stamp the writer's priority + digest)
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
    github_repo_name = CASE
                         WHEN public.is_admin()
                         THEN COALESCE(p_page->>'github_repo_name', github_repo_name)
                         ELSE github_repo_name
                       END,
    last_write_priority = caller_priority,
    last_save_digest = incoming_digest,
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

  -- 6b. Section-level translations (only for sections that belong to this page).
  -- An override whose section is not live on this page is an ORPHAN — SKIP it
  -- (no ELSE/RAISE) rather than roll back the whole save with 22023.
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
    END IF;
  END LOOP;
  RETURN (SELECT version FROM pages_v2 WHERE id = p_page_id);
END;
$$;

-- Service-role ONLY (re-applied idempotently; CREATE OR REPLACE preserves privileges).
REVOKE ALL ON FUNCTION save_full_page_service(uuid, jsonb, jsonb, jsonb, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION save_full_page_service(uuid, jsonb, jsonb, jsonb, jsonb, jsonb)
  TO service_role;

COMMIT;
