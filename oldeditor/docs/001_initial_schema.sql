-- ============================================================================
-- Social Dance Central - Complete Database Schema
-- Generated: 2026-02-02
-- 
-- This file recreates the entire database schema from scratch.
-- Run on a fresh Supabase project to set up the complete structure.
-- ============================================================================

-- ============================================================================
-- SECTION 1: CUSTOM TYPES / ENUMS
-- ============================================================================

-- User roles for RBAC
CREATE TYPE public.app_role AS ENUM ('admin', 'user');

-- Hero background type
CREATE TYPE public.background_type AS ENUM ('image', 'video');

-- CTA (Call to Action) types
CREATE TYPE public.cta_type AS ENUM ('whatsapp', 'url', 'scroll-to-section');

-- Page publication status
CREATE TYPE public.page_status AS ENUM ('draft', 'published');

-- Section background types
CREATE TYPE public.section_bg_type AS ENUM ('default', 'solid', 'gradient', 'image');

-- Section layout options
CREATE TYPE public.section_layout AS ENUM ('card', 'full-width');

-- Section content types
CREATE TYPE public.section_type AS ENUM (
  'about',
  'location', 
  'highlights',
  'details',
  'gallery',
  'links',
  'html_block'
);

-- ============================================================================
-- SECTION 2: TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- User Roles Table (RBAC)
-- ----------------------------------------------------------------------------
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  role public.app_role NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE (user_id, role)
);

-- Enable RLS
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Pages Table (Main content)
-- ----------------------------------------------------------------------------
CREATE TABLE public.pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL,
  
  -- Basic Info
  title TEXT NOT NULL DEFAULT 'My Dance Event'::text,
  tagline TEXT DEFAULT 'An unforgettable experience'::text,
  location_text TEXT DEFAULT ''::text,
  
  -- Status & Dates
  status public.page_status DEFAULT 'draft'::page_status,
  start_date TIMESTAMP WITH TIME ZONE,
  end_date TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  
  -- Branding
  logo TEXT,
  logo_alt TEXT,
  favicon TEXT,
  banner TEXT,
  
  -- Hero Section
  hero_image TEXT,
  hero_image_alt TEXT,
  hero_video TEXT,
  hero_background_type public.background_type DEFAULT 'image'::background_type,
  hero_layout TEXT DEFAULT 'centered'::text,
  hero_height TEXT DEFAULT 'full'::text,
  hero_overlay_opacity INTEGER DEFAULT 50,
  hero_blur INTEGER DEFAULT 0,
  hero_shadow_enabled BOOLEAN DEFAULT true,
  hero_shadow_intensity TEXT DEFAULT 'normal'::text,
  
  -- Hero Display Options
  show_hero_logo BOOLEAN DEFAULT false,
  show_hero_title BOOLEAN DEFAULT true,
  show_hero_tagline BOOLEAN DEFAULT true,
  show_hero_location BOOLEAN DEFAULT true,
  show_hero_dates BOOLEAN DEFAULT true,
  show_media_card BOOLEAN DEFAULT false,
  
  -- Main CTA
  main_cta_label TEXT DEFAULT 'Get Started'::text,
  main_cta_target TEXT DEFAULT ''::text,
  main_cta_type public.cta_type DEFAULT 'url'::cta_type,
  
  -- Floating CTA
  show_floating_cta BOOLEAN DEFAULT false,
  floating_cta_label TEXT,
  floating_cta_type TEXT,
  floating_cta_target TEXT,
  
  -- Bottom CTA
  show_bottom_cta BOOLEAN DEFAULT true,
  bottom_cta_heading TEXT DEFAULT 'Ready to Join?'::text,
  bottom_cta_description TEXT DEFAULT 'Don''t miss out on this amazing experience. Secure your spot now!'::text,
  bottom_cta_label TEXT,
  bottom_cta_type TEXT,
  bottom_cta_target TEXT,
  bottom_cta_bg_type TEXT DEFAULT 'default'::text,
  bottom_cta_bg_color TEXT DEFAULT '#1F2937'::text,
  bottom_cta_bg_gradient_start TEXT DEFAULT '#3B82F6'::text,
  bottom_cta_bg_gradient_end TEXT DEFAULT '#8B5CF6'::text,
  bottom_cta_bg_image TEXT,
  
  -- Colors
  color_primary TEXT DEFAULT '#FF6B6B'::text,
  color_accent TEXT DEFAULT '#1A1F3A'::text,
  color_background TEXT DEFAULT '#FFFFFF'::text,
  color_text TEXT DEFAULT '#1A1F3A'::text,
  color_secondary_text TEXT DEFAULT '#6B7280'::text,
  color_card_background TEXT DEFAULT '#F8F9FA'::text,
  color_border TEXT DEFAULT '#E5E7EB'::text,
  color_hero_overlay TEXT DEFAULT '#000000'::text,
  color_button_text TEXT DEFAULT '#FFFFFF'::text,
  color_link TEXT DEFAULT '#3B82F6'::text,
  color_footer_background TEXT DEFAULT '#1F2937'::text,
  color_glow TEXT DEFAULT '#FF6B6B'::text,
  color_gradient_end TEXT DEFAULT '#FF8E53'::text,
  
  -- Typography
  font_heading TEXT DEFAULT 'Outfit'::text,
  font_body TEXT DEFAULT 'Inter'::text,
  
  -- Effects & Animation
  animation_style TEXT DEFAULT 'normal'::text,
  animation_speed TEXT DEFAULT 'normal'::text,
  cta_animation_type TEXT DEFAULT 'pulse-glow'::text,
  section_animation_type TEXT DEFAULT 'fade-up'::text,
  card_border_radius TEXT DEFAULT 'large'::text,
  card_shadow_intensity TEXT DEFAULT 'medium'::text,
  card_glow_enabled BOOLEAN DEFAULT true,
  card_effect_style TEXT DEFAULT 'shadow-medium'::text,
  gradient_direction TEXT DEFAULT 'diagonal'::text,
  button_style TEXT DEFAULT 'solid'::text,
  
  -- Content (JSONB)
  sections JSONB DEFAULT '[]'::jsonb,
  attributes JSONB DEFAULT '[]'::jsonb,
  social_links JSONB DEFAULT '[]'::jsonb,
  footer_links JSONB DEFAULT '[]'::jsonb,
  
  -- Language & Localization
  default_language TEXT DEFAULT 'en'::text,
  enabled_languages TEXT[] DEFAULT ARRAY['en'::text],
  translations JSONB DEFAULT '{}'::jsonb,
  language_switcher_position TEXT DEFAULT 'navbar'::text,
  language_switcher_style TEXT DEFAULT 'dropdown'::text,
  language_switcher_text_color TEXT,
  language_switcher_bg_color TEXT,
  
  -- SEO
  seo_title TEXT,
  seo_description TEXT,
  focus_keyword TEXT,
  canonical_url TEXT,
  robots_index BOOLEAN DEFAULT true,
  robots_follow BOOLEAN DEFAULT true,
  
  -- Open Graph
  og_title TEXT,
  og_description TEXT,
  og_image TEXT,
  og_image_alt TEXT,
  twitter_card_type TEXT DEFAULT 'summary_large_image'::text,
  
  -- Business Info (for structured data)
  business_name TEXT DEFAULT ''::text,
  business_description TEXT DEFAULT ''::text,
  business_address TEXT DEFAULT ''::text,
  business_email TEXT DEFAULT ''::text,
  business_phone TEXT DEFAULT ''::text,
  business_website TEXT DEFAULT ''::text,
  
  -- GitHub Export
  github_repo_name TEXT
);

-- Enable RLS
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Blog Posts Table
-- ----------------------------------------------------------------------------
CREATE TABLE public.blog_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id UUID NOT NULL REFERENCES public.pages(id) ON DELETE CASCADE,
  
  -- Content
  title TEXT NOT NULL DEFAULT 'Untitled Post'::text,
  slug TEXT NOT NULL,
  content TEXT DEFAULT ''::text,
  excerpt TEXT DEFAULT ''::text,
  author TEXT DEFAULT ''::text,
  tags TEXT[] DEFAULT '{}'::text[],
  
  -- Media
  featured_image TEXT,
  featured_image_alt TEXT,
  
  -- Publishing
  published BOOLEAN DEFAULT false,
  published_at TIMESTAMP WITH TIME ZONE,
  
  -- SEO
  seo_title TEXT,
  seo_description TEXT,
  focus_keyword TEXT,
  
  -- Timestamps
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- SECTION 3: INDEXES
-- ============================================================================

-- Pages indexes
CREATE INDEX idx_pages_owner_id ON public.pages(owner_id);
CREATE INDEX idx_pages_status ON public.pages(status);
CREATE INDEX idx_pages_created_at ON public.pages(created_at DESC);

-- Blog posts indexes
CREATE INDEX idx_blog_posts_page_id ON public.blog_posts(page_id);
CREATE INDEX idx_blog_posts_slug ON public.blog_posts(slug);
CREATE INDEX idx_blog_posts_published ON public.blog_posts(published);
CREATE INDEX idx_blog_posts_published_at ON public.blog_posts(published_at DESC);

-- User roles indexes
CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);

-- ============================================================================
-- SECTION 4: FUNCTIONS
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Check if user has a specific role (SECURITY DEFINER to avoid RLS recursion)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- Check if current user is admin
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(auth.uid(), 'admin')
$$;

-- ----------------------------------------------------------------------------
-- Update updated_at timestamp automatically
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- Protect advanced fields (only admins can modify GitHub settings)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- Auto-assign admin role to specific email on first page creation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.maybe_assign_initial_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

-- ============================================================================
-- SECTION 5: TRIGGERS
-- ============================================================================

-- Auto-update updated_at on pages
CREATE TRIGGER update_pages_updated_at
  BEFORE UPDATE ON public.pages
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Auto-update updated_at on blog_posts
CREATE TRIGGER update_blog_posts_updated_at
  BEFORE UPDATE ON public.blog_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Protect advanced fields on pages
CREATE TRIGGER protect_pages_advanced_fields
  BEFORE UPDATE ON public.pages
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_advanced_fields();

-- Auto-assign admin on first page creation
CREATE TRIGGER maybe_assign_admin_on_page_create
  AFTER INSERT ON public.pages
  FOR EACH ROW
  EXECUTE FUNCTION public.maybe_assign_initial_admin();

-- ============================================================================
-- SECTION 6: ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- User Roles Policies
-- ----------------------------------------------------------------------------

-- Users can view their own roles
CREATE POLICY "Users can view own roles"
  ON public.user_roles
  FOR SELECT
  USING (user_id = auth.uid());

-- Admins can view all roles
CREATE POLICY "Admins can view all roles"
  ON public.user_roles
  FOR SELECT
  USING (public.is_admin());

-- Admins can insert roles
CREATE POLICY "Admins can insert roles"
  ON public.user_roles
  FOR INSERT
  WITH CHECK (public.is_admin());

-- Admins can update roles
CREATE POLICY "Admins can update roles"
  ON public.user_roles
  FOR UPDATE
  USING (public.is_admin());

-- Admins can delete roles
CREATE POLICY "Admins can delete roles"
  ON public.user_roles
  FOR DELETE
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- Pages Policies
-- ----------------------------------------------------------------------------

-- Anyone can view published pages
CREATE POLICY "Anyone can view published pages"
  ON public.pages
  FOR SELECT
  USING (status = 'published'::page_status);

-- Owners can view their own pages
CREATE POLICY "Owners can view their own pages"
  ON public.pages
  FOR SELECT
  USING (auth.uid() = owner_id);

-- Admins can view all pages
CREATE POLICY "Admins can view all pages"
  ON public.pages
  FOR SELECT
  USING (public.is_admin());

-- Owners can insert their own pages
CREATE POLICY "Owners can insert their own pages"
  ON public.pages
  FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

-- Owners can update their own pages
CREATE POLICY "Owners can update their own pages"
  ON public.pages
  FOR UPDATE
  USING (auth.uid() = owner_id);

-- Admins can update all pages
CREATE POLICY "Admins can update all pages"
  ON public.pages
  FOR UPDATE
  USING (public.is_admin());

-- Owners can delete their own pages
CREATE POLICY "Owners can delete their own pages"
  ON public.pages
  FOR DELETE
  USING (auth.uid() = owner_id);

-- ----------------------------------------------------------------------------
-- Blog Posts Policies
-- ----------------------------------------------------------------------------

-- Anyone can view published posts
CREATE POLICY "Anyone can view published posts"
  ON public.blog_posts
  FOR SELECT
  USING (published = true);

-- Owners can view their own posts (via page ownership)
CREATE POLICY "Owners can view their own posts"
  ON public.blog_posts
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.pages
      WHERE pages.id = blog_posts.page_id
        AND pages.owner_id = auth.uid()
    )
  );

-- Owners can insert posts
CREATE POLICY "Owners can insert posts"
  ON public.blog_posts
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.pages
      WHERE pages.id = blog_posts.page_id
        AND pages.owner_id = auth.uid()
    )
  );

-- Owners can update their posts
CREATE POLICY "Owners can update their posts"
  ON public.blog_posts
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.pages
      WHERE pages.id = blog_posts.page_id
        AND pages.owner_id = auth.uid()
    )
  );

-- Owners can delete their posts
CREATE POLICY "Owners can delete their posts"
  ON public.blog_posts
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.pages
      WHERE pages.id = blog_posts.page_id
        AND pages.owner_id = auth.uid()
    )
  );

-- ============================================================================
-- SECTION 7: STORAGE BUCKETS
-- ============================================================================

-- Note: Storage bucket creation uses Supabase's storage API
-- These statements work with supabase-js or the dashboard

-- Create public bucket for event images
INSERT INTO storage.buckets (id, name, public)
VALUES ('event-images', 'event-images', true)
ON CONFLICT (id) DO NOTHING;

-- Create public bucket for event videos
INSERT INTO storage.buckets (id, name, public)
VALUES ('event-videos', 'event-videos', true)
ON CONFLICT (id) DO NOTHING;

-- Create public bucket for downloads
INSERT INTO storage.buckets (id, name, public)
VALUES ('downloads', 'downloads', true)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Storage Policies (for public buckets)
-- ----------------------------------------------------------------------------

-- Anyone can view files in event-images
CREATE POLICY "Public read access for event-images"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'event-images');

-- Authenticated users can upload to event-images
CREATE POLICY "Authenticated upload to event-images"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'event-images'
    AND auth.role() = 'authenticated'
  );

-- Anyone can view files in event-videos
CREATE POLICY "Public read access for event-videos"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'event-videos');

-- Authenticated users can upload to event-videos
CREATE POLICY "Authenticated upload to event-videos"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'event-videos'
    AND auth.role() = 'authenticated'
  );

-- Anyone can view files in downloads
CREATE POLICY "Public read access for downloads"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'downloads');

-- Authenticated users can upload to downloads
CREATE POLICY "Authenticated upload to downloads"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'downloads'
    AND auth.role() = 'authenticated'
  );

-- ============================================================================
-- END OF SCHEMA
-- ============================================================================
