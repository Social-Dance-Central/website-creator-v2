-- =====================================================
-- IDEMPOTENT MIGRATION FOR REMIX PROJECT
-- Safe to run on both empty and existing databases
-- =====================================================

-- =====================================================
-- CUSTOM TYPES (idempotent with DO blocks)
-- =====================================================
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
        CREATE TYPE public.app_role AS ENUM ('admin', 'user');
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'background_type') THEN
        CREATE TYPE public.background_type AS ENUM ('image', 'video');
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'collaborator_role') THEN
        CREATE TYPE public.collaborator_role AS ENUM ('owner', 'editor', 'viewer');
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'cta_type') THEN
        CREATE TYPE public.cta_type AS ENUM ('whatsapp', 'url', 'scroll-to-section');
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'page_status') THEN
        CREATE TYPE public.page_status AS ENUM ('draft', 'published');
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'section_bg_type') THEN
        CREATE TYPE public.section_bg_type AS ENUM ('default', 'solid', 'gradient', 'image');
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'section_layout') THEN
        CREATE TYPE public.section_layout AS ENUM ('card', 'full-width');
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'section_type') THEN
        CREATE TYPE public.section_type AS ENUM ('about', 'location', 'highlights', 'details', 'gallery', 'links', 'html_block');
    END IF;
END $$;

-- =====================================================
-- TABLES (using IF NOT EXISTS)
-- =====================================================

-- Pages table
CREATE TABLE IF NOT EXISTS public.pages (
    id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    owner_id uuid NOT NULL,
    title text NOT NULL DEFAULT 'My Dance Event'::text,
    tagline text DEFAULT 'An unforgettable experience'::text,
    location_text text DEFAULT ''::text,
    start_date timestamp with time zone,
    end_date timestamp with time zone,
    logo text,
    logo_alt text,
    favicon text,
    banner text,
    hero_image text,
    hero_image_alt text,
    hero_video text,
    hero_background_type public.background_type DEFAULT 'image'::public.background_type,
    hero_overlay_opacity integer DEFAULT 50,
    hero_blur integer DEFAULT 0,
    hero_layout text DEFAULT 'centered'::text,
    hero_height text DEFAULT 'full'::text,
    hero_shadow_enabled boolean DEFAULT true,
    hero_shadow_intensity text DEFAULT 'normal'::text,
    show_hero_logo boolean DEFAULT false,
    show_hero_title boolean DEFAULT true,
    show_hero_tagline boolean DEFAULT true,
    show_hero_location boolean DEFAULT true,
    show_hero_dates boolean DEFAULT true,
    show_media_card boolean DEFAULT false,
    main_cta_label text DEFAULT 'Get Started'::text,
    main_cta_type public.cta_type DEFAULT 'url'::public.cta_type,
    main_cta_target text DEFAULT ''::text,
    show_floating_cta boolean DEFAULT false,
    floating_cta_label text,
    floating_cta_type text,
    floating_cta_target text,
    show_bottom_cta boolean DEFAULT true,
    bottom_cta_heading text DEFAULT 'Ready to Join?'::text,
    bottom_cta_description text DEFAULT 'Don''t miss out on this amazing experience. Secure your spot now!'::text,
    bottom_cta_label text,
    bottom_cta_type text,
    bottom_cta_target text,
    bottom_cta_bg_type text DEFAULT 'default'::text,
    bottom_cta_bg_color text DEFAULT '#1F2937'::text,
    bottom_cta_bg_gradient_start text DEFAULT '#3B82F6'::text,
    bottom_cta_bg_gradient_end text DEFAULT '#8B5CF6'::text,
    bottom_cta_bg_image text,
    color_primary text DEFAULT '#FF6B6B'::text,
    color_accent text DEFAULT '#1A1F3A'::text,
    color_background text DEFAULT '#FFFFFF'::text,
    color_text text DEFAULT '#1A1F3A'::text,
    color_secondary_text text DEFAULT '#6B7280'::text,
    color_border text DEFAULT '#E5E7EB'::text,
    color_hero_overlay text DEFAULT '#000000'::text,
    color_button_text text DEFAULT '#FFFFFF'::text,
    color_link text DEFAULT '#3B82F6'::text,
    color_footer_background text DEFAULT '#1F2937'::text,
    color_card_background text DEFAULT '#F8F9FA'::text,
    color_gradient_end text DEFAULT '#FF8E53'::text,
    color_glow text DEFAULT '#FF6B6B'::text,
    font_heading text DEFAULT 'Outfit'::text,
    font_body text DEFAULT 'Inter'::text,
    button_style text DEFAULT 'solid'::text,
    card_border_radius text DEFAULT 'large'::text,
    card_shadow_intensity text DEFAULT 'medium'::text,
    card_glow_enabled boolean DEFAULT true,
    card_effect_style text DEFAULT 'shadow-medium'::text,
    gradient_direction text DEFAULT 'diagonal'::text,
    animation_style text DEFAULT 'normal'::text,
    animation_speed text DEFAULT 'normal'::text,
    cta_animation_type text DEFAULT 'pulse-glow'::text,
    section_animation_type text DEFAULT 'fade-up'::text,
    sections jsonb DEFAULT '[]'::jsonb,
    attributes jsonb DEFAULT '[]'::jsonb,
    social_links jsonb DEFAULT '[]'::jsonb,
    footer_links jsonb DEFAULT '[]'::jsonb,
    translations jsonb DEFAULT '{}'::jsonb,
    default_language text DEFAULT 'en'::text,
    enabled_languages text[] DEFAULT ARRAY['en'::text],
    language_switcher_position text DEFAULT 'navbar'::text,
    language_switcher_style text DEFAULT 'dropdown'::text,
    language_switcher_bg_color text,
    language_switcher_text_color text,
    seo_title text,
    seo_description text,
    focus_keyword text,
    canonical_url text,
    og_title text,
    og_description text,
    og_image text,
    og_image_alt text,
    twitter_card_type text DEFAULT 'summary_large_image'::text,
    robots_index boolean DEFAULT true,
    robots_follow boolean DEFAULT true,
    business_name text DEFAULT ''::text,
    business_description text DEFAULT ''::text,
    business_address text DEFAULT ''::text,
    business_email text DEFAULT ''::text,
    business_phone text DEFAULT ''::text,
    business_website text DEFAULT ''::text,
    github_repo_name text,
    status public.page_status DEFAULT 'draft'::public.page_status,
    page_views integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);

-- Blog posts table
CREATE TABLE IF NOT EXISTS public.blog_posts (
    id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    page_id uuid NOT NULL,
    slug text NOT NULL,
    title text NOT NULL DEFAULT 'Untitled Post'::text,
    content text DEFAULT ''::text,
    excerpt text DEFAULT ''::text,
    featured_image text,
    featured_image_alt text,
    author text DEFAULT ''::text,
    tags text[] DEFAULT '{}'::text[],
    published boolean DEFAULT false,
    published_at timestamp with time zone,
    seo_title text,
    seo_description text,
    focus_keyword text,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Add foreign key if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'blog_posts_page_id_fkey'
    ) THEN
        ALTER TABLE public.blog_posts 
        ADD CONSTRAINT blog_posts_page_id_fkey 
        FOREIGN KEY (page_id) REFERENCES public.pages(id) ON DELETE CASCADE;
    END IF;
END $$;

-- Add unique constraint if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'blog_posts_page_id_slug_key'
    ) THEN
        ALTER TABLE public.blog_posts 
        ADD CONSTRAINT blog_posts_page_id_slug_key UNIQUE (page_id, slug);
    END IF;
END $$;

-- Page collaborators table
CREATE TABLE IF NOT EXISTS public.page_collaborators (
    id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    page_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role public.collaborator_role NOT NULL DEFAULT 'viewer'::public.collaborator_role,
    invited_by uuid,
    invited_at timestamp with time zone DEFAULT now(),
    created_at timestamp with time zone DEFAULT now()
);

-- Add foreign key if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'page_collaborators_page_id_fkey'
    ) THEN
        ALTER TABLE public.page_collaborators 
        ADD CONSTRAINT page_collaborators_page_id_fkey 
        FOREIGN KEY (page_id) REFERENCES public.pages(id) ON DELETE CASCADE;
    END IF;
END $$;

-- Add unique constraint if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'page_collaborators_page_id_user_id_key'
    ) THEN
        ALTER TABLE public.page_collaborators 
        ADD CONSTRAINT page_collaborators_page_id_user_id_key UNIQUE (page_id, user_id);
    END IF;
END $$;

-- User roles table
CREATE TABLE IF NOT EXISTS public.user_roles (
    id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

-- Add unique constraint if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'user_roles_user_id_role_key'
    ) THEN
        ALTER TABLE public.user_roles 
        ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);
    END IF;
END $$;

-- =====================================================
-- ENABLE RLS ON ALL TABLES
-- =====================================================
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.page_collaborators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- =====================================================
-- DATABASE FUNCTIONS (CREATE OR REPLACE is idempotent)
-- =====================================================

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.has_role(auth.uid(), 'admin')
$$;

CREATE OR REPLACE FUNCTION public.is_page_owner(_page_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.pages
    WHERE id = _page_id AND owner_id = _user_id
  )
$$;

CREATE OR REPLACE FUNCTION public.is_page_collaborator(_page_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.page_collaborators
    WHERE page_id = _page_id AND user_id = _user_id
  )
$$;

CREATE OR REPLACE FUNCTION public.get_collaborator_role(_page_id uuid, _user_id uuid)
RETURNS public.collaborator_role
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT role FROM public.page_collaborators
  WHERE page_id = _page_id AND user_id = _user_id
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.can_view_page(_page_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT 
    public.is_page_owner(_page_id, _user_id)
    OR public.is_admin()
    OR public.is_page_collaborator(_page_id, _user_id)
$$;

CREATE OR REPLACE FUNCTION public.can_edit_page(_page_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT 
    public.is_page_owner(_page_id, _user_id) 
    OR public.is_admin()
    OR (
      public.is_page_collaborator(_page_id, _user_id) 
      AND public.get_collaborator_role(_page_id, _user_id) IN ('owner', 'editor')
    )
$$;

CREATE OR REPLACE FUNCTION public.get_page_id_from_path(file_path text)
RETURNS uuid
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    path_parts TEXT[];
    page_id_text TEXT;
BEGIN
    path_parts := string_to_array(file_path, '/');
    IF array_length(path_parts, 1) >= 1 THEN
        page_id_text := path_parts[1];
        BEGIN
            RETURN page_id_text::UUID;
        EXCEPTION WHEN OTHERS THEN
            RETURN NULL;
        END;
    END IF;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_advanced_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    IF NEW.github_repo_name IS DISTINCT FROM OLD.github_repo_name THEN
      RAISE EXCEPTION 'Only administrators can modify GitHub repository settings';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.maybe_assign_initial_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  admin_email text := 'rodrigo@rodrigomompo.com';
  user_email text;
BEGIN
  SELECT email INTO user_email FROM auth.users WHERE id = NEW.owner_id;
  IF user_email = admin_email THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.owner_id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- =====================================================
-- TRIGGERS (drop if exists, then create)
-- =====================================================
DROP TRIGGER IF EXISTS update_pages_updated_at ON public.pages;
CREATE TRIGGER update_pages_updated_at
    BEFORE UPDATE ON public.pages
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_blog_posts_updated_at ON public.blog_posts;
CREATE TRIGGER update_blog_posts_updated_at
    BEFORE UPDATE ON public.blog_posts
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS protect_pages_advanced_fields ON public.pages;
CREATE TRIGGER protect_pages_advanced_fields
    BEFORE UPDATE ON public.pages
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_advanced_fields();

DROP TRIGGER IF EXISTS assign_admin_on_page_create ON public.pages;
CREATE TRIGGER assign_admin_on_page_create
    AFTER INSERT ON public.pages
    FOR EACH ROW
    EXECUTE FUNCTION public.maybe_assign_initial_admin();

-- =====================================================
-- RLS POLICIES FOR PAGES
-- =====================================================
DROP POLICY IF EXISTS "Anyone can view published pages" ON public.pages;
CREATE POLICY "Anyone can view published pages" ON public.pages
    FOR SELECT USING (status = 'published'::public.page_status);

DROP POLICY IF EXISTS "Owners can view their own pages" ON public.pages;
CREATE POLICY "Owners can view their own pages" ON public.pages
    FOR SELECT USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Admins can view all pages" ON public.pages;
CREATE POLICY "Admins can view all pages" ON public.pages
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Collaborators can view their pages" ON public.pages;
CREATE POLICY "Collaborators can view their pages" ON public.pages
    FOR SELECT USING (public.is_page_collaborator(id, auth.uid()));

DROP POLICY IF EXISTS "Owners can insert their own pages" ON public.pages;
CREATE POLICY "Owners can insert their own pages" ON public.pages
    FOR INSERT WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Owners and editors can update pages" ON public.pages;
CREATE POLICY "Owners and editors can update pages" ON public.pages
    FOR UPDATE USING (public.can_edit_page(id, auth.uid()));

DROP POLICY IF EXISTS "Admins can update all pages" ON public.pages;
CREATE POLICY "Admins can update all pages" ON public.pages
    FOR UPDATE USING (public.is_admin());

DROP POLICY IF EXISTS "Owners can delete their own pages" ON public.pages;
CREATE POLICY "Owners can delete their own pages" ON public.pages
    FOR DELETE USING (auth.uid() = owner_id);

-- =====================================================
-- RLS POLICIES FOR BLOG_POSTS
-- =====================================================
DROP POLICY IF EXISTS "Anyone can view published posts" ON public.blog_posts;
CREATE POLICY "Anyone can view published posts" ON public.blog_posts
    FOR SELECT USING (published = true);

DROP POLICY IF EXISTS "Collaborators can view posts" ON public.blog_posts;
CREATE POLICY "Collaborators can view posts" ON public.blog_posts
    FOR SELECT USING (public.can_view_page(page_id, auth.uid()));

DROP POLICY IF EXISTS "Owners and editors can insert posts" ON public.blog_posts;
CREATE POLICY "Owners and editors can insert posts" ON public.blog_posts
    FOR INSERT WITH CHECK (public.can_edit_page(page_id, auth.uid()));

DROP POLICY IF EXISTS "Owners and editors can update posts" ON public.blog_posts;
CREATE POLICY "Owners and editors can update posts" ON public.blog_posts
    FOR UPDATE USING (public.can_edit_page(page_id, auth.uid()));

DROP POLICY IF EXISTS "Owners and editors can delete posts" ON public.blog_posts;
CREATE POLICY "Owners and editors can delete posts" ON public.blog_posts
    FOR DELETE USING (public.can_edit_page(page_id, auth.uid()));

-- =====================================================
-- RLS POLICIES FOR PAGE_COLLABORATORS
-- =====================================================
DROP POLICY IF EXISTS "Owners can view page collaborators" ON public.page_collaborators;
CREATE POLICY "Owners can view page collaborators" ON public.page_collaborators
    FOR SELECT USING (public.is_page_owner(page_id, auth.uid()));

DROP POLICY IF EXISTS "Admins can view all collaborators" ON public.page_collaborators;
CREATE POLICY "Admins can view all collaborators" ON public.page_collaborators
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Collaborators can view collaborators" ON public.page_collaborators;
CREATE POLICY "Collaborators can view collaborators" ON public.page_collaborators
    FOR SELECT USING (public.is_page_collaborator(page_id, auth.uid()));

DROP POLICY IF EXISTS "Owners can add collaborators" ON public.page_collaborators;
CREATE POLICY "Owners can add collaborators" ON public.page_collaborators
    FOR INSERT WITH CHECK (public.is_page_owner(page_id, auth.uid()));

DROP POLICY IF EXISTS "Owners can update collaborators" ON public.page_collaborators;
CREATE POLICY "Owners can update collaborators" ON public.page_collaborators
    FOR UPDATE USING (public.is_page_owner(page_id, auth.uid()));

DROP POLICY IF EXISTS "Owners can remove collaborators" ON public.page_collaborators;
CREATE POLICY "Owners can remove collaborators" ON public.page_collaborators
    FOR DELETE USING (public.is_page_owner(page_id, auth.uid()));

DROP POLICY IF EXISTS "Users can remove themselves" ON public.page_collaborators;
CREATE POLICY "Users can remove themselves" ON public.page_collaborators
    FOR DELETE USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins can manage all collaborators" ON public.page_collaborators;
CREATE POLICY "Admins can manage all collaborators" ON public.page_collaborators
    FOR ALL USING (public.is_admin());

-- =====================================================
-- RLS POLICIES FOR USER_ROLES
-- =====================================================
DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;
CREATE POLICY "Users can view own roles" ON public.user_roles
    FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins can view all roles" ON public.user_roles;
CREATE POLICY "Admins can view all roles" ON public.user_roles
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;
CREATE POLICY "Admins can insert roles" ON public.user_roles
    FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
CREATE POLICY "Admins can update roles" ON public.user_roles
    FOR UPDATE USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete roles" ON public.user_roles;
CREATE POLICY "Admins can delete roles" ON public.user_roles
    FOR DELETE USING (public.is_admin());

-- =====================================================
-- STORAGE BUCKETS (idempotent inserts)
-- =====================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('event-images', 'event-images', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('event-videos', 'event-videos', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('downloads', 'downloads', true)
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- STORAGE POLICIES
-- =====================================================
DROP POLICY IF EXISTS "Authenticated users can upload images" ON storage.objects;
CREATE POLICY "Authenticated users can upload images" ON storage.objects
    FOR INSERT WITH CHECK (bucket_id = 'event-images' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Anyone can view images" ON storage.objects;
CREATE POLICY "Anyone can view images" ON storage.objects
    FOR SELECT USING (bucket_id = 'event-images');

DROP POLICY IF EXISTS "Users can update own images" ON storage.objects;
CREATE POLICY "Users can update own images" ON storage.objects
    FOR UPDATE USING (bucket_id = 'event-images' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users can delete own images" ON storage.objects;
CREATE POLICY "Users can delete own images" ON storage.objects
    FOR DELETE USING (bucket_id = 'event-images' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Authenticated users can upload videos" ON storage.objects;
CREATE POLICY "Authenticated users can upload videos" ON storage.objects
    FOR INSERT WITH CHECK (bucket_id = 'event-videos' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Anyone can view videos" ON storage.objects;
CREATE POLICY "Anyone can view videos" ON storage.objects
    FOR SELECT USING (bucket_id = 'event-videos');

DROP POLICY IF EXISTS "Users can update own videos" ON storage.objects;
CREATE POLICY "Users can update own videos" ON storage.objects
    FOR UPDATE USING (bucket_id = 'event-videos' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users can delete own videos" ON storage.objects;
CREATE POLICY "Users can delete own videos" ON storage.objects
    FOR DELETE USING (bucket_id = 'event-videos' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Authenticated users can upload downloads" ON storage.objects;
CREATE POLICY "Authenticated users can upload downloads" ON storage.objects
    FOR INSERT WITH CHECK (bucket_id = 'downloads' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Anyone can view downloads" ON storage.objects;
CREATE POLICY "Anyone can view downloads" ON storage.objects
    FOR SELECT USING (bucket_id = 'downloads');

DROP POLICY IF EXISTS "Users can update own downloads" ON storage.objects;
CREATE POLICY "Users can update own downloads" ON storage.objects
    FOR UPDATE USING (bucket_id = 'downloads' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users can delete own downloads" ON storage.objects;
CREATE POLICY "Users can delete own downloads" ON storage.objects
    FOR DELETE USING (bucket_id = 'downloads' AND auth.uid()::text = (storage.foldername(name))[1]);