-- Festival app backend — schema version 27: admins add points to a team from the app.
--
-- Teams & scores used to be a one-way push from the editor ("Publish scores" replaced
-- the whole scoreboard). From this schema the installed app owns the team scoreboard:
-- an admin, on /manage, adds (or subtracts) points to a team and the live scoreboard
-- (schema 1 `live_scores` + `live_scores_meta`, which the published server.js serves at
-- `/api/live-scores`) changes in seconds. The editor no longer overwrites it.
--
-- 1. `team_points_presets` — named amounts for the quick buttons (e.g. "Winning a
--    Battle" +2, "Choreo Challenge 1st" +40). Admins manage them with
--    `save_team_preset()` / `remove_team_preset()`. They are only shortcuts: removing
--    one never touches points already given.
-- 2. `team_points_awards` — one row per adjustment (team, points, reason, who, when),
--    with the phone's `client_ref` so an add sent twice (slow door internet, the manage
--    sync queue) counts once. The running total lives denormalised in `live_scores`.
-- 3. `adjust_team_score(p_team_id, p_points, p_reason, p_client_ref)` (admins only):
--    adds `p_points` to the team's `live_scores` total (creating the row at 0 first),
--    stamps `live_scores_meta.updated_at` so open apps pick it up on their next poll,
--    and returns the team's new total. Idempotent on `client_ref`. The new total must
--    stay within the scoreboard bounds (±1e9, schema 1), else `score_out_of_bounds`.
-- 4. `team_points_setup()` (admins only): the presets and every team's current total,
--    so the /manage UI can show the scoreboard and the buttons. Team names and colours
--    come from the page's Schedule section, matched by team id, as the app already does.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (27) on conflict (version) do nothing;

-- ── 1. Preset amounts (the quick buttons) ───────────────────────────────────
create table if not exists public.team_points_presets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  points int not null check (points between -1000 and 1000 and points <> 0),
  created_at timestamptz not null default now()
);
create unique index if not exists team_points_presets_name_key on public.team_points_presets (lower(name));
alter table public.team_points_presets enable row level security;
revoke all on public.team_points_presets from anon, authenticated;
grant select, insert, update, delete on public.team_points_presets to service_role;

-- Add (p_id null) or change a preset; returns it. Rejects a duplicate name.
create or replace function public.save_team_preset(p_id uuid, p_name text, p_points int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := left(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 60);
  saved public.team_points_presets;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if v_name is null then
    raise exception 'bad_name' using errcode = '22023';
  end if;
  if p_points is null or p_points < -1000 or p_points > 1000 or p_points = 0 then
    raise exception 'bad_points' using errcode = '22023';
  end if;
  if exists (select 1 from public.team_points_presets where lower(name) = lower(v_name) and id is distinct from p_id) then
    raise exception 'preset_exists' using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.team_points_presets (name, points) values (v_name, p_points) returning * into saved;
  else
    update public.team_points_presets set name = v_name, points = p_points where id = p_id returning * into saved;
    if not found then
      raise exception 'preset_gone' using errcode = '22023';
    end if;
  end if;
  return jsonb_build_object('id', saved.id, 'name', saved.name, 'points', saved.points);
end;
$$;
revoke all on function public.save_team_preset(uuid, text, int) from public, anon, authenticated;
grant execute on function public.save_team_preset(uuid, text, int) to authenticated;

-- Remove a preset. A preset is only a shortcut, so this never affects points already given.
create or replace function public.remove_team_preset(p_id uuid)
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
  delete from public.team_points_presets where id = p_id;
end;
$$;
revoke all on function public.remove_team_preset(uuid) from public, anon, authenticated;
grant execute on function public.remove_team_preset(uuid) to authenticated;

-- ── 2. The ledger of team adjustments ───────────────────────────────────────
create table if not exists public.team_points_awards (
  id bigint generated always as identity primary key,
  team_id text not null check (char_length(team_id) between 1 and 80),
  points int not null check (points between -1000 and 1000 and points <> 0),
  reason text check (reason is null or char_length(reason) between 1 and 120),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  client_ref uuid
);
create unique index if not exists team_points_awards_client_ref_key on public.team_points_awards (client_ref) where client_ref is not null;
create index if not exists team_points_awards_team on public.team_points_awards (team_id, created_at);
alter table public.team_points_awards enable row level security;
revoke all on public.team_points_awards from anon, authenticated;
grant select, insert, update, delete on public.team_points_awards to service_role;

-- ── 3. Add points to a team ─────────────────────────────────────────────────
create or replace function public.adjust_team_score(p_team_id text, p_points int, p_reason text default null, p_client_ref uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_team text := nullif(btrim(coalesce(p_team_id, '')), '');
  v_reason text := left(nullif(btrim(regexp_replace(coalesce(p_reason, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 120);
  v_total numeric;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if v_team is null or char_length(v_team) > 80 then
    raise exception 'bad_team' using errcode = '22023';
  end if;
  if p_points is null or p_points < -1000 or p_points > 1000 or p_points = 0 then
    raise exception 'bad_points' using errcode = '22023';
  end if;
  -- The same add sent again (an answer lost on the way): its current total, nothing new.
  if p_client_ref is not null and exists (select 1 from public.team_points_awards where client_ref = p_client_ref) then
    return jsonb_build_object(
      'team_id', v_team,
      'points', p_points,
      'total', (select coalesce(points, 0)::int from public.live_scores where team_id = v_team)
    );
  end if;
  -- Reject a total that would leave the scoreboard bounds (±1e9) with a clear error,
  -- before the write hits the column CHECK (which would raise a bare 23514 instead).
  v_total := coalesce((select points from public.live_scores where team_id = v_team), 0) + p_points;
  if v_total < -1000000000 or v_total > 1000000000 then
    raise exception 'score_out_of_bounds' using errcode = '22023';
  end if;
  insert into public.team_points_awards (team_id, points, reason, client_ref)
  values (v_team, p_points, v_reason, p_client_ref);
  -- The running total moves atomically (s.points + delta under the row lock), so two
  -- admins adding to the same team at once never lose an add. RETURNING is the truth.
  insert into public.live_scores as s (team_id, points, updated_at)
  values (v_team, p_points, now())
  on conflict (team_id) do update set points = s.points + p_points, updated_at = excluded.updated_at
  returning s.points into v_total;
  insert into public.live_scores_meta as m (id, updated_at) values (1, now())
  on conflict (id) do update set updated_at = excluded.updated_at;
  return jsonb_build_object('team_id', v_team, 'points', p_points, 'total', v_total::int);
end;
$$;
revoke all on function public.adjust_team_score(text, int, text, uuid) from public, anon, authenticated;
grant execute on function public.adjust_team_score(text, int, text, uuid) to authenticated;

-- ── 4. What the /manage team-points screen needs ────────────────────────────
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
      from public.live_scores s), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.team_points_setup() from public, anon, authenticated;
grant execute on function public.team_points_setup() to authenticated;

commit;
