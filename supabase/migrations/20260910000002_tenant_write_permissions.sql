-- Deploy before the updated media API. Explicit roles survive this migration.
-- A-19/A-22/A-33/A-43/A-44: reads and writes have different permission tiers.
BEGIN;
DROP TRIGGER IF EXISTS maybe_assign_admin_on_page_create ON public.pages_v2;
DROP FUNCTION IF EXISTS public.maybe_assign_initial_admin();
DROP POLICY IF EXISTS "Admins can insert pages" ON public.pages_v2;
CREATE POLICY "Admins can insert pages" ON public.pages_v2
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP FUNCTION IF EXISTS public.is_bootstrap_admin();
DROP FUNCTION IF EXISTS public.import_full_page(jsonb);

CREATE OR REPLACE FUNCTION public.user_can_access_page(p_page_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.has_role(p_user_id, 'admin')
  OR EXISTS (SELECT 1 FROM pages_v2 WHERE id = p_page_id AND owner_id = p_user_id)
  OR EXISTS (SELECT 1 FROM page_collaborators WHERE page_id = p_page_id
    AND user_id = p_user_id AND accepted_at IS NOT NULL);
$$;

-- Restrictive policies intersect ALL permissive policies, including legacy
-- FOR ALL grants. Readers retain SELECT access but cannot gain write access
-- through a second permissive policy.
DO $$
DECLARE t text; permission text;
BEGIN
  FOREACH t IN ARRAY ARRAY['page_settings','sections','page_translations','section_translations','blog_posts'] LOOP
    permission := CASE WHEN t = 'section_translations'
      THEN 'EXISTS (SELECT 1 FROM public.sections s WHERE s.id = section_id AND public.user_can_edit_page(s.page_id, auth.uid()))'
      ELSE 'public.user_can_edit_page(page_id, auth.uid())' END;
    EXECUTE format('CREATE POLICY "Editors insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (%s)', t, permission);
    EXECUTE format('CREATE POLICY "Editors update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', t, permission, permission);
    EXECUTE format('CREATE POLICY "Editors delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (%s)', t, permission);
    EXECUTE format('CREATE POLICY "Explicit admins manage" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t);
  END LOOP;
END $$;
CREATE POLICY "Explicit admins manage" ON public.page_collaborators FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE INDEX IF NOT EXISTS export_jobs_user_id_idx ON public.export_jobs(user_id);
CREATE INDEX IF NOT EXISTS page_collaborators_invited_by_idx ON public.page_collaborators(invited_by);
CREATE INDEX IF NOT EXISTS themes_owner_id_idx ON public.themes(owner_id);
CREATE INDEX IF NOT EXISTS themes_source_theme_id_idx ON public.themes(source_theme_id);

-- Deprecate unsupported fields without discarding data needed for recovery.
COMMENT ON COLUMN public.page_settings.password_hash IS 'DEPRECATED: unsupported; does not protect published sites. Preserved for recovery only.';
COMMENT ON COLUMN public.page_settings.custom_domain IS 'DEPRECATED: not used for provisioning. Configure domains at the hosting provider.';
COMMENT ON COLUMN public.pages_v2.custom_head_html IS 'DEPRECATED: not rendered. Use an authorized trusted script section.';
COMMIT;
