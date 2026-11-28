-- Festival app backend — schema version 35: the "points pool" quiz (formerly the poll).
--
-- A `poll` section on a page asks a quiz question with named options; exactly which option
-- is "correct" is encoded by giving it points (a wrong option is worth 0). A SIGNED-IN
-- attendee account that has LINKED A PASS answers; a CORRECT answer adds points to their
-- profile — the SAME points_awards ledger a workshop scan writes to, so pool points flow
-- into the pass total and the team scoreboard automatically.
--
-- Points can depend on the attendee's TEAM: an option carries a base `points` for everyone
-- plus an optional `team_points` map (lower-cased team name → points) that overrides it for
-- members of that team. E.g. the mascot quiz gives 1 point for a correct answer, but 2 to
-- Eledancers on one question.
--
-- WRONG answers earn 0 and do NOT lock — the attendee can try again (the quiz points them
-- to hints). A CORRECT answer LOCKS: it awards once and the choice stands. A `poll_votes`
-- row is written only on a correct answer (idempotent), and the award is an ordinary
-- points_awards row tagged with `poll_ref` (a `(attendee_id, poll_ref)` unique index makes
-- it award-once).
--
-- The points are TRUSTED: they live here in `pool_options`, published by the editor's
-- organizer (`save_poll_options`) on publish, never sent by the answering client.
-- `answer_poll` reads the weight from `pool_options`, so an attendee cannot award
-- themselves points — nor can the UI reveal the answer, since it is never told the weights.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (35) on conflict (version) do nothing;

-- ── Trusted per-option point values ─────────────────────────────────────────
-- `poll_id` / `option_id` are the stable slugs the editor derives from the section and its
-- option labels (same ids as `poll_votes`). `points` is the base award for a correct answer
-- (0 = a wrong option); `team_points` overrides it per team (keys are lower-cased team
-- names). The editor's organizer publishes these; the answering attendee never sends them.
create table if not exists public.pool_options (
  poll_id text not null check (char_length(poll_id) between 1 and 120),
  option_id text not null check (char_length(option_id) between 1 and 120),
  points int not null default 0 check (points between 0 and 1000),
  team_points jsonb not null default '{}'::jsonb check (jsonb_typeof(team_points) = 'object'),
  label text check (label is null or char_length(label) between 1 and 200),
  updated_at timestamptz not null default now(),
  primary key (poll_id, option_id)
);

alter table public.pool_options enable row level security;
revoke all on public.pool_options from anon, authenticated;
grant select on public.pool_options to authenticated;
grant select, insert, update, delete on public.pool_options to service_role;
-- Organizers may read the published weights (e.g. to show them in the admin app).
-- Attendees never read this table directly — `answer_poll` (SECURITY DEFINER) reads it for
-- them, so the app is never told which option is correct. Writes go only through
-- `save_poll_options`.
drop policy if exists pool_options_organizer_select on public.pool_options;
create policy pool_options_organizer_select on public.pool_options
  for select to authenticated using ((select public.is_app_organizer()));

-- Replace the published option set for one poll: upsert the options given and drop any
-- option no longer present. Organizer-only (the editor signs in to the festival backend to
-- publish them, exactly like announcements and live scores). `team_points` keys are
-- lower-cased and values clamped to 0–1000.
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

  insert into public.pool_options (poll_id, option_id, points, team_points, label, updated_at)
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
         left(nullif(btrim(coalesce(opt ->> 'label', '')), ''), 200),
         now()
  from jsonb_array_elements(p_options) as opt
  where coalesce(opt ->> 'option_id', '') <> ''
    and char_length(opt ->> 'option_id') between 1 and 120
  on conflict (poll_id, option_id) do update
    set points = excluded.points, team_points = excluded.team_points, label = excluded.label, updated_at = now();

  delete from public.pool_options
  where poll_id = p_poll_id and not (option_id = any (v_ids));
end;
$$;
revoke all on function public.save_poll_options(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_poll_options(text, jsonb) to authenticated;

-- ── Pool awards ride the shared points ledger ───────────────────────────────
-- A pool award is an ordinary award (`kind = 'manual'`, which the schema-21 kind check
-- already accepts) tagged with the originating poll in `poll_ref`. Keying off `poll_ref`
-- instead of a new `kind` value keeps the bundle re-run safe (the older schema-21 kind
-- check runs before this migration every setup). The partial unique index makes a correct
-- answer award points at most once per attendee; admin manual awards (poll_ref null) are
-- untouched.
alter table public.points_awards add column if not exists poll_ref text;
create unique index if not exists points_awards_pool_once on public.points_awards (attendee_id, poll_ref) where poll_ref is not null;

-- Answer a points-pool quiz. Account-only AND pass-linked (points attach to an attendee).
-- Returns {status, option_id, points, total}:
--   'correct' — the chosen option earns points for this attendee (locked + awarded now);
--   'wrong'   — the option earns nothing; nothing is stored, the attendee may try again;
--   'already' — the attendee already answered correctly; the standing choice is returned.
-- The points depend on the attendee's team (`team_points` overriding the base `points`).
-- SECURITY DEFINER so it can read the trusted weight and write the award (attendees can
-- touch neither table directly), and so the app is never told which option is correct.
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
  v_prior text;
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

  -- Already answered correctly → locked. Return the standing choice and total, change nothing.
  select option_id into v_prior from public.poll_votes where user_id = uid and poll_id = p_poll_id;
  if v_prior is not null then
    return public.app_score_answer('already', mine, 0, jsonb_build_object('option_id', v_prior));
  end if;

  select * into opt from public.pool_options where poll_id = p_poll_id and option_id = p_option_id;
  if opt.option_id is null then
    raise exception 'invalid_option' using errcode = '22023';
  end if;

  -- The attendee's weight for this option: their team's override, else the base points.
  v_points := coalesce((opt.team_points ->> lower(btrim(coalesce(mine.team, ''))))::int, opt.points);

  -- A wrong option (no points for this attendee) is not recorded — they can try again.
  if coalesce(v_points, 0) <= 0 then
    return public.app_score_answer('wrong', mine, 0, jsonb_build_object('option_id', p_option_id));
  end if;

  -- Correct: lock the choice and award its points, both once.
  insert into public.poll_votes (user_id, poll_id, option_id)
  values (uid, p_poll_id, p_option_id)
  on conflict (user_id, poll_id) do nothing;

  insert into public.points_awards (attendee_id, points, reason, poll_ref)
  values (mine.id, v_points, left('pool:' || p_poll_id, 120), p_poll_id)
  on conflict (attendee_id, poll_ref) where poll_ref is not null do nothing;

  return public.app_score_answer('correct', mine, v_points, jsonb_build_object('option_id', p_option_id));
end;
$$;
revoke all on function public.answer_poll(text, text) from public, anon, authenticated;
grant execute on function public.answer_poll(text, text) to authenticated;

-- The pool replaces the vote: the old `cast_poll_vote` (which let a client write a vote with
-- no points and change it freely) is gone. `poll_votes` is now written only by `answer_poll`;
-- attendees keep own-row SELECT so the app can show their locked correct choice.
drop function if exists public.cast_poll_vote(text, text);
drop policy if exists poll_votes_own_insert on public.poll_votes;
drop policy if exists poll_votes_own_update on public.poll_votes;
drop policy if exists poll_votes_own_delete on public.poll_votes;
revoke insert, update, delete on public.poll_votes from authenticated;

commit;
