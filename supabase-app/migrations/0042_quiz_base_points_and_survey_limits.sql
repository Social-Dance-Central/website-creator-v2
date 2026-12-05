-- Festival app backend — schema version 42: quiz correctness without team bonuses, and limits
-- on the anonymous surveys.
--
-- Owner decisions (2026-12-02, "pick the most sensible"):
--
-- * **A quiz option is correct when its own points are above 0** (`answer_poll`). Until now the
--   amount decided it (`coalesce(team value, points) > 0`): a team row left at the editor's
--   default 0 made that team's RIGHT answer count as wrong (and locked it), and a positive team
--   value on a WRONG option made it right for that team. Now a team's value only changes the
--   amount: a positive value replaces the option's points for that team; 0 or no value means
--   the normal points. A wrong option (points 0) never awards and is never correct. The
--   publish-time sync (`save_poll_options`) is unchanged.
-- * **Survey answers are checked against the published survey** (`submit_survey`). Since schema
--   40 anyone with the app's anonymous session can submit, so the answers are cleaned with the
--   definition the editor published (`surveys.definition`, the shape src/lib/public/survey.ts
--   reads) before they are stored. Unknown keys are DROPPED rather than refused: an installed app
--   still running an older copy of the survey keeps the answers that still match. Choices must be
--   options of the question (a multiple choice keeps distinct known ids, at most its maximum);
--   ratings are integers 1–5 (or "na" when the question allows N/A), NPS integers 0–10, matrix
--   rows the question's items with a 1–5 rating (or "na"); free text is trimmed and cut at 2000
--   characters (`SURVEY_TEXT_ANSWER_MAX` in the app); an "Other" text (`<id>__other`) is kept only
--   when that question's Other choice is picked and `<id>__other` is not itself a question's id
--   (a real question id always wins). A maximum is read as the app reads it (JavaScript
--   `Number()`, `app_survey_max`: "2e0", "0x2" and ["2"] are 2). An empty submission →
--   `bad_answers`; a non-empty one with nothing left → `stale_answers` (the app runs an older
--   copy of the survey; an app published before schema 42 shows its "could not be sent"
--   error). Ids and texts are trimmed exactly as JavaScript's trim() does (`app_js_trim`), and
--   of two questions with one id only the first is checked. Required and conditional questions
--   stay the app's business (a hidden answer is still a valid answer).
-- * **At most 5000 responses per survey.** Past that, `submit_survey` raises `survey_full`
--   (22023; an app published before schema 42 shows its "could not be sent" error rather than a
--   false thank-you) and `survey_status` reports `full`. The survey row is locked while a
--   submission is counted and stored, so parallel submissions cannot overshoot the ceiling, and
--   the session's earlier submission is read under that lock (a same-session race answers
--   `already`, not `survey_full`).
-- * **`survey_report` is bounded.** Per survey: the total number of responses (`responses_total`),
--   the team tallies as before, and only the LATEST 1000 raw responses, with `truncated: true`
--   when there are more. "Latest" needs an order, so `survey_responses` gains `seq` (an identity
--   number). The report still returns the chosen responses in random-id order and never `seq`;
--   `survey_submissions` keeps no time and no number, so `seq` cannot pair an answer with a person.
--
-- Function signatures are unchanged. Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (42) on conflict (version) do nothing;

-- ── Quiz: correct = the option's own points ─────────────────────────────────
-- Answer a points-pool question by picking an option (as schema 41, with the rule above).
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
  v_team_points int;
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

  -- Schema 42: the option's own points decide whether it is right; a team's positive value
  -- only replaces the amount (0 or no value = the normal points).
  v_correct := coalesce(opt.points, 0) > 0;
  v_team_points := (opt.team_points ->> lower(btrim(coalesce(mine.team, ''))))::int;
  v_points := case
    when not v_correct then 0
    when coalesce(v_team_points, 0) > 0 then v_team_points
    else opt.points
  end;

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

-- ── Surveys: an order for "latest" ──────────────────────────────────────────
-- An identity number for picking the latest responses. Existing rows are numbered as stored.
alter table public.survey_responses add column if not exists seq bigint generated always as identity;
create index if not exists survey_responses_survey_seq_idx on public.survey_responses (survey_id, seq);

-- A string without the leading and trailing whitespace JavaScript's String.prototype.trim()
-- removes (tab, line feed, vertical tab, form feed, carriage return, space, no-break space,
-- U+FEFF, the Unicode space separators and U+2028/U+2029), so the ids the app reads with trim()
-- (src/lib/public/survey.ts) are the ids this side looks up. `btrim` only strips spaces, and
-- `\s` depends on the database locale. Internal.
create or replace function public.app_js_trim(p_value text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select regexp_replace(
    p_value,
    '^[\u0009-\u000d \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\u0009-\u000d \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$',
    '', 'g');
$$;
revoke all on function public.app_js_trim(text) from public, anon, authenticated;

-- Whether one survey score is valid: an integer lo–hi, or "na" when N/A is allowed. A CASE, so
-- the number is only read from a JSON number. Internal.
create or replace function public.app_survey_rating_ok(p_value jsonb, p_low int, p_high int, p_allow_na boolean)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when p_value = '"na"'::jsonb then coalesce(p_allow_na, false)
    when jsonb_typeof(p_value) = 'number' then
      (p_value #>> '{}')::numeric = trunc((p_value #>> '{}')::numeric)
      and (p_value #>> '{}')::numeric between p_low and p_high
    else false
  end;
$$;
revoke all on function public.app_survey_rating_ok(jsonb, int, int, boolean) from public, anon, authenticated;

-- A question's maximum as the app reads it (readQuestion in src/lib/public/survey.ts:
-- `typeof max === "number" ? max : Number(max)`, kept when finite and >= 1, then Math.round).
-- JavaScript Number(): a string is trimmed (app_js_trim) and read as a decimal literal
-- ("2e0", ".5e1", "02") or a 0x/0o/0b integer, "" is 0 and anything else NaN; true is 1; a
-- one-element array is its element's text ([2], ["2"]), so [true] is NaN; null is 0. Returns
-- null for no maximum (NaN, infinite or below 1), else the rounded count (halves up), capped
-- at 1000000 (more picks than that cannot fit in a submission, so a larger finite maximum
-- keeps everything, as no maximum does). Internal.
create or replace function public.app_survey_max(p_value jsonb, p_in_array boolean default false)
returns int
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v text;
  x float8;
  v_base int;
  v_acc numeric := 0;
begin
  case jsonb_typeof(p_value)
    when 'number' then
      v := p_value #>> '{}'; -- read below as a double, as JSON.parse does
    when 'boolean' then
      -- Number(true) = 1, but in an array it is the text "true", which is NaN.
      if p_in_array or p_value = 'false'::jsonb then
        return null;
      end if;
      return 1;
    when 'array' then
      -- Number([x]) = Number(String(x)); [] is 0 and several elements are NaN.
      if jsonb_array_length(p_value) <> 1 then
        return null;
      end if;
      return public.app_survey_max(p_value -> 0, true);
    when 'string' then
      v := public.app_js_trim(p_value #>> '{}');
      if v ~ '^0[xX][0-9a-fA-F]+$' or v ~ '^0[oO][0-7]+$' or v ~ '^0[bB][01]+$' then
        v_base := case lower(substr(v, 2, 1)) when 'x' then 16 when 'o' then 8 else 2 end;
        for i in 3 .. length(v) loop
          v_acc := least(v_acc * v_base + (strpos('0123456789abcdef', lower(substr(v, i, 1))) - 1), 1000000);
          exit when v_acc >= 1000000;
        end loop;
        return case when v_acc >= 1 then v_acc::int end;
      elsif v !~ '^[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?$' then
        return null; -- NaN ("Infinity" included: not finite either way)
      end if;
    else
      return null; -- null is 0, an object NaN
  end case;
  -- A decimal number (JSON or text) as a double, as JavaScript reads it.
  begin
    x := v::float8;
  exception when numeric_value_out_of_range then
    return null; -- Infinity in JavaScript (no maximum), or a tiny value below 1
  end;
  x := least(x, 1000000);
  if x < 1 then
    return null;
  end if;
  return floor(x + 0.5)::int; -- Math.round
end;
$$;
revoke all on function public.app_survey_max(jsonb, boolean) from public, anon, authenticated;

-- The answers of one submission that match the published survey (see the header). Internal:
-- only submit_survey calls it.
create or replace function public.app_survey_clean_answers(p_definition jsonb, p_answers jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  q jsonb;
  v_id text;
  v_type text;
  v_val jsonb;
  v_allow_na boolean;
  v_options text[];
  v_other text[];
  v_items text[];
  v_max int;
  v_item text;
  v_row jsonb;
  v_picked text[];
  v_text text;
  v_out jsonb := '{}'::jsonb;
  v_seen text[] := '{}';
  v_questions jsonb[];
  v_qids text[];
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    return v_out;
  end if;
  v_questions := array(
    select x.q
    from jsonb_array_elements(case when jsonb_typeof(p_definition -> 'steps') = 'array' then p_definition -> 'steps' else '[]'::jsonb end)
           with ordinality as s(step, step_no)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.step -> 'questions') = 'array' then s.step -> 'questions' else '[]'::jsonb end)
           with ordinality as x(q, q_no)
    -- As readSurveyDefinition: steps and questions without an id are skipped.
    where jsonb_typeof(s.step) = 'object' and jsonb_typeof(s.step -> 'id') = 'string' and public.app_js_trim(s.step ->> 'id') <> ''
      and jsonb_typeof(x.q) = 'object' and jsonb_typeof(x.q -> 'id') = 'string' and public.app_js_trim(x.q ->> 'id') <> ''
    order by s.step_no, x.q_no
  );
  -- Every defined question id: an "Other" text never takes a real question's key.
  v_qids := array(select public.app_js_trim(e ->> 'id') from unnest(v_questions) e);
  foreach q in array v_questions loop
    v_id := public.app_js_trim(q ->> 'id');
    -- A repeated question id: only the first question with it is checked, even when it
    -- rejected the answer (marked before the check, so a later twin cannot accept it).
    if v_id = any (v_seen) then
      continue;
    end if;
    v_seen := v_seen || v_id;
    v_val := p_answers -> v_id;
    if v_val is null then
      continue;
    end if;
    v_type := case when q ->> 'type' in ('single', 'multiple', 'rating', 'matrix', 'nps', 'text') then q ->> 'type' else 'text' end;
    v_allow_na := coalesce(q -> 'allow_na' = 'true'::jsonb, false);
    select coalesce(array_agg(public.app_js_trim(o ->> 'id')), '{}'),
           coalesce(array_agg(public.app_js_trim(o ->> 'id')) filter (where o -> 'other' = 'true'::jsonb), '{}')
      into v_options, v_other
    from jsonb_array_elements(case when jsonb_typeof(q -> 'options') = 'array' then q -> 'options' else '[]'::jsonb end) o
    where jsonb_typeof(o) = 'object' and jsonb_typeof(o -> 'id') = 'string' and public.app_js_trim(o ->> 'id') <> '';

    if v_type = 'single' then
      if jsonb_typeof(v_val) = 'string' and (v_val #>> '{}') = any (v_options) then
        v_out := v_out || jsonb_build_object(v_id, v_val);
      end if;
    elsif v_type = 'multiple' then
      v_max := public.app_survey_max(q -> 'max'); -- as readQuestion; null = no maximum
      if jsonb_typeof(v_val) = 'array' then
        select jsonb_agg(to_jsonb(k.e) order by k.ord) into v_row
        from (
          select d.e, d.ord
          from (
            select el #>> '{}' as e, min(t.ord) as ord
            from jsonb_array_elements(v_val) with ordinality as t(el, ord)
            where jsonb_typeof(el) = 'string'
            group by el #>> '{}'
          ) d
          where d.e = any (v_options)
          order by d.ord
          limit v_max -- null = no maximum
        ) k;
        if v_row is not null then
          v_out := v_out || jsonb_build_object(v_id, v_row);
        end if;
      end if;
    elsif v_type in ('rating', 'nps') then
      if (v_type = 'rating' and public.app_survey_rating_ok(v_val, 1, 5, v_allow_na))
         or (v_type = 'nps' and public.app_survey_rating_ok(v_val, 0, 10, false)) then
        v_out := v_out || jsonb_build_object(v_id, v_val);
      end if;
    elsif v_type = 'matrix' then
      if jsonb_typeof(v_val) = 'object' then
        v_items := array(
          select public.app_js_trim(i ->> 'id')
          from jsonb_array_elements(case when jsonb_typeof(q -> 'items') = 'array' then q -> 'items' else '[]'::jsonb end) i
          where jsonb_typeof(i) = 'object' and jsonb_typeof(i -> 'id') = 'string' and public.app_js_trim(i ->> 'id') <> ''
        );
        v_row := '{}'::jsonb;
        foreach v_item in array v_items loop
          if public.app_survey_rating_ok(v_val -> v_item, 1, 5, v_allow_na) then
            v_row := v_row || jsonb_build_object(v_item, v_val -> v_item);
          end if;
        end loop;
        if v_row <> '{}'::jsonb then
          v_out := v_out || jsonb_build_object(v_id, v_row);
        end if;
      end if;
    else -- text
      if jsonb_typeof(v_val) = 'string' then
        v_text := left(public.app_js_trim(v_val #>> '{}'), 2000);
        if v_text <> '' then
          v_out := v_out || jsonb_build_object(v_id, v_text);
        end if;
      end if;
    end if;

    -- "Other" text: only with that question's Other choice picked, and never at the key of a
    -- defined question (that question's own, checked answer wins, whichever comes first).
    if v_type in ('single', 'multiple') and cardinality(v_other) > 0 and v_out ? v_id
       and not ((v_id || '__other') = any (v_qids))
       and jsonb_typeof(p_answers -> (v_id || '__other')) = 'string' then
      -- Typed reads only: a value of the wrong kind picks nothing and never raises.
      v_picked := case
        when v_type = 'single' and jsonb_typeof(v_out -> v_id) = 'string' then array[v_out ->> v_id]
        when v_type = 'multiple' and jsonb_typeof(v_out -> v_id) = 'array' then array(
          select e #>> '{}' from jsonb_array_elements(v_out -> v_id) e where jsonb_typeof(e) = 'string')
        else '{}'::text[]
      end;
      if v_picked && v_other then
        v_text := left(public.app_js_trim(p_answers ->> (v_id || '__other')), 2000);
        if v_text <> '' then
          v_out := v_out || jsonb_build_object(v_id || '__other', v_text);
        end if;
      end if;
    end if;
  end loop;
  return v_out;
end;
$$;
revoke all on function public.app_survey_clean_answers(jsonb, jsonb) from public, anon, authenticated;

-- As schema 40, plus the answer check and the 5000-response ceiling.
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
  v_answers jsonb;
begin
  if uid is null or not public.is_trusted_attendee_session() then
    raise exception 'session_required' using errcode = '42501';
  end if;
  if p_survey_id is null or char_length(p_survey_id) not between 1 and 120 then
    raise exception 'bad_survey' using errcode = '22023';
  end if;

  -- Locked until this call ends: parallel submissions are counted one after the other.
  select * into s from public.surveys where survey_id = p_survey_id for no key update;
  -- Read only once the lock is held: a parallel submit from the same session that took the
  -- last slot has committed by now, so this one answers `already`, never `survey_full`.
  select * into prior from public.survey_submissions where user_id = uid and survey_id = p_survey_id;
  if prior.survey_id is not null then
    return jsonb_build_object('status', 'already', 'team', prior.team, 'points', prior.points, 'counted', prior.points > 0);
  end if;
  if s.survey_id is null or not s.open then
    raise exception 'survey_closed' using errcode = '22023';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or p_answers = '{}'::jsonb
     or octet_length(p_answers::text) > 100000 then
    raise exception 'bad_answers' using errcode = '22023';
  end if;
  if (select count(*) from public.survey_responses r where r.survey_id = p_survey_id) >= 5000 then
    raise exception 'survey_full' using errcode = '22023';
  end if;
  v_answers := public.app_survey_clean_answers(s.definition, p_answers);
  if v_answers = '{}'::jsonb then
    -- Answers were sent, but none matches the published survey: the app runs an older copy.
    raise exception 'stale_answers' using errcode = '22023';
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
  insert into public.survey_responses (survey_id, answers) values (p_survey_id, v_answers);

  return jsonb_build_object('status', 'submitted', 'team', v_team, 'points', v_points, 'counted', v_points > 0);
end;
$$;
revoke all on function public.submit_survey(text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_survey(text, jsonb) to authenticated;

-- Where the caller's session stands with one survey: {status: 'open' | 'submitted' | 'closed' |
-- 'full', team, points}. As schema 40, plus `full` (5000 responses).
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
  if (select count(*) from public.survey_responses r where r.survey_id = p_survey_id) >= 5000 then
    return jsonb_build_object('status', 'full', 'team', null, 'points', 0);
  end if;
  return jsonb_build_object('status', 'open', 'team', null, 'points', s.points);
end;
$$;
revoke all on function public.survey_status(text) from public, anon, authenticated;
grant execute on function public.survey_status(text) to authenticated;

-- As schema 40, but bounded: per survey the total number of responses, the team tallies and
-- only the latest 1000 responses (in random-id order), with `truncated` when there are more.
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
             'responses_total', n.total,
             'truncated', n.total > 1000,
             'responses', coalesce((
               select jsonb_agg(r.answers order by r.id)
               from (
                 select y.id, y.answers
                 from public.survey_responses y
                 where y.survey_id = s.survey_id
                 order by y.seq desc
                 limit 1000
               ) r), '[]'::jsonb)
           ) order by s.survey_id)
    from public.surveys s
    cross join lateral (select count(*)::int as total from public.survey_responses c where c.survey_id = s.survey_id) n), '[]'::jsonb);
end;
$$;
revoke all on function public.survey_report() from public, anon, authenticated;
grant execute on function public.survey_report() to authenticated;

commit;
