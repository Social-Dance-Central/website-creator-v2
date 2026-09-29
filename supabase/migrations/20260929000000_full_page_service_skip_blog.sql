-- Fix: get_full_page_service timeouts in the export worker (Sentry 150140134).
--
-- _build_full_page assembles the whole page into one JSONB blob INCLUDING every
-- blog post's full `content` text. All three callers of the SERVICE wrapper
-- discard blog_posts the instant they receive it:
--   - server/worker/jobs/generate-export.ts   ({ ...fullPage, blog_posts: [] })
--   - server/collab/projection.ts             ({ ...fullPage, blog_posts: [] })
--   - server/collab/document-persistence.ts   ({ ...fullPage, blog_posts: [] })
-- so building/serializing/transferring that blog content is pure waste — and, for
-- a blog-heavy page, the dominant cost that blew past the worker's client-side
-- AbortSignal timeout.
--
-- Split the assembly: the service wrapper now uses a blog-free builder, and gains a
-- server-side statement_timeout so a genuinely slow assembly aborts cleanly instead
-- of orphaning a query on the DB after the client aborts. The editor RPC
-- get_full_page (auth-gated) keeps the full _build_full_page assembly, including
-- blog_posts, unchanged.

BEGIN;

-- 1. Blog-free assembly: byte-identical to _build_full_page
--    (20260601120000_full_page_service_rpc.sql) except blog_posts is a constant
--    '[]' with NO query against the (unbounded, fat-content) blog_posts table.
CREATE OR REPLACE FUNCTION public._build_full_page_no_blog(p_page_id uuid)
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
    'blog_posts', '[]'::jsonb
  )
  FROM pages_v2 p
  LEFT JOIN page_settings ps ON ps.page_id = p.id
  WHERE p.id = p_page_id;
$$;

-- Lock down exactly like _build_full_page: Supabase default privileges grant
-- EXECUTE directly to anon/authenticated on creation, so REVOKE FROM PUBLIC alone
-- is a no-op — name the roles explicitly (see 20260910000001).
REVOKE ALL ON FUNCTION public._build_full_page_no_blog(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._build_full_page_no_blog(uuid) TO service_role;

-- 2. Repoint the service wrapper at the blog-free builder and add a server-side
--    statement_timeout. 85s sits just under the export client's 90s AbortSignal
--    (PAGE_ASSEMBLY_TIMEOUT_MS in generate-export.ts) — the largest of the three
--    service callers; the collab clients abort at 30s. This caps the DB when an
--    assembly is genuinely slow rather than leaving an orphaned query running after
--    the client gives up.
CREATE OR REPLACE FUNCTION public.get_full_page_service(p_page_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '85s'
AS $$
  SELECT public._build_full_page_no_blog(p_page_id);
$$;

-- CREATE OR REPLACE preserves the existing ACL, but re-assert defensively
-- (mirrors 20260910000001_restrict_service_page_rpcs.sql).
REVOKE ALL ON FUNCTION public.get_full_page_service(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_full_page_service(uuid) TO service_role;

COMMIT;
