-- Drop existing RESTRICTIVE SELECT policies on pages
DROP POLICY IF EXISTS "Collaborators can view their pages" ON public.pages;
DROP POLICY IF EXISTS "Owners can view their own pages" ON public.pages;
DROP POLICY IF EXISTS "Admins can view all pages" ON public.pages;
DROP POLICY IF EXISTS "Anyone can view published pages" ON public.pages;

-- Recreate as PERMISSIVE policies (default) - any one passing = row returned
CREATE POLICY "Owners can view their own pages"
ON public.pages FOR SELECT
USING (auth.uid() = owner_id);

CREATE POLICY "Collaborators can view their pages"
ON public.pages FOR SELECT
USING (public.is_page_collaborator(id, auth.uid()));

CREATE POLICY "Admins can view all pages"
ON public.pages FOR SELECT
USING (public.is_admin());

CREATE POLICY "Anyone can view published pages"
ON public.pages FOR SELECT
USING (status = 'published'::page_status);