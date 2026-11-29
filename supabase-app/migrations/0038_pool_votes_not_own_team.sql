-- Festival app backend — schema version 38: VOTE questions where you can't pick your own team.
--
-- A points-pool question can be a VOTE (`pool_questions.kind = 'vote'`): every option is a
-- valid pick (there is no right answer) and the per-option tallies are read by organizers in
-- the admin app (poll_vote_counts). An option can belong to a TEAM (`pool_options.team`,
-- lower-cased): members of that team may not pick it — e.g. a choreo vote where nobody can
-- vote for their own team's choreo. Such a pick is refused with 'own_team' and NOTHING is
-- stored or changed. Unlike a quiz answer a vote is NOT final: voting again moves the
-- attendee's single vote to the new option. The first vote earns `pool_questions.points`
-- once (0 = no points); a change earns nothing more.
--
-- Idempotent: safe to run again. (0037 creates pool_questions with `create table if not
-- exists`, so its inline two-value kind check is never re-added on a re-run.)

begin;

insert into public.app_schema_version (version) values (38) on conflict (version) do nothing;

alter table public.pool_questions drop constraint if exists pool_questions_kind_check;
alter table public.pool_questions add constraint pool_questions_kind_check
  check (kind in ('choice', 'text', 'vote'));

-- The team (lower-cased) whose members may NOT pick this option; null = anyone.
alter table public.pool_options add column if not exists team text;
alter table public.pool_options drop constraint if exists pool_options_team_check;
alter table public.pool_options add constraint pool_options_team_check
  check (team is null or char_length(team) between 1 and 120);

-- Publish one question's kind ('choice' | 'text' | 'vote'), points and explanation.
create or replace function public.save_poll_question(p_poll_id text, p_kind text, p_points int, p_explanation text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_explanation text := left(nullif(btrim(coalesce(p_explanation, '')), ''), 1000);
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_poll_id is null or char_length(p_poll_id) not between 1 and 120 then
    raise exception 'bad_poll' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('choice', 'text', 'vote') then
    raise exception 'bad_kind' using errcode = '22023';
  end if;
  insert into public.pool_questions (poll_id, kind, points, explanation, updated_at)
  values (p_poll_id, p_kind, greatest(0, least(1000, coalesce(p_points, 1))), v_explanation, now())
  on conflict (poll_id) do update
    set kind = excluded.kind, points = excluded.points, explanation = excluded.explanation, updated_at = now();
end;
$$;
revoke all on function public.save_poll_question(text, text, int, text) from public, anon, authenticated;
grant execute on function public.save_poll_question(text, text, int, text) to authenticated;

-- Replace the published option set for one poll, now with each option's `team`.
create or replace function public.save_poll_options(p_poll_id text, p_options jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids text[];
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_poll_id is null or char_length(p_poll_id) not between 1 and 120 then
    raise exception 'bad_poll' using errcode = '22023';
  end if;
  if p_options is null or jsonb_typeof(p_options) <> 'array' then
    raise exception 'bad_options' using errcode = '22023';
  end if;

  select coalesce(array_agg(opt ->> 'option_id'), '{}')
    into v_ids
  from jsonb_array_elements(p_options) as opt
  where coalesce(opt ->> 'option_id', '') <> '';

  insert into public.pool_options (poll_id, option_id, points, team_points, team, label, updated_at)
  select p_poll_id,
         opt ->> 'option_id',
         greatest(0, least(1000, coalesce((opt ->> 'points')::int, 0))),
         case
           when jsonb_typeof(opt -> 'team_points') = 'object' then coalesce((
             select jsonb_object_agg(lower(btrim(k)), greatest(0, least(1000, coalesce(nullif(v, '')::int, 0))))
             from jsonb_each_text(opt -> 'team_points') as e(k, v)
             where btrim(k) <> ''
           ), '{}'::jsonb)
           else '{}'::jsonb
         end,
         left(nullif(lower(btrim(coalesce(opt ->> 'team', ''))), ''), 120),
         left(nullif(btrim(coalesce(opt ->> 'label', '')), ''), 200),
         now()
  from jsonb_array_elements(p_options) as opt
  where coalesce(opt ->> 'option_id', '') <> ''
    and char_length(opt ->> 'option_id') between 1 and 120
  on conflict (poll_id, option_id) do update
    set points = excluded.points, team_points = excluded.team_points, team = excluded.team,
        label = excluded.label, updated_at = now();

  delete from public.pool_options
  where poll_id = p_poll_id and not (option_id = any (v_ids));
end;
$$;
revoke all on function public.save_poll_options(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_poll_options(text, jsonb) to authenticated;

-- Answer a points-pool question by picking an option. As schema 37 (choice: the first answer
-- locks, right or wrong, with the explanation on every status; text questions use
-- answer_poll_text), plus VOTE questions: every option counts, an option of the voter's own
-- team is refused with 'own_team' (nothing stored or changed), voting again moves the vote,
-- and the first vote earns the question's points once.
create or replace function public.answer_poll(p_poll_id text, p_option_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  mine public.attendees;
  opt public.pool_options;
  q public.pool_questions;
  v_points int;
  prior public.poll_votes;
  v_correct boolean;
begin
  if uid is null or not public.is_app_account() then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if p_poll_id is null or char_length(p_poll_id) not between 1 and 120
     or p_option_id is null or char_length(p_option_id) not between 1 and 120 then
    raise exception 'bad_answer' using errcode = '22023';
  end if;

  select * into mine from public.attendees where user_id = uid;
  if mine.id is null then
    raise exception 'no_pass' using errcode = '22023';
  end if;

  select * into q from public.pool_questions where poll_id = p_poll_id;
  if q.kind = 'text' then
    raise exception 'invalid_option' using errcode = '22023';
  end if;

  select * into prior from public.poll_votes where user_id = uid and poll_id = p_poll_id;

  -- A VOTE: any option of another team; changeable (the single vote moves).
  if q.kind = 'vote' then
    select * into opt from public.pool_options where poll_id = p_poll_id and option_id = p_option_id;
    if opt.option_id is null then
      raise exception 'invalid_option' using errcode = '22023';
    end if;
    if opt.team is not null and opt.team = lower(btrim(coalesce(mine.team, ''))) then
      raise exception 'own_team' using errcode = '22023';
    end if;
    if prior.option_id is not null then
      update public.poll_votes
        set option_id = p_option_id, correct = true, updated_at = now()
      where user_id = uid and poll_id = p_poll_id;
      return public.app_score_answer('voted', mine, 0,
        jsonb_build_object('option_id', p_option_id, 'correct', true, 'explanation', q.explanation));
    end if;
    insert into public.poll_votes (user_id, poll_id, option_id, correct)
    values (uid, p_poll_id, p_option_id, true)
    on conflict (user_id, poll_id) do nothing;
    v_points := greatest(coalesce(q.points, 0), 0);
    if v_points > 0 then
      insert into public.points_awards (attendee_id, points, reason, poll_ref)
      values (mine.id, v_points, left('pool:' || p_poll_id, 120), p_poll_id)
      on conflict (attendee_id, poll_ref) where poll_ref is not null do nothing;
    end if;
    return public.app_score_answer('voted', mine, v_points,
      jsonb_build_object('option_id', p_option_id, 'correct', true, 'explanation', q.explanation));
  end if;

  -- A quiz answer locks: the standing answer comes back.
  if prior.option_id is not null then
    return public.app_score_answer('already', mine, 0,
      jsonb_build_object('option_id', prior.option_id, 'correct', coalesce(prior.correct, true), 'explanation', q.explanation));
  end if;

  select * into opt from public.pool_options where poll_id = p_poll_id and option_id = p_option_id;
  if opt.option_id is null then
    raise exception 'invalid_option' using errcode = '22023';
  end if;

  v_points := coalesce((opt.team_points ->> lower(btrim(coalesce(mine.team, ''))))::int, opt.points);
  v_correct := coalesce(v_points, 0) > 0;

  insert into public.poll_votes (user_id, poll_id, option_id, correct)
  values (uid, p_poll_id, p_option_id, v_correct)
  on conflict (user_id, poll_id) do nothing;

  if not v_correct then
    return public.app_score_answer('wrong', mine, 0,
      jsonb_build_object('option_id', p_option_id, 'correct', false, 'explanation', q.explanation));
  end if;

  insert into public.points_awards (attendee_id, points, reason, poll_ref)
  values (mine.id, v_points, left('pool:' || p_poll_id, 120), p_poll_id)
  on conflict (attendee_id, poll_ref) where poll_ref is not null do nothing;

  return public.app_score_answer('correct', mine, v_points,
    jsonb_build_object('option_id', p_option_id, 'correct', true, 'explanation', q.explanation));
end;
$$;
revoke all on function public.answer_poll(text, text) from public, anon, authenticated;
grant execute on function public.answer_poll(text, text) to authenticated;

commit;
