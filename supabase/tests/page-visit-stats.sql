-- page_visit_stats (20261118120000): who can read the visitor counters and who can add
-- to them.
--   (a) record_page_visit_stats is service-role only, adds to existing counters and
--       drops rows for a page that does not exist;
--   (b) the page owner reads them (table and get_page_visit_stats), another user sees
--       nothing;
--   (c) authenticated cannot write the table directly.
-- Self-contained (BEGIN/ROLLBACK + RAISE), same conventions as clone-page.sql.
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users(id, email) VALUES
  ('51000000-0000-4000-8000-000000000001', 'stats-owner@example.test'),
  ('51000000-0000-4000-8000-000000000002', 'stats-stranger@example.test');
INSERT INTO public.pages_v2(id, owner_id, slug, status, default_locale, hero_layout, hero_content, nav_mode)
VALUES ('61000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001',
        'stats-page', 'published', 'en', 'centered', '{}', 'menu');

-- (a) service role: two flushes add up; an unknown page is dropped, not an error.
SET LOCAL ROLE service_role;
SELECT public.record_page_visit_stats('[
  {"page_id":"61000000-0000-4000-8000-000000000001","day":"2026-11-18","dimension":"total","value":"","views":3,"visitors":2},
  {"page_id":"61000000-0000-4000-8000-000000000001","day":"2026-11-18","dimension":"country","value":"ES","views":3,"visitors":2},
  {"page_id":"61000000-0000-4000-8000-000000000001","day":"2026-11-18","dimension":"referrer","value":"instagram.com","views":1,"visitors":1},
  {"page_id":"61000000-0000-4000-8000-000000000001","day":"2026-11-18","dimension":"click","value":"instagram.com/bachatabeyond","views":4,"visitors":3},
  {"page_id":"61000000-0000-4000-8000-0000000000ff","day":"2026-11-18","dimension":"total","value":"","views":9,"visitors":9}
]'::jsonb);
SELECT public.record_page_visit_stats('[
  {"page_id":"61000000-0000-4000-8000-000000000001","day":"2026-11-18","dimension":"total","value":"","views":2,"visitors":1}
]'::jsonb);
DO $$
DECLARE v int; u int;
BEGIN
  SELECT views, visitors INTO v, u FROM public.page_visit_stats
   WHERE page_id = '61000000-0000-4000-8000-000000000001' AND dimension = 'total';
  IF v IS DISTINCT FROM 5 OR u IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'record_page_visit_stats should add up flushes: got views=% visitors=%', v, u;
  END IF;
  -- Outbound link taps (20261128180000) are stored as their own dimension.
  IF NOT EXISTS (SELECT 1 FROM public.page_visit_stats
                 WHERE page_id = '61000000-0000-4000-8000-000000000001' AND dimension = 'click'
                   AND value = 'instagram.com/bachatabeyond' AND views = 4 AND visitors = 3) THEN
    RAISE EXCEPTION 'record_page_visit_stats should store link clicks';
  END IF;
  IF EXISTS (SELECT 1 FROM public.page_visit_stats WHERE page_id = '61000000-0000-4000-8000-0000000000ff') THEN
    RAISE EXCEPTION 'record_page_visit_stats stored a row for a page that does not exist';
  END IF;
END $$;
RESET ROLE;

-- (b) owner reads, stranger sees nothing.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '51000000-0000-4000-8000-000000000001';
DO $$
DECLARE stats jsonb;
BEGIN
  IF (SELECT count(*) FROM public.page_visit_stats) <> 4 THEN
    RAISE EXCEPTION 'owner should read the page''s 4 counter rows';
  END IF;
  stats := public.get_page_visit_stats('61000000-0000-4000-8000-000000000001', '2026-11-01');
  IF (stats->'days'->0->>'views')::int <> 5 OR (stats->>'visits')::int <> 1
     OR stats->'top'->'country'->0->>'value' <> 'ES'
     OR stats->'top'->'click'->0->>'value' <> 'instagram.com/bachatabeyond'
     OR (stats->'top'->'click'->0->>'views')::int <> 4 THEN
    RAISE EXCEPTION 'get_page_visit_stats returned an unexpected shape: %', stats;
  END IF;
END $$;

-- (a) authenticated cannot call the writer...
DO $$
BEGIN
  BEGIN
    PERFORM public.record_page_visit_stats('[]'::jsonb);
    RAISE EXCEPTION 'authenticated must not execute record_page_visit_stats';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- (c) ...nor write the table.
  BEGIN
    INSERT INTO public.page_visit_stats(page_id, day, dimension, value, views, visitors)
    VALUES ('61000000-0000-4000-8000-000000000001', '2026-11-18', 'path', '/x', 1, 1);
    RAISE EXCEPTION 'authenticated must not insert into page_visit_stats';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

SET LOCAL request.jwt.claim.sub = '51000000-0000-4000-8000-000000000002';
DO $$
DECLARE stats jsonb;
BEGIN
  IF (SELECT count(*) FROM public.page_visit_stats) <> 0 THEN
    RAISE EXCEPTION 'a stranger must not read another page''s visit stats';
  END IF;
  stats := public.get_page_visit_stats('61000000-0000-4000-8000-000000000001', '2026-11-01');
  IF jsonb_array_length(stats->'days') <> 0 OR (stats->>'visits')::int <> 0 THEN
    RAISE EXCEPTION 'get_page_visit_stats leaked another page''s stats: %', stats;
  END IF;
END $$;
RESET ROLE;

SELECT 'page_visit_stats tests passed';
ROLLBACK;
