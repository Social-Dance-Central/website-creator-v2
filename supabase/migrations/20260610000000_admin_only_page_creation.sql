-- Restrict page creation to admins.
--
-- Replaces the open owner-insert policy (from 20260419000000_greenfield_schema.sql)
-- so that only users with the 'admin' app_role may INSERT into pages_v2. This is the
-- server-side half of the "non-admins cannot create new webpages" change; the editor
-- UI also hides the "New Page" button for non-admins.
--
-- APPLY MANUALLY (supabase db push or the SQL editor) — migrations do NOT auto-apply
-- on deploy. Depends on public.is_admin() defined in 20260602000000_admin_role_layer.sql.

DROP POLICY IF EXISTS "Users can insert own pages" ON public.pages_v2;

CREATE POLICY "Admins can insert pages" ON public.pages_v2
  FOR INSERT WITH CHECK (
    auth.uid() = owner_id
    AND (
      public.is_admin()
      -- Bootstrap emails: admin is granted by the maybe_assign_initial_admin
      -- AFTER-INSERT trigger (20260602000000_admin_role_layer.sql), so these users
      -- must be allowed to create their FIRST page before they hold the admin role
      -- (otherwise: chicken-and-egg). Mirrors the email list in that migration.
      OR (SELECT email FROM auth.users WHERE id = auth.uid())
           IN ('rodrigo@rodrigomompo.com', 'rodrigo@cside.dev')
    )
  );
