-- Add toggles that control whether the Bottom CTA and Floating CTA
-- also render on sub-pages (section pages, blog posts). When false
-- (default), the CTAs only appear on the main landing page.
ALTER TABLE public.pages ADD COLUMN IF NOT EXISTS bottom_cta_all_pages boolean DEFAULT false;
ALTER TABLE public.pages ADD COLUMN IF NOT EXISTS floating_cta_all_pages boolean DEFAULT false;
