-- Festival app backend — schema version 16: attendees run their own public profile,
-- personal points, and two kinds of festival team member (admins and staff).
--
-- The wristband's QR code opens the wearer's public profile (`public_profile()`, schema 2),
-- private by default since schema 6 ("making a profile public will be the attendee's own
-- choice once attendees can sign in"). With accounts (schemas 11–14) that choice is here:
--
-- 1. `attendees.public_name`: the name the profile shows (1–60 characters); unset = the
--    ticket name. The desk keeps `name` (the ticket holder, checked against an ID).
-- 2. `update_my_profile(p_public, p_name, p_instagram)`: the signed-in account's person
--    switches the profile on or off and sets the public name and Instagram (a handle, an
--    @handle or a profile link; empty clears it). Only a code-verified account session
--    linked to a person (`no_pass` otherwise); organizers still cannot publish anyone.
--    Returns the pass, as `my_festival_pass()` does.
-- 3. The pass carries profile_public, public_name and instagram, so the app shows the
--    switch and a preview.
-- 4. `public_profile()` returns the public name (else the ticket name); its columns stay
--    (servers published before schema 16 read them). `public_profile_card(id)` returns
--    everything the branded page shows as one object, the team included.
-- 5. Personal points (next to the team scoreboard): `points_awards` keeps every award
--    (±1–1000 points, an optional reason, who and when), so a mistake is undone by deleting
--    that award. Organizers award with `award_points()` and read / delete awards; the
--    person's total reaches only their own pass (`points`), never the public profile.
-- 6. Admins and staff. `app_organizers.role` is `admin` (everything, as every organizer
--    could before; every existing row) or `staff` (the entrance: scan, read people,
--    tickets, codes, blocks and band history, attach or replace a wristband — never
--    delete, edit, give points, import, publish, send announcements or manage the team).
--    `is_app_organizer()` now means an ADMIN, so every write policy and organizer
--    function stays admin-only as written; `is_app_staff()` (admin or staff) opens the
--    reads above and `assign_wristband()`. Admins manage the team with
--    `organizer_team()`, `set_organizer(email, role)` and `remove_organizer(email)` (the
--    last admin can never be removed or demoted); `my_organizer_role()` tells the app
--    which screens to show.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (16) on conflict (version) do nothing;

-- ── 1. The public name ──────────────────────────────────────────────────────
alter table public.attendees add column if not exists public_name text;
alter table public.attendees drop constraint if exists attendees_public_name_check;
alter table public.attendees add constraint attendees_public_name_check check (public_name is null or char_length(public_name) between 1 and 60);

-- ── 5. Personal points (table first: the pass below sums it) ─────────────────
create table if not exists public.points_awards (
  id bigint generated always as identity primary key,
  attendee_id uuid not null references public.attendees (id) on delete cascade,
  points int not null check (points between -1000 and 1000 and points <> 0),
  reason text check (reason is null or char_length(reason) between 1 and 120),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists points_awards_attendee_idx on public.points_awards (attendee_id, created_at);
alter table public.points_awards enable row level security;
revoke all on public.points_awards from anon, authenticated;
grant select, delete on public.points_awards to authenticated;
grant select, insert, update, delete on public.points_awards to service_role;
drop policy if exists points_awards_organizer_select on public.points_awards;
create policy points_awards_organizer_select on public.points_awards
  for select to authenticated using ((select public.is_app_organizer()));
drop policy if exists points_awards_organizer_delete on public.points_awards;
create policy points_awards_organizer_delete on public.points_awards
  for delete to authenticated using ((select public.is_app_organizer()));

-- An award; returns the person's new total.
create or replace function public.award_points(p_attendee_id uuid, p_points int, p_reason text default null)
returns int
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text := left(nullif(btrim(regexp_replace(coalesce(p_reason, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 120);
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_points is null or p_points = 0 or p_points not between -1000 and 1000 then
    raise exception 'bad_points' using errcode = '22023';
  end if;
  if not exists (select 1 from public.attendees where id = p_attendee_id) then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  insert into public.points_awards (attendee_id, points, reason) values (p_attendee_id, p_points, v_reason);
  return (select coalesce(sum(points), 0)::int from public.points_awards where attendee_id = p_attendee_id);
end;
$$;
revoke all on function public.award_points(uuid, int, text) from public, anon, authenticated;
grant execute on function public.award_points(uuid, int, text) to authenticated;

-- ── 2. The attendee's own profile ───────────────────────────────────────────
create or replace function public.update_my_profile(p_public boolean default null, p_name text default null, p_instagram text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  mine uuid;
  v_name text := left(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 60);
  v_instagram text := btrim(coalesce(p_instagram, ''));
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  select id into mine from public.attendees where user_id = uid;
  if mine is null then
    raise exception 'no_pass' using errcode = '22023';
  end if;
  -- A profile link or an @handle becomes the handle.
  v_instagram := coalesce(substring(v_instagram from 'instagram\.com/([A-Za-z0-9._]{1,30})'), v_instagram);
  v_instagram := regexp_replace(v_instagram, '^@', '');
  if v_instagram = '' then
    v_instagram := null;
  elsif v_instagram !~ '^[A-Za-z0-9._]{1,30}$' then
    raise exception 'bad_instagram' using errcode = '22023';
  end if;
  update public.attendees set
    profile_public = coalesce(p_public, profile_public),
    public_name = v_name,
    instagram = v_instagram
  where id = mine;
  return public.app_pass_response(uid, false);
end;
$$;
revoke all on function public.update_my_profile(boolean, text, text) from public, anon, authenticated;
grant execute on function public.update_my_profile(boolean, text, text) to authenticated;

-- ── 3. The pass shows the profile ───────────────────────────────────────────
create or replace function public.app_pass_response(p_user uuid, p_new_link boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'pass', (
      select jsonb_build_object(
        'attendee_id', a.id,
        'ref', a.ref,
        'name', a.name,
        'kind', a.kind,
        'team', a.team,
        'profile_public', a.profile_public,
        'public_name', a.public_name,
        'instagram', a.instagram,
        'points', (select coalesce(sum(w.points), 0)::int from public.points_awards w where w.attendee_id = a.id),
        'wristband_id', a.wristband_id,
        'checked_in_at', a.checked_in_at,
        'link_method', a.link_method,
        'linked_at', a.linked_at,
        'tickets', coalesce((
          select jsonb_agg(jsonb_build_object('source', t.source, 'external_id', t.external_id, 'ticket_type', t.ticket_type, 'pass_kind', t.pass_kind, 'status', t.status)
                           order by t.status, t.created_at)
          from public.tickets t where t.attendee_id = a.id), '[]'::jsonb)
      )
      from public.attendees a where a.user_id = p_user
    ),
    'new_link', p_new_link,
    'candidates', case when exists (select 1 from public.attendees where user_id = p_user) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'attendee_id', a.id,
        'name', a.name,
        'ticket_types', coalesce((select jsonb_agg(t.ticket_type order by t.created_at) from public.tickets t
                                  where t.attendee_id = a.id and t.status = 'valid' and t.ticket_type is not null), '[]'::jsonb)
      ) order by a.name, a.id)
      from public.attendees a
      where a.id in (select c from public.app_link_candidates(p_user) c)), '[]'::jsonb) end
  );
$$;
revoke all on function public.app_pass_response(uuid, boolean) from public, anon, authenticated;

-- ── 4. The public page: public name and team ────────────────────────────────
-- Same columns as schema 2 (a re-run of 0002 re-creates this signature; CREATE OR REPLACE
-- cannot change result columns), now with the public name.
create or replace function public.public_profile(p_wristband_id text)
returns table (name text, photo_url text, bio text, instagram text, website text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(a.public_name, a.name), a.photo_url, a.bio, a.instagram, a.website
  from public.attendees a
  where a.wristband_id = upper(p_wristband_id)
    and a.profile_public;
$$;
revoke all on function public.public_profile(text) from public, anon, authenticated;
grant execute on function public.public_profile(text) to anon, authenticated, service_role;

-- Everything the branded page shows, team included; null for a private or unknown band.
create or replace function public.public_profile_card(p_wristband_id text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'name', coalesce(a.public_name, a.name),
    'photo_url', a.photo_url,
    'bio', a.bio,
    'instagram', a.instagram,
    'website', a.website,
    'team', a.team
  )
  from public.attendees a
  where a.wristband_id = upper(p_wristband_id)
    and a.profile_public;
$$;
revoke all on function public.public_profile_card(text) from public, anon, authenticated;
grant execute on function public.public_profile_card(text) to anon, authenticated, service_role;

-- ── 6. Admins and staff ─────────────────────────────────────────────────────
alter table public.app_organizers add column if not exists role text not null default 'admin';
-- Re-adding the constraint re-validates every row against this era's roles, so a re-run on
-- a project already past this version (e.g. a schema-29 `door_score` member) would fail. A
-- later migration owns the current constraint, so only (re-)apply this one while the project
-- is not yet beyond schema 16. Schema 21 renames staff to door and adds score; this set still
-- accepts them for a first upgrade through here.
do $$
begin
  if not exists (select 1 from public.app_schema_version where version > 16) then
    alter table public.app_organizers drop constraint if exists app_organizers_role_check;
    alter table public.app_organizers add constraint app_organizers_role_check check (role in ('admin', 'staff', 'door', 'score'));
  end if;
end
$$;

-- A team member's role for this session: listed, confirmed, non-anonymous, signed in with
-- an emailed code (schema 8's rules), else null.
create or replace function public.app_organizer_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.role
  from auth.users u
  join public.app_organizers o on o.email = lower(u.email)
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
    and coalesce(u.is_anonymous, false) = false
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb;
$$;
revoke all on function public.app_organizer_role() from public, anon, authenticated;

-- An ADMIN (from schema 16 on; every organizer before it was one).
create or replace function public.is_app_organizer()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.app_organizer_role() = 'admin', false);
$$;
revoke all on function public.is_app_organizer() from public, anon, authenticated;
grant execute on function public.is_app_organizer() to authenticated, service_role;

-- Admin or staff.
create or replace function public.is_app_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.app_organizer_role() is not null;
$$;
revoke all on function public.is_app_staff() from public, anon, authenticated;
grant execute on function public.is_app_staff() to authenticated, service_role;

create or replace function public.my_organizer_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.app_organizer_role();
$$;
revoke all on function public.my_organizer_role() from public, anon, authenticated;
grant execute on function public.my_organizer_role() to authenticated;

-- What staff read (the entrance and the list); writes stay with the admin policies.
drop policy if exists attendees_organizer_select on public.attendees;
create policy attendees_organizer_select on public.attendees
  for select to authenticated using ((select public.is_app_staff()));
drop policy if exists tickets_organizer_select on public.tickets;
create policy tickets_organizer_select on public.tickets
  for select to authenticated using ((select public.is_app_staff()));
drop policy if exists wristband_codes_organizer_select on public.wristband_codes;
create policy wristband_codes_organizer_select on public.wristband_codes
  for select to authenticated using ((select public.is_app_staff()));
drop policy if exists wristband_blocks_organizer_select on public.wristband_blocks;
create policy wristband_blocks_organizer_select on public.wristband_blocks
  for select to authenticated using ((select public.is_app_staff()));
drop policy if exists wristband_events_organizer_select on public.wristband_events;
create policy wristband_events_organizer_select on public.wristband_events
  for select to authenticated using ((select public.is_app_staff()));

-- The entrance attaches and replaces bands: staff too.
create or replace function public.assign_wristband(p_attendee_id uuid, p_wristband_id text, p_replace_reason text default null, p_move boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  band text := upper(btrim(coalesce(p_wristband_id, '')));
  person public.attendees;
  holder public.attendees;
  why text := coalesce(p_replace_reason, 'swap');
begin
  if not public.is_app_staff() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if band !~ '^[0-9A-HJKMNP-TV-Z]{8}$' then
    raise exception 'bad_wristband' using errcode = '22023';
  end if;
  if why not in ('lost', 'damaged', 'swap') then
    raise exception 'bad_reason' using errcode = '22023';
  end if;
  select * into person from public.attendees where id = p_attendee_id for update;
  if not found then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  if person.wristband_id = band then
    return public.app_attendee_json(p_attendee_id);
  end if;
  if exists (select 1 from public.wristband_blocks where wristband_id = band) then
    raise exception 'wristband_blocked' using errcode = '23514',
      detail = (select reason from public.wristband_blocks where wristband_id = band);
  end if;
  select * into holder from public.attendees where wristband_id = band for update;
  if found then
    if not coalesce(p_move, false) then
      raise exception 'wristband_taken' using errcode = '23505', detail = holder.name;
    end if;
    perform set_config('app.wristband_reason', 'mistake', true);
    update public.attendees set wristband_id = null where id = holder.id;
  end if;
  if person.wristband_id is not null and why in ('lost', 'damaged') then
    insert into public.wristband_blocks (wristband_id, reason, attendee_name)
    values (person.wristband_id, why, person.name)
    on conflict (wristband_id) do update set reason = excluded.reason;
  end if;
  perform set_config('app.wristband_reason', case when person.wristband_id is null then '' else why end, true);
  update public.attendees set wristband_id = band where id = p_attendee_id;
  perform set_config('app.wristband_reason', '', true);
  return public.app_attendee_json(p_attendee_id);
end;
$$;
revoke all on function public.assign_wristband(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.assign_wristband(uuid, text, text, boolean) to authenticated;

-- The team, for admins.
create or replace function public.organizer_team()
returns table (email text, role text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  return query select o.email, o.role from public.app_organizers o order by o.role, o.email;
end;
$$;
revoke all on function public.organizer_team() from public, anon, authenticated;
grant execute on function public.organizer_team() to authenticated;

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
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if e is null then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  if p_role is null or p_role not in ('admin', 'staff') then
    raise exception 'bad_role' using errcode = '22023';
  end if;
  -- Serialize team changes: two admins demoting each other at once must not leave none.
  lock table public.app_organizers in share row exclusive mode;
  if p_role = 'staff'
     and exists (select 1 from public.app_organizers where email = e and role = 'admin')
     and (select count(*) from public.app_organizers where role = 'admin') <= 1 then
    raise exception 'last_admin' using errcode = '23514';
  end if;
  insert into public.app_organizers (email, role) values (e, p_role)
  on conflict (email) do update set role = excluded.role;
end;
$$;
revoke all on function public.set_organizer(text, text) from public, anon, authenticated;
grant execute on function public.set_organizer(text, text) to authenticated;

create or replace function public.remove_organizer(p_email text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  e text := public.app_clean_email(p_email);
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  lock table public.app_organizers in share row exclusive mode;
  if exists (select 1 from public.app_organizers where email = e and role = 'admin')
     and (select count(*) from public.app_organizers where role = 'admin') <= 1 then
    raise exception 'last_admin' using errcode = '23514';
  end if;
  delete from public.app_organizers where email = e;
end;
$$;
revoke all on function public.remove_organizer(text) from public, anon, authenticated;
grant execute on function public.remove_organizer(text) to authenticated;

commit;
