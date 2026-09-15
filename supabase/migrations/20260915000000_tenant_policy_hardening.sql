-- Defense-in-depth tightening for two policies the app route layer already
-- gates, so a bypass at the route (or a future direct-PostgREST/service caller)
-- doesn't inherit a wider grant than the app itself ever exercises:
--
--   * themes: the app never writes `is_system` rows through the user's own
--     session (system themes are seeded/managed separately), but the existing
--     "Users can manage own themes" policy is FOR ALL with no is_system check,
--     so a caller who somehow got an owner_id match on a system theme could
--     write it. Split into a user policy restricted to non-system rows (WITH
--     CHECK is_system = false) plus a separate admin-only policy for system
--     rows. The themes table is currently dormant (no route reads/writes it
--     yet), so this has no behavioral effect today — it only bounds the blast
--     radius once a themes route ships.
--   * export_jobs: POST /export already calls authorizeOwnership before
--     enqueueing (server/web/routes/export.ts), so page_id is already checked
--     against the caller there. This migration binds the same check into the
--     RLS WITH CHECK itself (via user_can_edit_page, the same helper
--     save_full_page_v2 uses — see 20260911070000_noop_save_shortcircuit.sql)
--     so an export_jobs row can never be inserted/updated for a page the
--     caller cannot edit even if a future write path forgets the route guard.
BEGIN;

DROP POLICY IF EXISTS "Users can manage own themes" ON public.themes;
CREATE POLICY "Users manage own non-system themes" ON public.themes
  FOR ALL TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid() AND is_system = false);
CREATE POLICY "Admins manage system themes" ON public.themes
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users can manage own export jobs" ON public.export_jobs;
CREATE POLICY "Users can manage own export jobs" ON public.export_jobs
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND public.user_can_edit_page(page_id, auth.uid()));

COMMIT;
