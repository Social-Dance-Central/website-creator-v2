-- Festival app backend — schema version 3: explicit table privileges for the app server.
--
-- Supabase stopped granting new public tables to the API roles automatically
-- ("Tables not exposed to Data and GraphQL API automatically": default for new
-- projects from 2026-05-30, enforced on all projects from 2026-10-30). Versions
-- 1 and 2 grant anon/authenticated explicitly but relied on that default for
-- service_role — the key the published app's server.js uses (Railway
-- APP_SUPABASE_SERVICE_KEY) — so on such projects the server got
-- "permission denied" (HTTP 403) on every app table: the health check's schema
-- item, push fan-out, delivery logs and reminder bookkeeping.
--
-- service_role bypasses RLS by design (it is the trusted server), so it gets
-- full DML on the app tables. Idempotent: GRANT on an existing grant is a no-op.

begin;

insert into public.app_schema_version (version) values (3) on conflict (version) do nothing;

grant select, insert, update, delete on
  public.app_schema_version,
  public.app_organizers,
  public.push_subscriptions,
  public.bookmarks,
  public.announcements,
  public.announcement_deliveries,
  public.reminders_sent,
  public.live_scores,
  public.live_scores_meta,
  public.attendees
to service_role;

-- The server may also call the attendee/public RPCs (e.g. future imports).
grant execute on function public.public_profile(text) to service_role;
grant execute on function public.is_app_organizer() to service_role;

commit;
