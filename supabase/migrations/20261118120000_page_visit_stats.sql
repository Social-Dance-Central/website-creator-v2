-- Visitor statistics for published sites (editor: Analytics tab → Visitors).
--
-- Every published site sends a cookieless beacon per page view to the stats service
-- (POST /hit, server/stats: its own Railway service, separate from the editor). It adds
-- the hits up in memory and flushes one batch every few seconds through
-- record_page_visit_stats(), so a busy site costs one write per flush, not one per visitor. Nothing that identifies a visitor
-- is stored: a row is a daily counter for one page, one dimension and one value
-- ("country" / "ES", "path" / "/workshops", "total" / "").
--
--   views     page views (for "referrer" and "source": visits that arrived that way)
--   visitors  distinct visitors that day, counted by the server from a hash of
--             IP + user agent salted with a random key that only lives in memory and
--             changes every day (it is never written anywhere)
--
-- Read: anyone who can open the page in the editor (owner, collaborators, admins).
-- Write: only the service role, through the function below.
BEGIN;

CREATE TABLE public.page_visit_stats (
  page_id uuid NOT NULL REFERENCES public.pages_v2(id) ON DELETE CASCADE,
  day date NOT NULL,
  dimension text NOT NULL CHECK (dimension IN (
    'total', 'path', 'country', 'referrer', 'source', 'device', 'browser', 'os', 'language'
  )),
  value text NOT NULL DEFAULT '' CHECK (char_length(value) <= 200),
  views integer NOT NULL DEFAULT 0 CHECK (views >= 0),
  visitors integer NOT NULL DEFAULT 0 CHECK (visitors >= 0),
  PRIMARY KEY (page_id, day, dimension, value)
);

ALTER TABLE public.page_visit_stats ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Page viewers can read visit stats" ON public.page_visit_stats
  FOR SELECT TO authenticated
  USING (public.current_user_can_access_page(page_id));

REVOKE ALL ON public.page_visit_stats FROM anon, authenticated;
GRANT SELECT ON public.page_visit_stats TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.page_visit_stats TO service_role;

-- Adds one flush of counters. p_rows is a JSON array of
-- { page_id, day, dimension, value, views, visitors }. Rows for a page that does not
-- exist (a beacon can name any id) are dropped instead of failing the whole batch.
CREATE OR REPLACE FUNCTION public.record_page_visit_stats(p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  written integer;
BEGIN
  INSERT INTO public.page_visit_stats AS s (page_id, day, dimension, value, views, visitors)
  SELECT r.page_id, r.day, r.dimension, left(coalesce(r.value, ''), 200),
         greatest(coalesce(r.views, 0), 0), greatest(coalesce(r.visitors, 0), 0)
  FROM jsonb_to_recordset(p_rows) AS r(
    page_id uuid, day date, dimension text, value text, views integer, visitors integer
  )
  WHERE EXISTS (SELECT 1 FROM public.pages_v2 p WHERE p.id = r.page_id)
  ON CONFLICT (page_id, day, dimension, value) DO UPDATE
    SET views = s.views + excluded.views,
        visitors = s.visitors + excluded.visitors;
  GET DIAGNOSTICS written = ROW_COUNT;
  RETURN written;
END;
$$;

REVOKE ALL ON FUNCTION public.record_page_visit_stats(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_page_visit_stats(jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_page_visit_stats(jsonb) TO service_role;

-- The editor's Visitors panel, in one round trip: the daily totals since p_since, the
-- number of visits (first views, counted by the "referrer" rows) and the top 10 values
-- of every dimension. SECURITY INVOKER: row-level security above decides what the
-- caller sees, so a page they cannot open returns empty lists.
CREATE OR REPLACE FUNCTION public.get_page_visit_stats(p_page_id uuid, p_since date)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'days', coalesce((
      SELECT jsonb_agg(jsonb_build_object('day', s.day, 'views', s.views, 'visitors', s.visitors) ORDER BY s.day)
      FROM public.page_visit_stats s
      WHERE s.page_id = p_page_id AND s.day >= p_since AND s.dimension = 'total'
    ), '[]'::jsonb),
    'visits', coalesce((
      SELECT sum(s.views)
      FROM public.page_visit_stats s
      WHERE s.page_id = p_page_id AND s.day >= p_since AND s.dimension = 'referrer'
    ), 0),
    'top', coalesce((
      SELECT jsonb_object_agg(g.dimension, g.items)
      FROM (
        SELECT r.dimension,
               jsonb_agg(jsonb_build_object('value', r.value, 'views', r.views, 'visitors', r.visitors)
                         ORDER BY r.rn) AS items
        FROM (
          SELECT s.dimension, s.value, sum(s.views) AS views, sum(s.visitors) AS visitors,
                 row_number() OVER (
                   PARTITION BY s.dimension ORDER BY sum(s.visitors) DESC, sum(s.views) DESC, s.value
                 ) AS rn
          FROM public.page_visit_stats s
          WHERE s.page_id = p_page_id AND s.day >= p_since AND s.dimension <> 'total'
          GROUP BY s.dimension, s.value
        ) r
        WHERE r.rn <= 10
        GROUP BY r.dimension
      ) g
    ), '{}'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.get_page_visit_stats(uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_page_visit_stats(uuid, date) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_page_visit_stats(uuid, date) TO authenticated, service_role;

COMMIT;
