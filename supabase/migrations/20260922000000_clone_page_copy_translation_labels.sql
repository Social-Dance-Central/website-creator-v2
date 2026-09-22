-- Fix clone_page dropping translated section labels/descriptions.
--
-- clone_page (20260918000000_clone_page.sql, PR #494; re-declared by
-- 20260921020000_clone_page_drop_password_hash.sql) copies section_translations with an
-- INSERT..SELECT that lists only (section_id, locale, content) — it omits `label` and
-- `description`. Those columns exist since 20260731000000_translation_label_description.sql,
-- are written by save_full_page for every locale, and are read back by
-- server/shared/page-adapter.ts (rpcResponseToAppPage) to populate per-locale section headings
-- and subheadings. Cloning a multilingual page therefore silently lost every translated section
-- label/description on the copy, even though the default-locale label/description (stored on
-- `sections`, already copied in full) survived.
--
-- Re-create clone_page verbatim, adding label and description to the section_translations
-- INSERT..SELECT. CREATE OR REPLACE preserves the existing EXECUTE grants, SECURITY DEFINER, and
-- search_path; grants re-asserted at the tail to match the original migration.
--
-- Idempotent: safe to re-run. Migrations auto-apply on deploy via the Supabase GitHub integration
-- (watches supabase/migrations/); no manual apply step. See supabase/README.md.
BEGIN;

CREATE OR REPLACE FUNCTION public.clone_page(p_source_page_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin   uuid := auth.uid();
  v_src     pages_v2%ROWTYPE;
  v_map     jsonb;
  v_new_id  uuid := gen_random_uuid();
  v_slug    text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_src FROM pages_v2 WHERE id = p_source_page_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'page not found' USING ERRCODE = 'P0002';
  END IF;

  -- old-section-id -> new-section-id map (globally-unique UUIDs → safe blind
  -- text-replace over the jsonb columns).
  SELECT coalesce(jsonb_object_agg(id::text, gen_random_uuid()::text), '{}'::jsonb)
    INTO v_map
    FROM sections
   WHERE page_id = p_source_page_id;

  -- Fresh random slug (this becomes a new customer page, not a "-copy" of the
  -- source). Matches createPage's `page-<uuid8>` convention; loop guards the
  -- UNIQUE(owner_id, slug) constraint on the rare collision.
  LOOP
    v_slug := 'page-' || substr(gen_random_uuid()::text, 1, 8);
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM pages_v2 WHERE owner_id = v_admin AND slug = v_slug
    );
  END LOOP;

  -- pages_v2. protect_pages_advanced_fields is BEFORE UPDATE only, so inserting
  -- github_repo_name = NULL is fine; bump_page_version does not run on INSERT.
  INSERT INTO pages_v2 (
    id, owner_id, theme_id, slug, status, default_locale, hero_layout,
    hero_content, nav_mode, nav_links, social_links, custom_css, custom_head_html,
    published_at, created_at, updated_at, github_repo_name, version,
    last_save_digest, last_write_priority
  ) VALUES (
    v_new_id, v_admin, v_src.theme_id, v_slug, v_src.status, v_src.default_locale,
    v_src.hero_layout,
    -- Mark the copy: prefix the hero section title with 'CLONED-' (title lives in
    -- hero_content jsonb per HERO_CONTENT_FIELDS). Applied after the id remap.
    jsonb_set(
      public.clone_page_remap_ids(v_src.hero_content, v_map),
      '{title}',
      to_jsonb('CLONED-' || coalesce(v_src.hero_content->>'title', '')),
      true
    ),
    v_src.nav_mode, v_src.nav_links, v_src.social_links, v_src.custom_css,
    v_src.custom_head_html, NULL, now(), now(), NULL, 0, NULL, 0
  );

  -- page_settings. password_hash is intentionally omitted: it was dropped by
  -- 20260916000000_security_hardening_followup.sql (deprecated/unused) and referencing it here is
  -- what caused the 42703 fixed by 20260921020000_clone_page_drop_password_hash.sql.
  INSERT INTO page_settings (
    page_id, meta_title, meta_description, og_image_url, favicon_url,
    google_analytics_id, custom_domain, settings
  )
  SELECT v_new_id, meta_title, meta_description, og_image_url, favicon_url,
         google_analytics_id, custom_domain, settings
    FROM page_settings
   WHERE page_id = p_source_page_id;

  -- sections. validate_page_navigation is a DEFERRABLE INITIALLY DEFERRED
  -- constraint trigger (fires at COMMIT on final state), so bulk INSERT..SELECT
  -- of every section together is safe.
  INSERT INTO sections (
    id, page_id, type, layout, sort_order, visible, bg_type, bg_value,
    content, design, label, description, created_at, updated_at
  )
  SELECT (v_map->>s.id::text)::uuid, v_new_id, s.type, s.layout, s.sort_order,
         s.visible, s.bg_type, s.bg_value,
         public.clone_page_remap_ids(s.content, v_map),
         public.clone_page_remap_ids(s.design, v_map),
         s.label, s.description, now(), now()
    FROM sections s
   WHERE s.page_id = p_source_page_id;

  -- section_translations (only for sections that exist in the map). label/description added
  -- here — the prior definition omitted them, silently dropping every translated section
  -- heading/subheading on the clone (this migration's fix).
  INSERT INTO section_translations (section_id, locale, content, label, description)
  SELECT (v_map->>st.section_id::text)::uuid, st.locale,
         public.clone_page_remap_ids(st.content, v_map), st.label, st.description
    FROM section_translations st
    JOIN sections s ON s.id = st.section_id
   WHERE s.page_id = p_source_page_id;

  -- page_translations.
  INSERT INTO page_translations (page_id, locale, hero_content, meta_title, meta_description)
  SELECT v_new_id, locale, public.clone_page_remap_ids(hero_content, v_map),
         meta_title, meta_description
    FROM page_translations
   WHERE page_id = p_source_page_id;

  -- blog_posts (omit id/page_id so id defaults fresh and page_id = v_new_id).
  INSERT INTO blog_posts (
    page_id, slug, title, content, excerpt, featured_image, featured_image_alt,
    author, seo_title, seo_description, focus_keyword, published, published_at, tags
  )
  SELECT v_new_id, slug, title, content, excerpt, featured_image, featured_image_alt,
         author, seo_title, seo_description, focus_keyword, published, published_at, tags
    FROM blog_posts
   WHERE page_id = p_source_page_id;

  RETURN v_new_id;
END;
$$;

-- Editor-only RPC: admin gate is internal, so drop anon and keep authenticated
-- (mirrors transfer_page_ownership's grant in 20260915130000).
REVOKE ALL ON FUNCTION public.clone_page(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clone_page(uuid) TO authenticated;

COMMIT;
