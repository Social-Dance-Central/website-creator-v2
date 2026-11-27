-- Festival app backend — schema version 21: three kinds of festival team member (admin,
-- door, score) and points scored by scanning wristbands in the rooms.
--
-- 1. Roles. `app_organizers.role` is `admin` (everything), `door` (what schema 16 called
--    `staff`: the entrance — scan, read people, attach or replace a wristband; every
--    `staff` row becomes `door`) or `score` (only the points scanner: no list, no
--    entrance). `is_app_staff()` (the entrance's reads and `assign_wristband()`) is admin
--    or door; `is_app_scorer()` (the points scanner) is admin or score. `set_organizer()`
--    takes the three roles; `staff` still means `door` for apps published before this.
-- 2. Points for a class. `points_settings.class_points` (one row, set by admins with
--    `set_class_points()`) is what one scan in a class gives. `score_class()` scans a
--    wristband (or a desk code) into a class of the published schedule, which the phone
--    names (`p_session_ref` = `<schedule section id>/<session id>`, the room, the title
--    and its start and end): a person scores once per class, and never in two rooms at
--    the same time (a class whose time overlaps one they already scored in, elsewhere).
-- 3. Special events (battles). `points_events` (a name and the points it gives, admins
--    manage them with `save_points_event()` / `remove_points_event()`; an event that
--    gave points is kept). `score_event()` (admins only) gives a person an event's points
--    once.
-- 4. Every scored award is a `points_awards` row (`kind` `class` or `event`, next to the
--    `manual` awards admins give by hand) with the phone's `client_ref`, so a scan sent
--    twice counts once, and undoing it (deleting the award) lets the person score again.
--    The answer is a status, never an error, so a queued scan always gets one:
--    `scored`, `already` (this class or event), `busy` (another room at that time, with
--    which), `unknown` (no one wears that code) or `blocked` (a lost or damaged band).
-- 5. `score_setup()` tells the scanner the points per class and, to admins, the events.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (21) on conflict (version) do nothing;

-- ── 1. Admin, door, score ───────────────────────────────────────────────────
-- Only (re-)apply this era's constraint while the project is not yet beyond schema 21: a
-- re-run on a later project (schema 29 `door_score`) would re-validate the rows against this
-- narrower set and fail. A later migration owns the current constraint.
do $$
begin
  if not exists (select 1 from public.app_schema_version where version > 21) then
    alter table public.app_organizers drop constraint if exists app_organizers_role_check;
    update public.app_organizers set role = 'door' where role = 'staff';
    alter table public.app_organizers add constraint app_organizers_role_check check (role in ('admin', 'door', 'score'));
  end if;
end
$$;

-- The entrance: admin or door.
create or replace function public.is_app_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.app_organizer_role() in ('admin', 'door'), false);
$$;
revoke all on function public.is_app_staff() from public, anon, authenticated;
grant execute on function public.is_app_staff() to authenticated, service_role;

-- The points scanner: admin or score.
create or replace function public.is_app_scorer()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.app_organizer_role() in ('admin', 'score'), false);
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
  if r is null or r not in ('admin', 'door', 'score') then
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

-- ── 2. Points per class ─────────────────────────────────────────────────────
create table if not exists public.points_settings (
  id boolean primary key default true check (id),
  class_points int not null default 10 check (class_points between 1 and 1000)
);
insert into public.points_settings (id) values (true) on conflict (id) do nothing;
alter table public.points_settings enable row level security;
revoke all on public.points_settings from anon, authenticated;
grant select, insert, update, delete on public.points_settings to service_role;

create or replace function public.set_class_points(p_points int)
returns int
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_points is null or p_points not between 1 and 1000 then
    raise exception 'bad_points' using errcode = '22023';
  end if;
  insert into public.points_settings (id, class_points) values (true, p_points)
  on conflict (id) do update set class_points = excluded.class_points;
  return p_points;
end;
$$;
revoke all on function public.set_class_points(int) from public, anon, authenticated;
grant execute on function public.set_class_points(int) to authenticated;

-- ── 3. Special events ───────────────────────────────────────────────────────
create table if not exists public.points_events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  points int not null check (points between 1 and 1000),
  created_at timestamptz not null default now()
);
create unique index if not exists points_events_name_key on public.points_events (lower(name));
alter table public.points_events enable row level security;
revoke all on public.points_events from anon, authenticated;
grant select, insert, update, delete on public.points_events to service_role;

-- Add (p_id null) or change an event; returns it.
create or replace function public.save_points_event(p_id uuid, p_name text, p_points int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := left(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 60);
  saved public.points_events;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if v_name is null then
    raise exception 'bad_name' using errcode = '22023';
  end if;
  if p_points is null or p_points not between 1 and 1000 then
    raise exception 'bad_points' using errcode = '22023';
  end if;
  if exists (select 1 from public.points_events where lower(name) = lower(v_name) and id is distinct from p_id) then
    raise exception 'event_exists' using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.points_events (name, points) values (v_name, p_points) returning * into saved;
  else
    update public.points_events set name = v_name, points = p_points where id = p_id returning * into saved;
    if not found then
      raise exception 'event_gone' using errcode = '22023';
    end if;
  end if;
  return jsonb_build_object('id', saved.id, 'name', saved.name, 'points', saved.points);
end;
$$;
revoke all on function public.save_points_event(uuid, text, int) from public, anon, authenticated;
grant execute on function public.save_points_event(uuid, text, int) to authenticated;

-- ── 4. Scored awards ────────────────────────────────────────────────────────
alter table public.points_awards add column if not exists kind text not null default 'manual';
alter table public.points_awards add column if not exists session_ref text;
alter table public.points_awards add column if not exists room text;
alter table public.points_awards add column if not exists slot_start timestamptz;
alter table public.points_awards add column if not exists slot_end timestamptz;
alter table public.points_awards add column if not exists event_id uuid references public.points_events (id) on delete restrict;
alter table public.points_awards drop constraint if exists points_awards_kind_check;
alter table public.points_awards add constraint points_awards_kind_check check (
  (kind = 'manual' and session_ref is null and event_id is null)
  or (kind = 'class' and session_ref is not null and room is not null and slot_end > slot_start and event_id is null)
  or (kind = 'event' and event_id is not null and session_ref is null)
);
create unique index if not exists points_awards_class_once on public.points_awards (attendee_id, session_ref) where kind = 'class';
create unique index if not exists points_awards_event_once on public.points_awards (attendee_id, event_id) where kind = 'event';

-- Remove an event that gave no points yet.
create or replace function public.remove_points_event(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if exists (select 1 from public.points_awards where event_id = p_id) then
    raise exception 'event_has_points' using errcode = '23503';
  end if;
  delete from public.points_events where id = p_id;
end;
$$;
revoke all on function public.remove_points_event(uuid) from public, anon, authenticated;
grant execute on function public.remove_points_event(uuid) to authenticated;

-- The person a scanned code stands for (their id), locked until the scan is saved: an
-- 8-character wristband, else a 7-character desk code. Null for no one.
create or replace function public.app_scan_attendee(p_code text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  code text := upper(btrim(coalesce(p_code, '')));
  found_id uuid;
begin
  if code ~ '^[0-9A-HJKMNP-TV-Z]{8}$' then
    select id into found_id from public.attendees where wristband_id = code for update;
  elsif code ~ '^[0-9A-HJKMNP-TV-Z]{7}$' then
    select id into found_id from public.attendees where ref = code for update;
  end if;
  return found_id;
end;
$$;
revoke all on function public.app_scan_attendee(text) from public, anon, authenticated;

-- A code no one wears: `blocked` for a band reported lost or damaged, else `unknown`.
create or replace function public.app_score_nobody(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('status', case
    when exists (select 1 from public.wristband_blocks where wristband_id = upper(btrim(coalesce(p_code, '')))) then 'blocked'
    else 'unknown' end);
$$;
revoke all on function public.app_score_nobody(text) from public, anon, authenticated;

-- A scan's answer: the status and the person (their festival name, team, the points this
-- scan gave and their total).
create or replace function public.app_score_answer(p_status text, p_person public.attendees, p_points int, p_extra jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'status', p_status,
    'name', coalesce(p_person.public_name, p_person.name),
    'team', p_person.team,
    'points', p_points,
    'total', (select coalesce(sum(w.points), 0)::int from public.points_awards w where w.attendee_id = p_person.id)
  ) || coalesce(p_extra, '{}'::jsonb);
$$;
revoke all on function public.app_score_answer(text, public.attendees, int, jsonb) from public, anon, authenticated;

-- One scan in a class (admin or score).
create or replace function public.score_class(
  p_code text,
  p_session_ref text,
  p_room text,
  p_title text,
  p_start timestamptz,
  p_end timestamptz,
  p_client_ref uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_room text := left(nullif(btrim(regexp_replace(coalesce(p_room, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 60);
  v_title text := left(nullif(btrim(regexp_replace(coalesce(p_title, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 80);
  v_id uuid;
  found_person public.attendees;
  prior public.points_awards;
  v_points int;
begin
  if not public.is_app_scorer() then
    raise exception 'scorers only' using errcode = '42501';
  end if;
  if p_session_ref is null or p_session_ref !~ '^[A-Za-z0-9_.:-]{1,100}/[A-Za-z0-9_.:-]{1,99}$' or v_room is null
     or p_start is null or p_end is null or p_end <= p_start or p_end - p_start > interval '24 hours' then
    raise exception 'bad_class' using errcode = '22023';
  end if;
  v_id := public.app_scan_attendee(p_code);
  select * into found_person from public.attendees where id = v_id;
  if not found then
    return public.app_score_nobody(p_code);
  end if;
  -- The same scan sent again (an answer lost on the way): the award it saved.
  if p_client_ref is not null then
    select * into prior from public.points_awards where client_ref = p_client_ref;
    if found then
      return public.app_score_answer('scored', found_person, prior.points);
    end if;
  end if;
  if exists (select 1 from public.points_awards where attendee_id = found_person.id and kind = 'class' and session_ref = p_session_ref) then
    return public.app_score_answer('already', found_person, 0);
  end if;
  select * into prior from public.points_awards
  where attendee_id = found_person.id and kind = 'class' and slot_start < p_end and slot_end > p_start
  order by created_at
  limit 1;
  if found then
    return public.app_score_answer('busy', found_person, 0, jsonb_build_object('room', prior.room, 'reason', prior.reason));
  end if;
  select class_points into v_points from public.points_settings where id;
  v_points := coalesce(v_points, 10);
  insert into public.points_awards (attendee_id, points, reason, client_ref, kind, session_ref, room, slot_start, slot_end)
  values (found_person.id, v_points, left(v_room || coalesce(' · ' || v_title, ''), 120), p_client_ref, 'class', p_session_ref, v_room, p_start, p_end);
  return public.app_score_answer('scored', found_person, v_points);
end;
$$;
revoke all on function public.score_class(text, text, text, text, timestamptz, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.score_class(text, text, text, text, timestamptz, timestamptz, uuid) to authenticated;

-- One scan at a special event (admins only).
create or replace function public.score_event(p_code text, p_event_id uuid, p_client_ref uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  ev public.points_events;
  v_id uuid;
  found_person public.attendees;
  prior public.points_awards;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  select * into ev from public.points_events where id = p_event_id;
  if not found then
    raise exception 'event_gone' using errcode = '22023';
  end if;
  v_id := public.app_scan_attendee(p_code);
  select * into found_person from public.attendees where id = v_id;
  if not found then
    return public.app_score_nobody(p_code);
  end if;
  if p_client_ref is not null then
    select * into prior from public.points_awards where client_ref = p_client_ref;
    if found then
      return public.app_score_answer('scored', found_person, prior.points);
    end if;
  end if;
  if exists (select 1 from public.points_awards where attendee_id = found_person.id and kind = 'event' and event_id = ev.id) then
    return public.app_score_answer('already', found_person, 0);
  end if;
  insert into public.points_awards (attendee_id, points, reason, client_ref, kind, event_id)
  values (found_person.id, ev.points, ev.name, p_client_ref, 'event', ev.id);
  return public.app_score_answer('scored', found_person, ev.points);
end;
$$;
revoke all on function public.score_event(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.score_event(text, uuid, uuid) to authenticated;

-- ── 5. What the scanner needs ───────────────────────────────────────────────
create or replace function public.score_setup()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_scorer() then
    raise exception 'scorers only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'class_points', coalesce((select class_points from public.points_settings where id), 10),
    'events', case when public.is_app_organizer() then coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'points', e.points) order by e.created_at, e.name)
      from public.points_events e), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;
revoke all on function public.score_setup() from public, anon, authenticated;
grant execute on function public.score_setup() to authenticated;

commit;
