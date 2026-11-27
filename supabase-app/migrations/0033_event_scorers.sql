-- Festival app backend — schema version 33: a special event can let the score team give its points.
--
-- Special events (schema 21, `points_events`) were scored by admins only: `score_event()` was
-- gated on `is_app_organizer()`, and `score_setup()` returned the event list to admins alone, so
-- a `score`/`door_score` team member never saw a special event. A battle wants the same hands on
-- it as a class — anyone with the points scanner. `points_events.score_allowed` now lets a
-- `is_app_scorer()` member (admin, score or door + score) give THAT event's points too; an event
-- without the flag stays admin-only. Existing events keep the old behaviour (the flag defaults
-- false).
--
-- `save_points_event()` grows a 5th argument (`p_score_allowed`); the schema-28 4-argument version
-- is dropped. `score_event()` accepts a scorer when the event is `score_allowed`, still refusing a
-- plain scorer the other events (and, like an admin, never revealing a missing event to them).
-- `score_setup()` returns every event to an admin and only the score-allowed ones to a scorer,
-- each carrying its `score_allowed` flag.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (33) on conflict (version) do nothing;

-- ── 1. The flag on the event ────────────────────────────────────────────────
alter table public.points_events add column if not exists score_allowed boolean not null default false;

-- ── 2. Save an event with its score-allowed flag ────────────────────────────
-- The signature grows a 5th argument, so drop the schema-28 function first.
drop function if exists public.save_points_event(uuid, text, int, boolean);
create or replace function public.save_points_event(p_id uuid, p_name text, p_points int, p_repeatable boolean default false, p_score_allowed boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := left(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 60);
  v_repeatable boolean := coalesce(p_repeatable, false);
  v_score_allowed boolean := coalesce(p_score_allowed, false);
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
    insert into public.points_events (name, points, repeatable, score_allowed) values (v_name, p_points, v_repeatable, v_score_allowed) returning * into saved;
  else
    update public.points_events set name = v_name, points = p_points, repeatable = v_repeatable, score_allowed = v_score_allowed where id = p_id returning * into saved;
    if not found then
      raise exception 'event_gone' using errcode = '22023';
    end if;
  end if;
  return jsonb_build_object('id', saved.id, 'name', saved.name, 'points', saved.points, 'repeatable', saved.repeatable, 'score_allowed', saved.score_allowed);
end;
$$;
revoke all on function public.save_points_event(uuid, text, int, boolean, boolean) from public, anon, authenticated;
grant execute on function public.save_points_event(uuid, text, int, boolean, boolean) to authenticated;

-- ── 3. Scanning a score-allowed event: a scorer may give its points ─────────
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
  if not public.is_app_scorer() then
    raise exception 'scorers only' using errcode = '42501';
  end if;
  select * into ev from public.points_events where id = p_event_id;
  -- An admin gives any event; a score-role member only one marked score_allowed. A missing
  -- event looks the same as a forbidden one to a non-admin, so a scorer learns nothing.
  if not public.is_app_organizer() and (not found or not ev.score_allowed) then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if not found then
    raise exception 'event_gone' using errcode = '22023';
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
  -- A once-only event gives its points a person once; a repeatable one, every scan.
  if not ev.repeatable
     and exists (select 1 from public.points_awards where attendee_id = found_person.id and kind = 'event' and event_id = ev.id) then
    return public.app_score_answer('already', found_person, 0);
  end if;
  insert into public.points_awards (attendee_id, points, reason, client_ref, kind, event_id, event_repeatable)
  values (found_person.id, ev.points, ev.name, p_client_ref, 'event', ev.id, ev.repeatable);
  return public.app_score_answer('scored', found_person, ev.points);
end;
$$;
revoke all on function public.score_event(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.score_event(text, uuid, uuid) to authenticated;

-- ── 4. The scanner setup carries each event's score-allowed flag ────────────
-- An admin sees every event; a score-role member only the score-allowed ones.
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
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'points', e.points, 'repeatable', e.repeatable, 'score_allowed', e.score_allowed) order by e.created_at, e.name)
      from public.points_events e
      where public.is_app_organizer() or e.score_allowed), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.score_setup() from public, anon, authenticated;
grant execute on function public.score_setup() to authenticated;

commit;
