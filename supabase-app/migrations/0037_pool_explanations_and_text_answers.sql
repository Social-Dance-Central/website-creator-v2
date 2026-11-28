-- Festival app backend — schema version 37: quiz explanations and free-text questions.
--
-- 1. A points-pool question can carry an EXPLANATION, shown to the attendee after they
--    answer (right or wrong). It lives server-side in `pool_questions` and is returned by
--    answer_poll / my_pool_answers only once the attendee has answered, so it never gives
--    the answer away beforehand.
-- 2. A question can be FREE TEXT (`pool_questions.kind = 'text'`): the attendee types an
--    answer, which is stored ANONYMOUSLY in `pool_text_answers` (no user or attendee column)
--    for the organizers to read in the admin app (`pool_text_answer_list`). Answering earns
--    `pool_questions.points` (default 1), once — the same poll_votes lock and poll_ref award
--    as a quiz answer.
--
-- The editor's organizer publishes each question's kind / points / explanation through
-- `save_poll_question` on Publish (next to save_poll_options).
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (37) on conflict (version) do nothing;

-- ── Per-question settings ───────────────────────────────────────────────────
create table if not exists public.pool_questions (
  poll_id text primary key check (char_length(poll_id) between 1 and 120),
  kind text not null default 'choice' check (kind in ('choice', 'text')),
  -- The points a FREE-TEXT answer earns (choice questions use pool_options).
  points int not null default 1 check (points between 0 and 1000),
  explanation text check (explanation is null or char_length(explanation) between 1 and 1000),
  updated_at timestamptz not null default now()
);
alter table public.pool_questions enable row level security;
revoke all on public.pool_questions from anon, authenticated;
grant select on public.pool_questions to authenticated;
grant select, insert, update, delete on public.pool_questions to service_role;
drop policy if exists pool_questions_organizer_select on public.pool_questions;
create policy pool_questions_organizer_select on public.pool_questions
  for select to authenticated using ((select public.is_app_organizer()));

-- ── Anonymous free-text answers ─────────────────────────────────────────────
-- No user or attendee column, by design: organizers read the answers, never who wrote them.
create table if not exists public.pool_text_answers (
  id bigint generated always as identity primary key,
  poll_id text not null check (char_length(poll_id) between 1 and 120),
  answer text not null check (char_length(answer) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists pool_text_answers_poll_idx on public.pool_text_answers (poll_id, created_at);
alter table public.pool_text_answers enable row level security;
revoke all on public.pool_text_answers from anon, authenticated;
grant select, insert, update, delete on public.pool_text_answers to service_role;

-- Publish one question's kind, free-text points and explanation. Organizer-only.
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
  if p_kind is null or p_kind not in ('choice', 'text') then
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

-- Answer a points-pool quiz (choice question). As schema 36 — the first answer locks the
-- question, right or wrong — plus the question's `explanation` on every status. A free-text
-- question is answered through answer_poll_text instead.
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

-- Answer a FREE-TEXT question. Account-only AND pass-linked; one answer per attendee. The
-- text is stored anonymously; answering earns the question's points once.
-- Returns {status: 'answered' | 'already', points, total, explanation}.
create or replace function public.answer_poll_text(p_poll_id text, p_answer text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  mine public.attendees;
  q public.pool_questions;
  v_answer text := btrim(coalesce(p_answer, ''));
begin
  if uid is null or not public.is_app_account() then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if p_poll_id is null or char_length(p_poll_id) not between 1 and 120 then
    raise exception 'bad_answer' using errcode = '22023';
  end if;

  select * into mine from public.attendees where user_id = uid;
  if mine.id is null then
    raise exception 'no_pass' using errcode = '22023';
  end if;

  select * into q from public.pool_questions where poll_id = p_poll_id;
  if q.poll_id is null or q.kind <> 'text' then
    raise exception 'not_text_question' using errcode = '22023';
  end if;
  if char_length(v_answer) not between 1 and 1000 then
    raise exception 'bad_answer' using errcode = '22023';
  end if;

  if exists (select 1 from public.poll_votes where user_id = uid and poll_id = p_poll_id) then
    return public.app_score_answer('already', mine, 0, jsonb_build_object('explanation', q.explanation));
  end if;

  insert into public.poll_votes (user_id, poll_id, option_id, correct)
  values (uid, p_poll_id, 'text', true)
  on conflict (user_id, poll_id) do nothing;
  insert into public.pool_text_answers (poll_id, answer) values (p_poll_id, v_answer);

  if q.points > 0 then
    insert into public.points_awards (attendee_id, points, reason, poll_ref)
    values (mine.id, q.points, left('pool:' || p_poll_id, 120), p_poll_id)
    on conflict (attendee_id, poll_ref) where poll_ref is not null do nothing;
  end if;

  return public.app_score_answer('answered', mine, q.points, jsonb_build_object('explanation', q.explanation));
end;
$$;
revoke all on function public.answer_poll_text(text, text) from public, anon, authenticated;
grant execute on function public.answer_poll_text(text, text) to authenticated;

-- The caller's own locked answers, with each question's explanation (shown after answering).
create or replace function public.my_pool_answers()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
begin
  if uid is null or not public.is_app_account() then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'poll_id', v.poll_id,
             'option_id', v.option_id,
             'correct', coalesce(v.correct, true),
             'explanation', q.explanation) order by v.poll_id)
    from public.poll_votes v
    left join public.pool_questions q on q.poll_id = v.poll_id
    where v.user_id = uid), '[]'::jsonb);
end;
$$;
revoke all on function public.my_pool_answers() from public, anon, authenticated;
grant execute on function public.my_pool_answers() to authenticated;

-- The anonymous free-text answers for the admin app: [{poll_id, answers: [text, …]}],
-- newest first. Organizer-only; no ids, times or authors.
create or replace function public.pool_text_answer_list()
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
    select jsonb_agg(jsonb_build_object('poll_id', g.poll_id, 'answers', g.answers) order by g.poll_id)
    from (
      select t.poll_id, jsonb_agg(t.answer order by t.created_at desc, t.id desc) as answers
      from public.pool_text_answers t
      group by t.poll_id
    ) g), '[]'::jsonb);
end;
$$;
revoke all on function public.pool_text_answer_list() from public, anon, authenticated;
grant execute on function public.pool_text_answer_list() to authenticated;

commit;
