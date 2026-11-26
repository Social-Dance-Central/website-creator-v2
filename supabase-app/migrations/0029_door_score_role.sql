-- Festival app backend — schema version 29: a team member can run the door AND the points
-- scanner (`door_score`), without being an admin.
--
-- `app_organizers.role` gains `door_score`: everything `door` can (the entrance's reads,
-- `assign_wristband()`) plus everything `score` can (the points scanner). It is never an
-- admin: `is_app_organizer()` stays admin-only, so it cannot delete, edit, give points by
-- hand, import, publish, send announcements, run special events or manage the team.
-- `is_app_staff()` (the entrance) and `is_app_scorer()` (the points scanner) both accept it;
-- `set_organizer()` takes it.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (29) on conflict (version) do nothing;

alter table public.app_organizers drop constraint if exists app_organizers_role_check;
alter table public.app_organizers add constraint app_organizers_role_check check (role in ('admin', 'door', 'score', 'door_score'));

-- The entrance: admin, door or door + score.
create or replace function public.is_app_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.app_organizer_role() in ('admin', 'door', 'door_score'), false);
$$;
revoke all on function public.is_app_staff() from public, anon, authenticated;
grant execute on function public.is_app_staff() to authenticated, service_role;

-- The points scanner: admin, score or door + score.
create or replace function public.is_app_scorer()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.app_organizer_role() in ('admin', 'score', 'door_score'), false);
$$;
revoke all on function public.is_app_scorer() from public, anon, authenticated;
grant execute on function public.is_app_scorer() to authenticated, service_role;

-- Add a team member or change their role; the last admin is never demoted.
create or replace function public.set_organizer(p_email text, p_role text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  e text := public.app_clean_email(p_email);
  r text := case when p_role = 'staff' then 'door' else p_role end;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if e is null then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  if r is null or r not in ('admin', 'door', 'score', 'door_score') then
    raise exception 'bad_role' using errcode = '22023';
  end if;
  -- Serialize team changes: two admins demoting each other at once must not leave none.
  lock table public.app_organizers in share row exclusive mode;
  if r <> 'admin'
     and exists (select 1 from public.app_organizers where email = e and role = 'admin')
     and (select count(*) from public.app_organizers where role = 'admin') <= 1 then
    raise exception 'last_admin' using errcode = '23514';
  end if;
  insert into public.app_organizers (email, role) values (e, r)
  on conflict (email) do update set role = excluded.role;
end;
$$;
revoke all on function public.set_organizer(text, text) from public, anon, authenticated;
grant execute on function public.set_organizer(text, text) to authenticated;

commit;
