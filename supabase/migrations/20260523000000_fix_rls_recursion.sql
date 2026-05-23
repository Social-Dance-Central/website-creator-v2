-- Fix infinite RLS recursion between pages_v2 and page_collaborators.
-- The collaborator policies on child tables (page_settings, sections, etc.)
-- query pages_v2, whose collaborator policy queries page_collaborators,
-- whose policies query pages_v2 again → infinite loop.
--
-- Solution: drop collaborator-aware policies, use simple owner-only checks.
-- Collaborator support will be re-added later via SECURITY DEFINER functions.

-- 1. Drop the recursive collaborator policy on pages_v2
DROP POLICY IF EXISTS "Collaborators can view pages" ON pages_v2;

-- 2. Replace child table policies with simple owner-only checks (no subquery into pages_v2 collaborators)

-- page_settings
DROP POLICY IF EXISTS "Owners and collaborators can manage page settings" ON page_settings;
CREATE POLICY "Owners can manage page settings" ON page_settings
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = page_settings.page_id
        AND p.owner_id = auth.uid()
    )
  );

-- sections
DROP POLICY IF EXISTS "Owners and collaborators can manage sections" ON sections;
CREATE POLICY "Owners can manage sections" ON sections
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = sections.page_id
        AND p.owner_id = auth.uid()
    )
  );

-- section_translations
DROP POLICY IF EXISTS "Owners and collaborators can manage section translations" ON section_translations;
CREATE POLICY "Owners can manage section translations" ON section_translations
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM sections s
      JOIN pages_v2 p ON p.id = s.page_id
      WHERE s.id = section_translations.section_id
        AND p.owner_id = auth.uid()
    )
  );

-- page_translations
DROP POLICY IF EXISTS "Owners and collaborators can manage page translations" ON page_translations;
CREATE POLICY "Owners can manage page translations" ON page_translations
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = page_translations.page_id
        AND p.owner_id = auth.uid()
    )
  );

-- blog_posts
DROP POLICY IF EXISTS "Owners and collaborators can manage blog posts" ON blog_posts;
CREATE POLICY "Owners can manage blog posts" ON blog_posts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = blog_posts.page_id
        AND p.owner_id = auth.uid()
    )
  );

-- page_collaborators: simplify to owner-only management (no cross-ref to pages_v2 from pages_v2)
DROP POLICY IF EXISTS "Users can view own collaborators" ON page_collaborators;
DROP POLICY IF EXISTS "Only page owners can add collaborators" ON page_collaborators;
DROP POLICY IF EXISTS "Only page owners can update collaborators" ON page_collaborators;
DROP POLICY IF EXISTS "Page owners or self can remove collaborators" ON page_collaborators;

CREATE POLICY "Owners can manage collaborators" ON page_collaborators
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM pages_v2 p
      WHERE p.id = page_collaborators.page_id
        AND p.owner_id = auth.uid()
    )
  );

CREATE POLICY "Collaborators can view own membership" ON page_collaborators
  FOR SELECT USING (user_id = auth.uid());
