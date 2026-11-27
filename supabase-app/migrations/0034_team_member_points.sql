-- Festival app backend — schema version 34: a team's score includes its members' points.
--
-- Personal points (`points_awards`: wristband class scans, special events, manual awards) and
-- the team scoreboard (`live_scores`: the editor's baseline plus admin adds, schema 27) were
-- separate: a scan never moved the team. From this schema a team's score is its scoreboard
-- total PLUS the sum of its members' personal points. It is computed when it is read, never
-- stored, so points scanned before the upgrade count too, a removed award or a person who
-- changes team moves the team at once, and nothing can drift.
--
-- The database only knows a person's team by the name on `attendees.team`; the schedule's
-- team ids live on the published page. So the sums are returned per lower-cased team name and
-- the app matches each name to its team (id, name or full name, like the house colour and the
-- WhatsApp group do).
--
-- 1. `team_member_points()` (anyone, like the public scoreboard): `{ "<lower-cased team>":
--    points }` for every team whose members hold points.
-- 2. Every change to `points_awards`, and to a person's team, stamps `live_scores_meta`, so the
--    published app's `/api/live-scores` serves a newer copy and open apps pick it up on their
--    next poll. The stamp only ever moves forward, by at least 1 ms (a `before update` trigger on
--    `live_scores_meta`): phones refuse a copy whose time is not later than the one they hold,
--    JavaScript dates have millisecond precision, and an admin add (stamped `now()`, the start
--    of its transaction) may commit after a scan stamped later.
-- 3. `team_points_setup()` (the /manage team points screen) also returns `members`, the same
--    sums, so admins see the same totals as the scoreboard.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (34) on conflict (version) do nothing;

-- ── 1. The members' points per team ─────────────────────────────────────────
create or replace function public.team_member_points()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_object_agg(t.team, t.points), '{}'::jsonb)
  from (
    select lower(btrim(a.team)) as team, sum(w.points)::bigint as points
    from public.points_awards w
    join public.attendees a on a.id = w.attendee_id
    where nullif(btrim(a.team), '') is not null
    group by lower(btrim(a.team))
    having sum(w.points) <> 0
    order by lower(btrim(a.team))
    limit 1000
  ) t;
$$;
revoke all on function public.team_member_points() from public, anon, authenticated;
grant execute on function public.team_member_points() to anon, authenticated;

-- ── 2. A change to anyone's points (or team) is a new scoreboard ────────────
create or replace function public.app_stamp_live_scores()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.live_scores_meta as m (id, updated_at) values (1, clock_timestamp())
  on conflict (id) do update set updated_at = excluded.updated_at;
  return null;
end;
$$;
revoke all on function public.app_stamp_live_scores() from public, anon, authenticated;

-- The scoreboard time never goes back (nor stays put on a change).
create or replace function public.app_live_scores_meta_forward()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.updated_at <= old.updated_at then
    new.updated_at := old.updated_at + interval '1 millisecond';
  end if;
  return new;
end;
$$;
revoke all on function public.app_live_scores_meta_forward() from public, anon, authenticated;

drop trigger if exists live_scores_meta_forward on public.live_scores_meta;
create trigger live_scores_meta_forward
  before update on public.live_scores_meta
  for each row execute function public.app_live_scores_meta_forward();

drop trigger if exists points_awards_stamp_live_scores on public.points_awards;
create trigger points_awards_stamp_live_scores
  after insert or update or delete on public.points_awards
  for each statement execute function public.app_stamp_live_scores();

drop trigger if exists attendees_team_stamp_live_scores on public.attendees;
create trigger attendees_team_stamp_live_scores
  after update of team on public.attendees
  for each statement execute function public.app_stamp_live_scores();

-- ── 3. The /manage team points screen shows the same totals ────────────────
create or replace function public.team_points_setup()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'presets', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'points', p.points) order by p.created_at, p.name)
      from public.team_points_presets p), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object('team_id', s.team_id, 'points', s.points::int) order by s.team_id)
      from public.live_scores s), '[]'::jsonb),
    'members', public.team_member_points()
  );
end;
$$;
revoke all on function public.team_points_setup() from public, anon, authenticated;
grant execute on function public.team_points_setup() to authenticated;

commit;
