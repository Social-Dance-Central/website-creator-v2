-- Admin role layer for v2 (ported from v1 oldeditor/docs/001_initial_schema.sql,
-- adapted: pages -> pages_v2).
--
-- Adds the app_role enum + RBAC helper functions, an admin-guarded
-- github_repo_name column on pages_v2, the protect-advanced-fields and
-- initial-admin-bootstrap triggers, and admin RLS policies that coexist with
-- the existing owner/collaborator policies. Finally re-creates save_full_page
-- (verbatim from 20260530000000_collaborator_edit_and_invites.sql) with one
-- extra line so the new github_repo_name column round-trips.
--
-- APPLY MANUALLY (supabase db push or the SQL editor) — migrations do NOT
-- auto-apply on deploy. The enum CAST + functions are defined before any policy
-- references them.

-- ============================================================
-- 1. app_role enum
-- ============================================================
CREATE TYPE public.app_role AS ENUM ('admin', 'user');

-- ============================================================
-- 2. Convert user_roles.role TEXT -> app_role
--    (drop the text default first; the USING cast reads existing text values)
-- ============================================================
ALTER TABLE public.user_roles ALTER COLUMN role DROP DEFAULT;
ALTER TABLE public.user_roles
  ALTER COLUMN role TYPE public.app_role USING role::public.app_role;
ALTER TABLE public.user_roles ALTER COLUMN role SET DEFAULT 'user'::public.app_role;

-- ============================================================
-- 3. Admin-guarded GitHub field on pages_v2
-- ============================================================
ALTER TABLE public.pages_v2 ADD COLUMN IF NOT EXISTS github_repo_name text;

-- ============================================================
-- 4. RBAC functions + triggers
-- ============================================================

-- Check if a user has a specific role (SECURITY DEFINER to avoid RLS recursion)
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- Check if the current user is admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(auth.uid(), 'admin')
$$;

-- Protect advanced fields (only admins can modify github_repo_name)
CREATE OR REPLACE FUNCTION public.protect_advanced_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- If user is not admin and trying to change github_repo_name
  IF NOT public.is_admin() THEN
    IF NEW.github_repo_name IS DISTINCT FROM OLD.github_repo_name THEN
      RAISE EXCEPTION 'Only administrators can modify GitHub repository settings';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER protect_pages_advanced_fields
  BEFORE UPDATE ON public.pages_v2
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_advanced_fields();

-- Auto-assign admin role to the bootstrap email(s) on first page creation
CREATE OR REPLACE FUNCTION public.maybe_assign_initial_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_email text;
BEGIN
  SELECT email INTO user_email FROM auth.users WHERE id = NEW.owner_id;
  IF user_email IN ('rodrigo@rodrigomompo.com', 'rodrigo@cside.dev') THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.owner_id, 'admin')
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER maybe_assign_admin_on_page_create
  AFTER INSERT ON public.pages_v2
  FOR EACH ROW
  EXECUTE FUNCTION public.maybe_assign_initial_admin();

-- ============================================================
-- 5. Admin RLS policies (coexist with existing owner/collaborator policies)
-- ============================================================

-- user_roles
CREATE POLICY "Admins can view all roles" ON public.user_roles
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Admins can insert roles" ON public.user_roles
  FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update roles" ON public.user_roles
  FOR UPDATE USING (public.is_admin());

CREATE POLICY "Admins can delete roles" ON public.user_roles
  FOR DELETE USING (public.is_admin());

-- pages_v2
CREATE POLICY "Admins can view all pages" ON public.pages_v2
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Admins can update all pages" ON public.pages_v2
  FOR UPDATE USING (public.is_admin());

-- blog_posts
CREATE POLICY "Admins can view all blog posts" ON public.blog_posts
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Admins can update all blog posts" ON public.blog_posts
  FOR UPDATE USING (public.is_admin());

-- ============================================================
-- 6. Re-create save_full_page so github_repo_name round-trips.
--    Body copied VERBATIM from 20260530000000_collaborator_edit_and_invites.sql;
--    the ONLY change is the added github_repo_name line in the pages_v2 UPDATE.
-- ============================================================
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
