-- Festival app backend — schema version 40: surveys need no sign-in.
--
-- Owner decision (2026-12-01): asking people to sign in before an "anonymous" survey puts
-- them off. Now ANY attendee session can submit a survey — the anonymous session the app
-- gives every phone (bookmarks, inbox) or a signed-in account — once per session. The team
-- point is still only recorded for a signed-in ACCOUNT with a LINKED PASS, the first time
-- that account submits; everyone else's answers count, without a point.
--
-- * `submit_survey` accepts any trusted attendee session (`is_trusted_attendee_session`:
--   anonymous or emailed-code). A submission row is kept per session for the once-only rule;
--   `points` is the survey's points for an account with a pass, otherwise 0 (team null).
--   Returns {status: 'submitted' | 'already', team, points, counted}.
-- * `survey_status` answers any trusted session (no more `no_pass`).
-- * `survey_report` counts every submission, and tallies team points from the rows that
--   earned some (an anonymous submission is not "No team").
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (40) on conflict (version) do nothing;

create or replace function public.submit_survey(p_survey_id text, p_answers jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  account uuid := public.app_account_user();
  mine public.attendees;
  s public.surveys;
  prior public.survey_submissions;
  v_team text;
  v_points int := 0;
begin
  if uid is null or not public.is_trusted_attendee_session() then
    raise exception 'session_required' using errcode = '42501';
  end if;
  if p_survey_id is null or char_length(p_survey_id) not between 1 and 120 then
    raise exception 'bad_survey' using errcode = '22023';
  end if;

  select * into prior from public.survey_submissions where user_id = uid and survey_id = p_survey_id;
  if prior.survey_id is not null then
    return jsonb_build_object('status', 'already', 'team', prior.team, 'points', prior.points, 'counted', prior.points > 0);
  end if;

  select * into s from public.surveys where survey_id = p_survey_id;
  if s.survey_id is null or not s.open then
    raise exception 'survey_closed' using errcode = '22023';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or p_answers = '{}'::jsonb
     or octet_length(p_answers::text) > 100000 then
    raise exception 'bad_answers' using errcode = '22023';
  end if;

  -- Only a signed-in account with a linked pass earns its team the point.
  if account is not null then
    select * into mine from public.attendees where user_id = account;
    if mine.id is not null then
      v_points := s.points;
      v_team := nullif(left(btrim(coalesce(mine.team, '')), 120), '');
    end if;
  end if;

  insert into public.survey_submissions (user_id, survey_id, team, points)
  values (uid, p_survey_id, v_team, v_points)
  on conflict (user_id, survey_id) do nothing;
  if not found then
    -- A concurrent submit from the same session won the race.
    select * into prior from public.survey_submissions where user_id = uid and survey_id = p_survey_id;
    return jsonb_build_object('status', 'already', 'team', prior.team, 'points', prior.points, 'counted', prior.points > 0);
  end if;
  insert into public.survey_responses (survey_id, answers) values (p_survey_id, p_answers);

  return jsonb_build_object('status', 'submitted', 'team', v_team, 'points', v_points, 'counted', v_points > 0);
end;
$$;
revoke all on function public.submit_survey(text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_survey(text, jsonb) to authenticated;

-- Where the caller's session stands with one survey: {status: 'open' | 'submitted' |
-- 'closed', team, points}. `submitted` carries what that submission earned.
create or replace function public.survey_status(p_survey_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  s public.surveys;
  prior public.survey_submissions;
begin
  if uid is null or not public.is_trusted_attendee_session() then
    raise exception 'session_required' using errcode = '42501';
  end if;
  select * into prior from public.survey_submissions where user_id = uid and survey_id = p_survey_id;
  if prior.survey_id is not null then
    return jsonb_build_object('status', 'submitted', 'team', prior.team, 'points', prior.points);
  end if;
  select * into s from public.surveys where survey_id = p_survey_id;
  if s.survey_id is null or not s.open then
    return jsonb_build_object('status', 'closed', 'team', null, 'points', 0);
  end if;
  return jsonb_build_object('status', 'open', 'team', null, 'points', s.points);
end;
$$;
revoke all on function public.survey_status(text) from public, anon, authenticated;
grant execute on function public.survey_status(text) to authenticated;

-- As schema 39, except the team tally only counts submissions that earned points (an
-- anonymous answer is not a "No team" point) and `counted` says how many did.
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
             'counted', (select count(*) from public.survey_submissions x where x.survey_id = s.survey_id and x.points > 0),
             'teams', coalesce((
               select jsonb_agg(jsonb_build_object('team', t.team, 'submissions', t.n, 'points', t.pts) order by t.pts desc, t.team)
               from (
                 -- Spelling differences in a team name ("Eledancers" / "ELEDANCERS") count as one team.
                 select min(x.team) as team, count(*)::int as n, coalesce(sum(x.points), 0)::int as pts
                 from public.survey_submissions x
                 where x.survey_id = s.survey_id and x.points > 0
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
