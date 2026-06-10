-- ─────────────────────────────────────────────────────────────────────────────
-- Column-level lockdown of page_settings.password_hash
--
-- page_settings.password_hash holds the hash protecting a password-gated page.
-- The page-read RPCs (get_full_page / get_full_page_service) already strip it
-- (`to_jsonb(ps.*) - 'password_hash'`), but the table's RLS policy is FOR ALL
-- USING (user_can_access_page(...)), so any owner OR collaborator could read the
-- hash directly with `SELECT password_hash FROM page_settings WHERE ...`.
--
-- Postgres gotcha: a column-level `REVOKE SELECT (password_hash)` is a no-op
-- while a table-level SELECT grant exists (table SELECT covers every column).
-- The supported way to hide one column is to revoke table SELECT and re-grant
-- SELECT on every *other* column. RLS still governs which rows are visible;
-- this governs which columns are.
--
-- Reads that legitimately need the hash go through SECURITY DEFINER functions
-- (which run as the function owner and are unaffected by these grants). No v2
-- client/server code SELECTs or writes password_hash directly, so this is safe.
--
-- Writes (INSERT/UPDATE/DELETE) are intentionally left untouched — only SELECT
-- visibility of the column changes.
--
-- NOTE: if a new column is added to page_settings later, it must be added to the
-- GRANT below or it will be unreadable by anon/authenticated (a safe failure —
-- hidden, never leaked).
-- ─────────────────────────────────────────────────────────────────────────────

REVOKE SELECT ON public.page_settings FROM anon, authenticated;

GRANT SELECT (
  id,
  page_id,
  meta_title,
  meta_description,
  og_image_url,
  favicon_url,
  google_analytics_id,
  custom_domain,
  settings,
  created_at,
  updated_at
) ON public.page_settings TO anon, authenticated;
