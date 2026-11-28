-- Festival app backend — schema version 36: a points-pool quiz answer is FINAL.
--
-- Schema 35 let a wrong answer try again (nothing was stored). The organizer wants one
-- chance per question: the FIRST answer — right or wrong — locks the question. A wrong
-- answer earns nothing and the app shows it in red; a correct one awards its points as
-- before (same trusted, team-weighted weights in pool_options, same award-once index).
--
-- `poll_votes.correct` records whether the locked answer earned points, so the app can
-- show the attendee's own result after a reload (it is never told which option is the
-- right one — only whether THEIR pick was).
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (36) on conflict (version) do nothing;

alter table public.poll_votes add column if not exists correct boolean;

-- Schema-35 rows were only ever written for a correct answer (a wrong one was not stored),
-- so a row whose attendee holds that poll's award is a correct answer.
update public.poll_votes v
set correct = true
where v.correct is null
  and exists (
    select 1
    from public.points_awards w
    join public.attendees a on a.id = w.attendee_id
    where a.user_id = v.user_id and w.poll_ref = v.poll_id
  );

-- Answer a points-pool quiz. Account-only AND pass-linked (points attach to an attendee).
-- The FIRST answer locks the question, right or wrong. Returns
-- {status, option_id, correct, points, total}:
--   'correct' — the pick earned points for this attendee (locked + awarded now);
--   'wrong'   — the pick earned nothing (locked now, no retry);
--   'already' — the attendee answered before; `option_id` / `correct` are that answer.
-- The points depend on the attendee's team (`team_points` overriding the base `points`).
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

  -- Already answered → locked. Return the standing answer and whether it was right.
  select * into prior from public.poll_votes where user_id = uid and poll_id = p_poll_id;
  if prior.option_id is not null then
    return public.app_score_answer('already', mine, 0,
      jsonb_build_object('option_id', prior.option_id, 'correct', coalesce(prior.correct, true)));
  end if;

  select * into opt from public.pool_options where poll_id = p_poll_id and option_id = p_option_id;
  if opt.option_id is null then
    raise exception 'invalid_option' using errcode = '22023';
  end if;

  -- The attendee's weight for this option: their team's override, else the base points.
  v_points := coalesce((opt.team_points ->> lower(btrim(coalesce(mine.team, ''))))::int, opt.points);
  v_correct := coalesce(v_points, 0) > 0;

  -- Lock the answer either way (one chance per question).
  insert into public.poll_votes (user_id, poll_id, option_id, correct)
  values (uid, p_poll_id, p_option_id, v_correct)
  on conflict (user_id, poll_id) do nothing;

  if not v_correct then
    return public.app_score_answer('wrong', mine, 0,
      jsonb_build_object('option_id', p_option_id, 'correct', false));
  end if;

  insert into public.points_awards (attendee_id, points, reason, poll_ref)
  values (mine.id, v_points, left('pool:' || p_poll_id, 120), p_poll_id)
  on conflict (attendee_id, poll_ref) where poll_ref is not null do nothing;

  return public.app_score_answer('correct', mine, v_points,
    jsonb_build_object('option_id', p_option_id, 'correct', true));
end;
$$;
revoke all on function public.answer_poll(text, text) from public, anon, authenticated;
grant execute on function public.answer_poll(text, text) to authenticated;

commit;
