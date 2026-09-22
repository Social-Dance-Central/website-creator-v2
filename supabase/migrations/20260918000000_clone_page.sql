-- Admin page cloning ("Clone this page").
--
-- Admins can already load/edit any page, but there was no way to DUPLICATE a
-- whole pages_v2 document into a brand-new page. This is a SECURITY DEFINER RPC
-- (same pattern as transfer_page_ownership, 20260611000000): the browser uses
-- the anon key and cannot freely re-key another user's page, so the copy runs
-- with elevated privileges behind an is_admin() gate.
--
-- clone_page(source_page_id) copies pages_v2 + page_settings + sections +
-- section_translations + page_translations + blog_posts into a new page owned by
-- the CALLING admin, with a fresh unique slug and github_repo_name = NULL. The
-- original is left untouched. page_ydoc and page_collaborators are intentionally
-- NOT copied (the ydoc re-hydrates from the normalized tables on first open).
--
-- Every section-id reference lives inside jsonb (hero_content CTA targets,
-- sections.design parent/hidden/nav fields, a scroll button's content
-- buttonTarget, page_translations.hero_content). Section UUIDs are globally
-- unique, so references are remapped by a blind UUID text-replace over the jsonb
-- (clone_page_remap_ids). Media URLs embed the *page* id, not section ids, so
-- they are correctly left shared with the source.
--
-- Idempotent: safe to re-run. Migrations auto-apply on deploy via the Supabase GitHub
-- integration (watches supabase/migrations/); no manual apply step. See supabase/README.md.
BEGIN;

-- 1. Pure helper: fold a text-replace of every old->new id over a jsonb document.
--    IMMUTABLE + non-public (definer-adjacent hardening, see
--    20260915130000_authz_definer_execute_hardening.sql for the revoke idiom).
CREATE OR REPLACE FUNCTION public.clone_page_remap_ids(doc jsonb, id_map jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  txt text;
  pair record;
BEGIN
  IF doc IS NULL OR id_map IS NULL THEN
    RETURN doc;
  END IF;

  txt := doc::text;
  FOR pair IN SELECT key, value FROM jsonb_each_text(id_map) LOOP
    txt := replace(txt, pair.key, pair.value);
  END LOOP;

  RETURN txt::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.clone_page_remap_ids(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- 2. Clone a whole page into a new page owned by the calling admin. Returns the
--    new page id. Raises 42501 if the caller is not an admin, P0002 if the
--    source page is missing.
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

  -- page_settings.
  INSERT INTO page_settings (
    page_id, meta_title, meta_description, og_image_url, favicon_url,
    google_analytics_id, custom_domain, password_hash, settings
  )
  SELECT v_new_id, meta_title, meta_description, og_image_url, favicon_url,
         google_analytics_id, custom_domain, password_hash, settings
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

  -- section_translations (only for sections that exist in the map).
  INSERT INTO section_translations (section_id, locale, content)
  SELECT (v_map->>st.section_id::text)::uuid, st.locale,
         public.clone_page_remap_ids(st.content, v_map)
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
