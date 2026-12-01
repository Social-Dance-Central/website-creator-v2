-- Festival app backend — schema version 39: anonymous surveys that earn team points.
--
-- A `survey` section is a step-by-step questionnaire (single / multiple choice, ratings,
-- rating matrices, NPS, free text). A signed-in attendee ACCOUNT that has LINKED A PASS
-- submits it ONCE; the submission earns the attendee's TEAM the survey's points (default 1)
-- on a SEPARATE tally (e.g. a head start for next year's festival). These points are NOT
-- points_awards rows: they never touch a pass total or the live team scoreboard.
--
-- Anonymity by design — the answers can't be traced back to a person through the app:
--   * survey_submissions records WHO submitted (one row per account, for the once-only
--     rule and the team tally) and holds no answers;
--   * survey_responses holds the answers with NO user, attendee, team or time column, and a
--     RANDOM id, so the organizer's report (ordered by that id) carries no hint of order.
-- The two rows are written by the same call, so the database itself still keeps them in
-- insertion order on disk; only someone with direct database access could try to pair them.
--
-- The editor's organizer publishes each survey (title, points, open/closed and its
-- question definition, used for the admin report) through `save_survey` on Publish.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (39) on conflict (version) do nothing;

-- ── Published surveys ───────────────────────────────────────────────────────
create table if not exists public.surveys (
  survey_id text primary key check (char_length(survey_id) between 1 and 120),
  title text check (title is null or char_length(title) between 1 and 200),
  -- The team points one submission earns (on the survey's own tally).
  points int not null default 1 check (points between 0 and 1000),
  -- Closed surveys refuse new submissions.
  open boolean not null default true,
  -- The questions as authored in the editor; the admin app labels its report with them.
  definition jsonb not null default '{}'::jsonb check (jsonb_typeof(definition) = 'object' and octet_length(definition::text) <= 200000),
  updated_at timestamptz not null default now()
);
alter table public.surveys enable row level security;
revoke all on public.surveys from anon, authenticated;
grant select on public.surveys to authenticated;
grant select, insert, update, delete on public.surveys to service_role;
drop policy if exists surveys_organizer_select on public.surveys;
create policy surveys_organizer_select on public.surveys
  for select to authenticated using ((select public.is_app_organizer()));

-- ── Who submitted (no answers) ──────────────────────────────────────────────
create table if not exists public.survey_submissions (
  user_id uuid not null references auth.users (id) on delete cascade,
  survey_id text not null check (char_length(survey_id) between 1 and 120),
  -- The attendee's team when they submitted (null = no team) and the points it earned.
  team text check (team is null or char_length(team) between 1 and 120),
  points int not null default 0 check (points between 0 and 1000),
  -- A date only, never a time of day.
  submitted_on date not null default current_date,
  primary key (user_id, survey_id)
);
create index if not exists survey_submissions_survey_idx on public.survey_submissions (survey_id);
alter table public.survey_submissions enable row level security;
revoke all on public.survey_submissions from anon, authenticated;
grant select, insert, update, delete on public.survey_submissions to service_role;

-- ── The answers (no author, no time) ────────────────────────────────────────
create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id text not null check (char_length(survey_id) between 1 and 120),
  answers jsonb not null check (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 100000)
);
create index if not exists survey_responses_survey_idx on public.survey_responses (survey_id, id);
alter table public.survey_responses enable row level security;
revoke all on public.survey_responses from anon, authenticated;
grant select, insert, update, delete on public.survey_responses to service_role;

-- Publish one survey's settings and definition. Organizer-only.
create or replace function public.save_survey(p_survey_id text, p_title text, p_points int, p_open boolean, p_definition jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_title text := left(nullif(btrim(coalesce(p_title, '')), ''), 200);
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_survey_id is null or char_length(p_survey_id) not between 1 and 120 then
    raise exception 'bad_survey' using errcode = '22023';
  end if;
  if p_definition is not null and (jsonb_typeof(p_definition) <> 'object' or octet_length(p_definition::text) > 200000) then
    raise exception 'bad_definition' using errcode = '22023';
  end if;
  insert into public.surveys (survey_id, title, points, open, definition, updated_at)
  values (p_survey_id, v_title, greatest(0, least(1000, coalesce(p_points, 1))), coalesce(p_open, true),
          coalesce(p_definition, '{}'::jsonb), now())
  on conflict (survey_id) do update
    set title = excluded.title, points = excluded.points, open = excluded.open,
        definition = excluded.definition, updated_at = now();
end;
$$;
revoke all on function public.save_survey(text, text, int, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.save_survey(text, text, int, boolean, jsonb) to authenticated;

-- Submit a survey. Account-only AND pass-linked; once per account. The answers are stored
-- anonymously; the submission earns the attendee's team the survey's points.
-- Returns {status: 'submitted' | 'already', team, points}.
create or replace function public.submit_survey(p_survey_id text, p_answers jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  mine public.attendees;
  s public.surveys;
  prior public.survey_submissions;
  v_team text;
begin
  if uid is null or not public.is_app_account() then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if p_survey_id is null or char_length(p_survey_id) not between 1 and 120 then
    raise exception 'bad_survey' using errcode = '22023';
  end if;

  select * into mine from public.attendees where user_id = uid;
  if mine.id is null then
    raise exception 'no_pass' using errcode = '22023';
  end if;

  select * into prior from public.survey_submissions where user_id = uid and survey_id = p_survey_id;
  if prior.survey_id is not null then
    return jsonb_build_object('status', 'already', 'team', prior.team, 'points', prior.points);
  end if;

  select * into s from public.surveys where survey_id = p_survey_id;
  if s.survey_id is null or not s.open then
    raise exception 'survey_closed' using errcode = '22023';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or p_answers = '{}'::jsonb
     or octet_length(p_answers::text) > 100000 then
    raise exception 'bad_answers' using errcode = '22023';
  end if;

  v_team := nullif(left(btrim(coalesce(mine.team, '')), 120), '');
  insert into public.survey_submissions (user_id, survey_id, team, points)
  values (uid, p_survey_id, v_team, s.points)
  on conflict (user_id, survey_id) do nothing;
  if not found then
    -- A concurrent submit from the same account won the race.
    select * into prior from public.survey_submissions where user_id = uid and survey_id = p_survey_id;
    return jsonb_build_object('status', 'already', 'team', prior.team, 'points', prior.points);
  end if;
  insert into public.survey_responses (survey_id, answers) values (p_survey_id, p_answers);

  return jsonb_build_object('status', 'submitted', 'team', v_team, 'points', s.points);
end;
$$;
revoke all on function public.submit_survey(text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_survey(text, jsonb) to authenticated;

-- Where the caller stands with one survey, checked before they start answering:
-- {status: 'open' | 'submitted' | 'closed' | 'no_pass', team, points}. `submitted` carries
-- the team and points their submission earned; `open` the team that would earn them.
create or replace function public.survey_status(p_survey_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  mine public.attendees;
  s public.surveys;
  prior public.survey_submissions;
begin
  if uid is null or not public.is_app_account() then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  select * into prior from public.survey_submissions where user_id = uid and survey_id = p_survey_id;
  if prior.survey_id is not null then
    return jsonb_build_object('status', 'submitted', 'team', prior.team, 'points', prior.points);
  end if;
  select * into s from public.surveys where survey_id = p_survey_id;
  if s.survey_id is null or not s.open then
    return jsonb_build_object('status', 'closed', 'team', null, 'points', 0);
  end if;
  select * into mine from public.attendees where user_id = uid;
  if mine.id is null then
    return jsonb_build_object('status', 'no_pass', 'team', null, 'points', s.points);
  end if;
  return jsonb_build_object('status', 'open', 'team', nullif(btrim(coalesce(mine.team, '')), ''), 'points', s.points);
end;
$$;
revoke all on function public.survey_status(text) from public, anon, authenticated;
grant execute on function public.survey_status(text) to authenticated;

-- The admin report: every survey with its definition, the per-team tally and the anonymous
-- answers in random order. Organizer-only; no names, ids or times.
-- [{survey_id, title, points, open, definition, submissions, teams: [{team, submissions, points}], responses: [answers…]}]
create or replace function public.survey_report()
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
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'survey_id', s.survey_id,
             'title', s.title,
             'points', s.points,
             'open', s.open,
             'definition', s.definition,
             'submissions', (select count(*) from public.survey_submissions x where x.survey_id = s.survey_id),
             'teams', coalesce((
               select jsonb_agg(jsonb_build_object('team', t.team, 'submissions', t.n, 'points', t.pts) order by t.pts desc, t.team)
               from (
                 -- Spelling differences in a team name ("Eledancers" / "ELEDANCERS") count as one team.
                 select min(x.team) as team, count(*)::int as n, coalesce(sum(x.points), 0)::int as pts
                 from public.survey_submissions x
                 where x.survey_id = s.survey_id
                 group by lower(x.team)
               ) t), '[]'::jsonb),
             'responses', coalesce((
               select jsonb_agg(r.answers order by r.id)
               from public.survey_responses r
               where r.survey_id = s.survey_id), '[]'::jsonb)
           ) order by s.survey_id)
    from public.surveys s), '[]'::jsonb);
end;
$$;
revoke all on function public.survey_report() from public, anon, authenticated;
grant execute on function public.survey_report() to authenticated;

commit;
