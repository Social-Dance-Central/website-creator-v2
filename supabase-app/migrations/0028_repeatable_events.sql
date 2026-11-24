-- Festival app backend — schema version 28: a special event can be repeatable.
--
-- Special events (schema 21, `points_events`) gave their points to a person once. Some
-- events happen more than once for the same person over a festival — Dancing in a Battle,
-- Winning a Battle — so a `points_events.repeatable` flag now lets `score_event()` give the
-- points on EVERY scan (still idempotent on `client_ref`, so a retried scan counts once),
-- while a once-only event (Join a Crew, the party moments) keeps giving them a person once.
--
-- The once-per-person guard was a partial unique index on `points_awards (attendee_id,
-- event_id) where kind = 'event'`. A repeatable event needs many such rows, so the award
-- carries `event_repeatable` (copied from the event when scored) and the index skips the
-- repeatable ones. Existing event awards were all once-only (the flag defaults false).
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (28) on conflict (version) do nothing;

-- ── 1. The flag on the event, and on each award it gives ────────────────────
alter table public.points_events add column if not exists repeatable boolean not null default false;
alter table public.points_awards add column if not exists event_repeatable boolean not null default false;

-- The once-per-person guard now applies only to once-only events.
drop index if exists public.points_awards_event_once;
create unique index if not exists points_awards_event_once
  on public.points_awards (attendee_id, event_id)
  where kind = 'event' and not event_repeatable;

-- ── 2. Save an event with its repeatable flag ───────────────────────────────
-- The signature grows a 4th argument, so drop the schema-21 function first.
drop function if exists public.save_points_event(uuid, text, int);
create or replace function public.save_points_event(p_id uuid, p_name text, p_points int, p_repeatable boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := left(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 60);
  v_repeatable boolean := coalesce(p_repeatable, false);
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
    insert into public.points_events (name, points, repeatable) values (v_name, p_points, v_repeatable) returning * into saved;
  else
    update public.points_events set name = v_name, points = p_points, repeatable = v_repeatable where id = p_id returning * into saved;
    if not found then
      raise exception 'event_gone' using errcode = '22023';
    end if;
  end if;
  return jsonb_build_object('id', saved.id, 'name', saved.name, 'points', saved.points, 'repeatable', saved.repeatable);
end;
$$;
revoke all on function public.save_points_event(uuid, text, int, boolean) from public, anon, authenticated;
grant execute on function public.save_points_event(uuid, text, int, boolean) to authenticated;

-- ── 3. Scanning a repeatable event gives its points every time ──────────────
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

-- ── 4. The scanner setup now carries each event's repeatable flag ───────────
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
      select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'points', e.points, 'repeatable', e.repeatable) order by e.created_at, e.name)
      from public.points_events e), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;
revoke all on function public.score_setup() from public, anon, authenticated;
grant execute on function public.score_setup() to authenticated;

commit;
