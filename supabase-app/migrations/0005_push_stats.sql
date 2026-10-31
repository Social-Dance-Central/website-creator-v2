-- Festival app backend — schema version 5: organizer push statistics.
--
-- The editor's Notifications tab shows how many phones are subscribed and how
-- many subscriptions keep failing ("stale": the push service rejected the last
-- two sends, so the app was most likely uninstalled or its data cleared).
-- push_subscriptions is attendee-private under RLS, so organizers cannot count
-- the rows themselves; this SECURITY DEFINER function counts them and answers
-- only organizers (zero rows for anyone else). Idempotent.

begin;

insert into public.app_schema_version (version) values (5) on conflict (version) do nothing;

create or replace function public.organizer_push_stats()
returns table (subscribers bigint, stale bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    (select count(*) from public.push_subscriptions),
    (select count(*) from public.push_subscriptions where failed_count >= 2)
  where public.is_app_organizer();
$$;
revoke all on function public.organizer_push_stats() from public, anon, authenticated;
grant execute on function public.organizer_push_stats() to authenticated, service_role;

commit;
