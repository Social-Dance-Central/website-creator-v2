-- Greenfield schema for theneweditor
-- Phase 0: committed as code, NOT applied to production in this phase.

-- ============================================================
-- ENUMS
-- ============================================================

CREATE TYPE section_type_v2 AS ENUM (
  'about', 'highlights', 'info', 'attributes', 'testimonials',
  'blog', 'countdown', 'gallery', 'image', 'video',
  'downloads', 'links', 'button', 'enhanced_gallery', 'location',
  'details', 'pricing', 'form', 'ticket_tailor', 'html_block',
  'script', 'shortcode'
);

CREATE TYPE section_layout_v2 AS ENUM (
  'card', 'card-half', 'full-width'
);

CREATE TYPE section_bg_type_v2 AS ENUM (
  'default', 'solid', 'gradient', 'image', 'video'
);

CREATE TYPE nav_mode AS ENUM (
  'menu', 'submenu', 'page', 'hidden'
);

CREATE TYPE hero_layout_type AS ENUM (
  'centered', 'split', 'left', 'right', 'stacked', 'minimal'
);

CREATE TYPE export_status AS ENUM (
  'queued', 'generating', 'generated', 'pushing', 'done', 'failed'
);

-- ============================================================
-- TABLES
-- ============================================================

-- 1. Themes
CREATE TABLE themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  label text NOT NULL,
  category text,
  colors jsonb NOT NULL DEFAULT '{}',
  css_variables jsonb NOT NULL DEFAULT '{}',
  custom_css text,
  is_system boolean NOT NULL DEFAULT false,
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  source_theme_id uuid REFERENCES themes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Pages (new version — old table renamed to pages_legacy in a separate migration)
CREATE TABLE pages_v2 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  theme_id uuid REFERENCES themes(id) ON DELETE SET NULL,
  slug text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  default_locale text NOT NULL DEFAULT 'en',
  hero_layout hero_layout_type NOT NULL DEFAULT 'centered',
  hero_content jsonb NOT NULL DEFAULT '{}',
  nav_mode nav_mode NOT NULL DEFAULT 'menu',
  nav_links jsonb NOT NULL DEFAULT '[]',
  social_links jsonb NOT NULL DEFAULT '[]',
  custom_css text,
  custom_head_html text,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(owner_id, slug)
);

-- 3. Page settings (1:1 with pages_v2)
CREATE TABLE page_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL UNIQUE REFERENCES pages_v2(id) ON DELETE CASCADE,
  meta_title text,
  meta_description text,
  og_image_url text,
  favicon_url text,
  google_analytics_id text,
  custom_domain text,
  password_hash text,
  settings jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Sections (1:N with pages_v2)
CREATE TABLE sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES pages_v2(id) ON DELETE CASCADE,
  type section_type_v2 NOT NULL,
  layout section_layout_v2 NOT NULL DEFAULT 'card',
  sort_order integer NOT NULL DEFAULT 0,
  visible boolean NOT NULL DEFAULT true,
  bg_type section_bg_type_v2 NOT NULL DEFAULT 'default',
  bg_value text,
  content jsonb NOT NULL DEFAULT '{}',
  design jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Section translations
CREATE TABLE section_translations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id uuid NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  locale text NOT NULL,
  content jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(section_id, locale)
);

-- 6. Page translations
CREATE TABLE page_translations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES pages_v2(id) ON DELETE CASCADE,
  locale text NOT NULL,
  hero_content jsonb NOT NULL DEFAULT '{}',
  meta_title text,
  meta_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(page_id, locale)
);

-- 7. Blog posts
CREATE TABLE blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES pages_v2(id) ON DELETE CASCADE,
  slug text NOT NULL,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  excerpt text NOT NULL DEFAULT '',
  featured_image text,
  featured_image_alt text,
  author text NOT NULL DEFAULT '',
  seo_title text,
  seo_description text,
  focus_keyword text,
  published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  tags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(page_id, slug)
);

-- 8. Page collaborators (N:N)
CREATE TABLE page_collaborators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES pages_v2(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'editor',
  invited_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  UNIQUE(page_id, user_id)
);

-- 9. User roles (app-wide)
CREATE TABLE user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'user',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 10. Export jobs (async pipeline tracking)
CREATE TABLE export_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES pages_v2(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status export_status NOT NULL DEFAULT 'queued',
  target_repo text,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX idx_pages_v2_owner ON pages_v2(owner_id);
CREATE INDEX idx_pages_v2_slug ON pages_v2(slug);
CREATE INDEX idx_sections_page ON sections(page_id);
CREATE INDEX idx_sections_page_order ON sections(page_id, sort_order);
CREATE INDEX idx_section_translations_section ON section_translations(section_id);
CREATE INDEX idx_page_translations_page ON page_translations(page_id);
CREATE INDEX idx_blog_posts_page ON blog_posts(page_id);
CREATE INDEX idx_blog_posts_published ON blog_posts(page_id, published) WHERE published = true;
CREATE INDEX idx_page_collaborators_user ON page_collaborators(user_id);
CREATE INDEX idx_export_jobs_page ON export_jobs(page_id);
CREATE INDEX idx_export_jobs_status ON export_jobs(status) WHERE status IN ('queued', 'generating', 'pushing');

-- ============================================================
-- TRIGGERS: maintain updated_at on every UPDATE
-- ============================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_updated_at_themes
  BEFORE UPDATE ON themes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER set_updated_at_pages_v2
  BEFORE UPDATE ON pages_v2
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER set_updated_at_page_settings
  BEFORE UPDATE ON page_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER set_updated_at_sections
  BEFORE UPDATE ON sections
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER set_updated_at_section_translations
  BEFORE UPDATE ON section_translations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER set_updated_at_page_translations
  BEFORE UPDATE ON page_translations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER set_updated_at_blog_posts
  BEFORE UPDATE ON blog_posts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER set_updated_at_user_roles
  BEFORE UPDATE ON user_roles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER set_updated_at_export_jobs
  BEFORE UPDATE ON export_jobs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- RLS POLICIES
-- ============================================================

ALTER TABLE pages_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE page_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE section_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE page_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE page_collaborators ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE export_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE themes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own role" ON user_roles
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "Users can view own pages" ON pages_v2
  FOR SELECT USING (auth.uid() = owner_id);

CREATE POLICY "Users can insert own pages" ON pages_v2
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can update own pages" ON pages_v2
  FOR UPDATE USING (auth.uid() = owner_id);

CREATE POLICY "Users can delete own pages" ON pages_v2
  FOR DELETE USING (auth.uid() = owner_id);

CREATE POLICY "Collaborators can view pages" ON pages_v2
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM page_collaborators
      WHERE page_collaborators.page_id = pages_v2.id
        AND page_collaborators.user_id = auth.uid()
        AND page_collaborators.accepted_at IS NOT NULL
    )
  );

CREATE POLICY "Owners and collaborators can manage page settings" ON page_settings
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = page_settings.page_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM page_collaborators c
            WHERE c.page_id = p.id
              AND c.user_id = auth.uid()
              AND c.accepted_at IS NOT NULL
          )
        )
    )
  );

CREATE POLICY "Owners and collaborators can manage sections" ON sections
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = sections.page_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM page_collaborators c
            WHERE c.page_id = p.id
              AND c.user_id = auth.uid()
              AND c.accepted_at IS NOT NULL
          )
        )
    )
  );

CREATE POLICY "Owners and collaborators can manage section translations" ON section_translations
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM sections
      JOIN pages_v2 p ON p.id = sections.page_id
      WHERE sections.id = section_translations.section_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM page_collaborators c
            WHERE c.page_id = p.id
              AND c.user_id = auth.uid()
              AND c.accepted_at IS NOT NULL
          )
        )
    )
  );

CREATE POLICY "Owners and collaborators can manage page translations" ON page_translations
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = page_translations.page_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM page_collaborators c
            WHERE c.page_id = p.id
              AND c.user_id = auth.uid()
              AND c.accepted_at IS NOT NULL
          )
        )
    )
  );

CREATE POLICY "Owners and collaborators can manage blog posts" ON blog_posts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = blog_posts.page_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM page_collaborators c
            WHERE c.page_id = p.id
              AND c.user_id = auth.uid()
              AND c.accepted_at IS NOT NULL
          )
        )
    )
  );

CREATE POLICY "Users can view own collaborators" ON page_collaborators
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM pages_v2 WHERE pages_v2.id = page_collaborators.page_id AND pages_v2.owner_id = auth.uid())
    OR page_collaborators.user_id = auth.uid()
  );

CREATE POLICY "Only page owners can add collaborators" ON page_collaborators
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM pages_v2
      WHERE pages_v2.id = page_collaborators.page_id
        AND pages_v2.owner_id = auth.uid()
    )
  );

CREATE POLICY "Only page owners can update collaborators" ON page_collaborators
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM pages_v2
      WHERE pages_v2.id = page_collaborators.page_id
        AND pages_v2.owner_id = auth.uid()
    )
  );

CREATE POLICY "Page owners or self can remove collaborators" ON page_collaborators
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM pages_v2
      WHERE pages_v2.id = page_collaborators.page_id
        AND pages_v2.owner_id = auth.uid()
    )
    OR page_collaborators.user_id = auth.uid()
  );

CREATE POLICY "Users can manage own export jobs" ON export_jobs
  FOR ALL USING (user_id = auth.uid());

CREATE POLICY "System themes visible to all" ON themes
  FOR SELECT USING (is_system = true OR owner_id = auth.uid());

CREATE POLICY "Users can manage own themes" ON themes
  FOR ALL USING (owner_id = auth.uid());

-- ============================================================
-- RPC FUNCTIONS
-- ============================================================

CREATE OR REPLACE FUNCTION get_full_page(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pages_v2 p
    WHERE p.id = p_page_id
      AND (
        p.owner_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM page_collaborators c
          WHERE c.page_id = p.id
            AND c.user_id = auth.uid()
            AND c.accepted_at IS NOT NULL
        )
      )
  ) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'page', row_to_json(p.*),
    'settings', to_jsonb(ps.*) - 'password_hash',
    'sections', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'section', row_to_json(s.*),
          'translations', COALESCE((
            SELECT jsonb_agg(row_to_json(st.*))
            FROM section_translations st WHERE st.section_id = s.id
          ), '[]'::jsonb)
        ) ORDER BY s.sort_order
      )
      FROM sections s WHERE s.page_id = p.id
    ), '[]'::jsonb),
    'translations', COALESCE((
      SELECT jsonb_agg(row_to_json(pt.*))
      FROM page_translations pt WHERE pt.page_id = p.id
    ), '[]'::jsonb),
    'blog_posts', COALESCE((
      SELECT jsonb_agg(row_to_json(bp.*) ORDER BY bp.created_at DESC)
      FROM blog_posts bp WHERE bp.page_id = p.id
    ), '[]'::jsonb)
  ) INTO result
  FROM pages_v2 p
  LEFT JOIN page_settings ps ON ps.page_id = p.id
  WHERE p.id = p_page_id;

  RETURN result;
END;
$$;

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
      bg_type, bg_value, content, design
    )
    SELECT
      new_page_id,
      (section_data->'section'->>'type')::section_type_v2,
      COALESCE((section_data->'section'->>'layout')::section_layout_v2, 'card'),
      COALESCE((section_data->'section'->>'sort_order')::integer, 0),
      COALESCE((section_data->'section'->>'visible')::boolean, true),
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
