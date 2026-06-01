-- Single-source the full-page assembly so the export worker can read a page
-- UNGATED (it has no auth.uid()), using the SAME SQL as the editor's get_full_page.
--
-- - _build_full_page(uuid): the shared assembly, NO auth check. SECURITY DEFINER.
--   Locked down: not callable by anon/authenticated; only reachable from the two
--   wrapper functions below (which run as the definer) — and from service_role.
-- - get_full_page(uuid): editor RPC — keeps the auth.uid() gate, delegates to the
--   shared builder. Grants are preserved by CREATE OR REPLACE.
-- - get_full_page_service(uuid): export-worker RPC — no auth gate, but EXECUTE is
--   granted ONLY to service_role (revoked from PUBLIC). The service-role key
--   already bypasses RLS, so this grants no new data access — it just gives the
--   worker the same assembled shape as the editor without the auth gate.

-- 1. Shared assembly (no auth check).
CREATE OR REPLACE FUNCTION public._build_full_page(p_page_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
  )
  FROM pages_v2 p
  LEFT JOIN page_settings ps ON ps.page_id = p.id
  WHERE p.id = p_page_id;
$$;

REVOKE ALL ON FUNCTION public._build_full_page(uuid) FROM PUBLIC;

-- 2. Editor RPC: keep the auth gate, delegate the assembly to the shared builder.
CREATE OR REPLACE FUNCTION public.get_full_page(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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

  RETURN public._build_full_page(p_page_id);
END;
$$;

-- 3. Export-worker RPC: ungated assembly, restricted to service_role.
CREATE OR REPLACE FUNCTION public.get_full_page_service(p_page_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public._build_full_page(p_page_id);
$$;

REVOKE ALL ON FUNCTION public.get_full_page_service(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_full_page_service(uuid) TO service_role;
