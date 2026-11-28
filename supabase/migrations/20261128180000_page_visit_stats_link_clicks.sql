-- Visitor stats: count taps on links that leave a published site (dimension "click").
--
-- The published site's stats script (VISIT_STATS_JS, server/worker/templates/scaffold.ts)
-- now also reports a tap on an outbound link — e.g. a quiz's "Open @bachatabeyond on
-- Instagram" button — and the stats service (server/stats) stores it as a "click" row:
-- value = the destination's host + path ("instagram.com/bachatabeyond"), views = taps,
-- visitors = distinct people that day. A click is not a page view, so the "total" and
-- "path" rows do not move. get_page_visit_stats already returns the top values of every
-- dimension except "total", so the editor's Visitors panel reads clicks with no change.
BEGIN;

ALTER TABLE public.page_visit_stats DROP CONSTRAINT IF EXISTS page_visit_stats_dimension_check;
ALTER TABLE public.page_visit_stats ADD CONSTRAINT page_visit_stats_dimension_check CHECK (dimension IN (
  'total', 'path', 'country', 'referrer', 'source', 'device', 'browser', 'os', 'language', 'click'
));

COMMIT;
