-- Festival app backend — schema version 41: no double answers, and bounded class scans.
--
-- Found by the review of the #791–#840 sprint.
--
-- * **Quiz answers in parallel** (`answer_poll`, `answer_poll_text`). The first answer locks a
--   question through `poll_votes` (`on conflict do nothing`), but the function never checked
--   whether ITS row was the one stored. Sending every option at once therefore earned the
--   points and revealed the right answer while the stored (locked) answer was wrong. Now a
--   request whose lock row lost returns 'already' with the stored answer and awards nothing; a
--   text answer is stored once; a parallel first VOTE moves the vote and earns nothing more.
-- * **Class scans are bounded** (`score_class`). The scanner sends the session's points, window
--   and time, so a score / door_score phone could give up to 1000 points per call for made-up,
--   backdated sessions. Owner decision (2026-12-02): keep the schedule in the app, bound the
--   damage. A per-session amount is capped at `points_settings.class_points_max` (default 50;
--   change it with `update public.points_settings set class_points_max = <n>;`), the window
--   is at most 180 minutes either side (a party's closing scan uses 120), a slot lasts at least
--   5 minutes, and a scan dated more than 12 hours back counts as 12 hours ago. Every award
--   already records the staff account that gave it (`points_awards.created_by`).
--
-- The function signatures are unchanged. Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (41) on conflict (version) do nothing;

-- The most points one class scan can give when the scanner sends a session's own amount.
-- Inline check, never dropped and re-added: a re-run skips the whole clause, so a later
-- migration may widen the range without breaking re-runs (see #807).
alter table public.points_settings add column if not exists class_points_max int not null default 50
  check (class_points_max between 1 and 1000);

-- Answer a points-pool question by picking an option (as schema 38, safe in parallel).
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
    if not found then
      -- A parallel first vote got in first: it earned the points; this pick moves the vote.
      update public.poll_votes
        set option_id = p_option_id, correct = true, updated_at = now()
      where user_id = uid and poll_id = p_poll_id;
      return public.app_score_answer('voted', mine, 0,
        jsonb_build_object('option_id', p_option_id, 'correct', true, 'explanation', q.explanation));
    end if;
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
  if not found then
    -- A parallel answer locked the question first: return ITS answer, award nothing, and
    -- never say whether this request's option was right.
    select * into prior from public.poll_votes where user_id = uid and poll_id = p_poll_id;
    return public.app_score_answer('already', mine, 0,
      jsonb_build_object('option_id', prior.option_id, 'correct', coalesce(prior.correct, true), 'explanation', q.explanation));
  end if;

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

-- Answer a free-text points-pool question (as schema 37, stored once in parallel).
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
  if not found then
    -- A parallel answer got in first: store this text only once.
    return public.app_score_answer('already', mine, 0, jsonb_build_object('explanation', q.explanation));
  end if;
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

-- One scan in a class (admin or score), with the schema-41 bounds above.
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
  -- When the phone scanned (a queued scan arrives later); a phone clock ahead of the project's
  -- reads as now, and a scan dated more than 12 hours back reads as 12 hours ago (schema 41).
  v_at timestamptz := greatest(least(coalesce(p_scanned_at, now()), now()), now() - interval '12 hours');
  v_max int;
begin
  if not public.is_app_scorer() then
    raise exception 'scorers only' using errcode = '42501';
  end if;
  if p_session_ref is null or p_session_ref !~ '^[A-Za-z0-9_.:-]{1,100}/[A-Za-z0-9_.:-]{1,99}$' or v_room is null
     or p_start is null or p_end is null or p_end - p_start < interval '5 minutes' or p_end - p_start > interval '24 hours' then
    raise exception 'bad_class' using errcode = '22023';
  end if;
  -- A per-session amount must be a valid award; null = the festival's class points.
  if p_points is not null and (p_points < 1 or p_points > 1000) then
    raise exception 'bad_points' using errcode = '22023';
  end if;
  if v_before < 0 or v_before > 180 or v_after < 0 or v_after > 180 then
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
    -- The scanner sends the session's own amount; never more than the festival's maximum.
    select class_points_max into v_max from public.points_settings where id;
    v_points := least(p_points, coalesce(v_max, 50));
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
