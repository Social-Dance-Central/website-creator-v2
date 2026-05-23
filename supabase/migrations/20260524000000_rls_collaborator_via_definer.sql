-- Proper fix for RLS collaborator support without infinite recursion.
-- Uses a SECURITY DEFINER helper function to bypass RLS when checking
-- page access, breaking the pages_v2 ↔ page_collaborators policy cycle.

-- Helper function: checks if user can access a page (owner or accepted collaborator)
CREATE OR REPLACE FUNCTION user_can_access_page(p_page_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM pages_v2
    WHERE id = p_page_id AND owner_id = p_user_id
  )
  OR EXISTS (
    SELECT 1 FROM page_collaborators
    WHERE page_id = p_page_id
      AND user_id = p_user_id
      AND accepted_at IS NOT NULL
  );
$$;

-- pages_v2: add collaborator SELECT back (safe — helper is DEFINER)
CREATE POLICY "Collaborators can view pages" ON pages_v2
  FOR SELECT USING (user_can_access_page(id, auth.uid()));

-- page_settings: owner OR collaborator
DROP POLICY IF EXISTS "Owners can manage page settings" ON page_settings;
CREATE POLICY "Users can manage page settings" ON page_settings
  FOR ALL USING (user_can_access_page(page_id, auth.uid()));

-- sections
DROP POLICY IF EXISTS "Owners can manage sections" ON sections;
CREATE POLICY "Users can manage sections" ON sections
  FOR ALL USING (user_can_access_page(page_id, auth.uid()));

-- section_translations
DROP POLICY IF EXISTS "Owners can manage section translations" ON section_translations;
CREATE POLICY "Users can manage section translations" ON section_translations
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM sections s
      WHERE s.id = section_translations.section_id
        AND user_can_access_page(s.page_id, auth.uid())
    )
  );

-- page_translations
DROP POLICY IF EXISTS "Owners can manage page translations" ON page_translations;
CREATE POLICY "Users can manage page translations" ON page_translations
  FOR ALL USING (user_can_access_page(page_id, auth.uid()));

-- blog_posts
DROP POLICY IF EXISTS "Owners can manage blog posts" ON blog_posts;
CREATE POLICY "Users can manage blog posts" ON blog_posts
  FOR ALL USING (user_can_access_page(page_id, auth.uid()));
