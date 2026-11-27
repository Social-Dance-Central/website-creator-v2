-- Festival app backend — schema version 31: a class's scan window is configurable.
--
-- `score_class()` (schema 22) gave points only within 20 minutes either side of the start.
-- A **party** needs two scans instead — an arrival one from the start to +30 min, and a
-- closing one from the scheduled end to +2 h — so the scanner sends each with its own
-- window. `p_before`/`p_after` (minutes, 0..1440) set how long before and after `p_start`
-- the window is open; both default to 20, so a normal class and an older caller are
-- unchanged. The two party scans carry distinct session_refs (the closing one ends `:close`),
-- so "already scored" lets the same person score on arriving and again at the end.
--
-- The 9-argument version is replaced; a call naming only its arguments still matches, at the
-- default ±20 window. Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (31) on conflict (version) do nothing;

drop function if exists public.score_class(text, text, text, text, timestamptz, timestamptz, uuid, timestamptz, int);

-- One scan in a class (admin or score). `p_points` (1..1000) overrides the class points;
-- `p_before`/`p_after` (minutes) set the scan window around `p_start` (default 20 each).
create or replace function public.score_class(
  p_code text,
  p_session_ref text,
  p_room text,
  p_title text,
  p_start timestamptz,
  p_end timestamptz,
  p_client_ref uuid default null,
  p_scanned_at timestamptz default null,
  p_points int default null,
  p_before int default 20,
  p_after int default 20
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
  v_before int := coalesce(p_before, 20);
  v_after int := coalesce(p_after, 20);
  -- When the phone scanned (a queued scan arrives later); a phone clock ahead of the project's reads as now.
  v_at timestamptz := least(coalesce(p_scanned_at, now()), now());
begin
  if not public.is_app_scorer() then
    raise exception 'scorers only' using errcode = '42501';
  end if;
  if p_session_ref is null or p_session_ref !~ '^[A-Za-z0-9_.:-]{1,100}/[A-Za-z0-9_.:-]{1,99}$' or v_room is null
     or p_start is null or p_end is null or p_end <= p_start or p_end - p_start > interval '24 hours' then
    raise exception 'bad_class' using errcode = '22023';
  end if;
  -- A per-session amount must be a valid award; null = the festival's class points.
  if p_points is not null and (p_points < 1 or p_points > 1000) then
    raise exception 'bad_points' using errcode = '22023';
  end if;
  if v_before < 0 or v_before > 1440 or v_after < 0 or v_after > 1440 then
    raise exception 'bad_window' using errcode = '22023';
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
  if v_at < p_start - make_interval(mins => v_before) or v_at > p_start + make_interval(mins => v_after) then
    return public.app_score_answer('closed', found_person, 0);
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
  if p_points is not null then
    v_points := p_points;
  else
    select class_points into v_points from public.points_settings where id;
    v_points := coalesce(v_points, 10);
  end if;
  insert into public.points_awards (attendee_id, points, reason, client_ref, kind, session_ref, room, slot_start, slot_end)
  values (found_person.id, v_points, left(v_room || coalesce(' · ' || v_title, ''), 120), p_client_ref, 'class', p_session_ref, v_room, p_start, p_end);
  return public.app_score_answer('scored', found_person, v_points);
end;
$$;
revoke all on function public.score_class(text, text, text, text, timestamptz, timestamptz, uuid, timestamptz, int, int, int) from public, anon, authenticated;
grant execute on function public.score_class(text, text, text, text, timestamptz, timestamptz, uuid, timestamptz, int, int, int) to authenticated;

commit;
