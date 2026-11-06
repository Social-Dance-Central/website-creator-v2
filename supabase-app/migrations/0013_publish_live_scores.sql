-- Festival app backend — schema version 13: publish live scores in one transaction.
--
-- Teams & scores → "Publish scores" with a festival backend used to be four separate
-- requests from the editor (organizer-api.ts publishLiveScores): upsert the points,
-- delete the teams that left, delete live_scores_meta, re-insert it. A failure between
-- the meta delete and the insert left the scoreboard without a publish time, which a
-- restarted app server reads as "never published".
--
-- 1. public.publish_live_scores(points jsonb) returns timestamptz: the scoreboard
--    becomes exactly `points` (team id → points) and the publish time is stamped with
--    the PROJECT's clock, all in the one transaction of the call. SECURITY INVOKER:
--    the existing organizer-only policies on live_scores / live_scores_meta (schema 1)
--    authorize every write, and an explicit is_app_organizer() check gives a clear
--    error first. The shape and bounds are checked before any write, mirroring the
--    editor (LIVE_SCORE_TEAMS_MAX / LIVE_SCORE_TEAM_ID_MAX / LIVE_SCORE_POINTS_MAX in
--    src/lib/public/organizer-api.ts) and the media-CDN route
--    (server/web/routes/live-scores.ts): an object of at most 200 teams, ids of 1–80
--    characters, numeric points within ±1e9 (the column CHECKs of schema 1).
--    live-scores-bounds.parity.test.ts pins the numbers together.
-- 2. Grants: signed-in callers only (the function answers organizers); never anon.
--
-- An editor from before schema 13 keeps using the separate requests (the table
-- policies are unchanged); a schema-13 editor falls back to them while a project is
-- still at schema 12. Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (13) on conflict (version) do nothing;

-- ── 1. One-transaction publish ──────────────────────────────────────────────
create or replace function public.publish_live_scores(points jsonb)
returns timestamptz
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  -- Keep in step with organizer-api.ts and server/web/routes/live-scores.ts.
  max_teams constant int := 200;
  max_team_id constant int := 80;
  max_points constant numeric := 1000000000;
  scores constant jsonb := publish_live_scores.points;
  published timestamptz;
begin
  if not public.is_app_organizer() then
    raise exception 'This email is not an organizer of this app.' using errcode = '42501';
  end if;
  if scores is null or jsonb_typeof(scores) <> 'object' then
    raise exception 'Scores must be an object of team ids to points.' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_object_keys(scores)) > max_teams then
    raise exception 'Too many teams' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(scores) e
    where char_length(e.key) not between 1 and max_team_id
       -- (CASE: OR does not guarantee the order, and only a number may be cast.)
       or case when jsonb_typeof(e.value) = 'number' then abs((e.value)::numeric) > max_points else true end
  ) then
    raise exception 'Invalid team id or points.' using errcode = '22023';
  end if;

  insert into public.live_scores as s (team_id, points, updated_at)
  select e.key, (e.value)::numeric, now() from jsonb_each(scores) e
  on conflict (team_id) do update set points = excluded.points, updated_at = excluded.updated_at;
  -- Teams that are no longer on the scoreboard.
  delete from public.live_scores s where not (scores ? s.team_id);
  insert into public.live_scores_meta as m (id, updated_at) values (1, now())
  on conflict (id) do update set updated_at = excluded.updated_at
  returning m.updated_at into published;
  return published;
end;
$$;

-- ── 2. Grants ───────────────────────────────────────────────────────────────
revoke all on function public.publish_live_scores(jsonb) from public, anon, authenticated;
grant execute on function public.publish_live_scores(jsonb) to authenticated;

commit;
