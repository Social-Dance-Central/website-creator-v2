-- Admins manage blog posts on pages they don't own.
--
-- Gap from 20260602000000_admin_role_layer.sql, which added only SELECT + UPDATE
-- admin policies on blog_posts. Creating a new post as an admin on another user's
-- page was blocked by RLS: the base "Users can manage blog posts" policy
-- (20260524000000_rls_collaborator_via_definer.sql) checks page ownership via
-- user_can_access_page(), which is false for a non-owner admin, and there was no
-- admin INSERT policy to grant the write. Delete added for symmetry with UPDATE.
--
-- Mirrors the four-policy admin pattern already used for user_roles in
-- 20260602000000_admin_role_layer.sql and reuses the existing public.is_admin()
-- SECURITY DEFINER helper.
--
-- APPLY MANUALLY (supabase db push or the SQL editor) — migrations do NOT
-- auto-apply on deploy.

CREATE POLICY "Admins can insert blog posts" ON public.blog_posts
  FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete blog posts" ON public.blog_posts
  FOR DELETE USING (public.is_admin());
