-- Festival app backend — schema version 31: attendee poll votes ("Name the mascot").
--
-- A `poll` section on a page asks a question and lists named options. A SIGNED-IN
-- attendee account (not an anonymous session) casts one vote per poll, and may change
-- it later. Votes live here, in the festival's own backend, keyed by the account's
-- `auth.uid()` so each attendee owns exactly one row per poll (primary key
-- `(user_id, poll_id)`). `cast_poll_vote()` upserts, so re-voting overwrites the
-- previous choice and refreshes `updated_at`.
--
-- Results are ADMIN-ONLY: attendees read only their own vote (to show which option
-- they picked); organizers read aggregated per-option tallies through
-- `poll_vote_counts()`. No public read of the tallies.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (31) on conflict (version) do nothing;

-- A real attendee ACCOUNT: signed in, non-anonymous, with an emailed-code (otp)
-- session. Anonymous browsers and organizers' plain sessions are excluded, so only
-- logged-in email accounts can vote. SECURITY INVOKER (reads the request JWT only).
create or replace function public.is_app_account()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb;
$$;
revoke all on function public.is_app_account() from public, anon, authenticated;
grant execute on function public.is_app_account() to authenticated, service_role;

-- ── Poll votes ──────────────────────────────────────────────────────────────
-- `poll_id` / `option_id` are stable slugs the editor derives from the poll section
-- and its option labels (e.g. 'name-the-wise-one' / 'owly'). One row per (account,
-- poll); the option can change.
create table if not exists public.poll_votes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  poll_id text not null check (char_length(poll_id) between 1 and 120),
  option_id text not null check (char_length(option_id) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, poll_id)
);
create index if not exists poll_votes_poll_idx on public.poll_votes (poll_id);

alter table public.poll_votes enable row level security;
revoke all on public.poll_votes from anon, authenticated;
grant select, insert, update, delete on public.poll_votes to authenticated;
-- The app server (service_role) is granted explicitly on current Supabase projects.
grant select, insert, update, delete on public.poll_votes to service_role;
-- Each attendee account manages only its own vote; no one reads another attendee's.
drop policy if exists poll_votes_own_select on public.poll_votes;
create policy poll_votes_own_select on public.poll_votes
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_app_account()));
drop policy if exists poll_votes_own_insert on public.poll_votes;
create policy poll_votes_own_insert on public.poll_votes
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_app_account()));
drop policy if exists poll_votes_own_update on public.poll_votes;
create policy poll_votes_own_update on public.poll_votes
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_app_account()))
  with check (user_id = (select auth.uid()) and (select public.is_app_account()));
drop policy if exists poll_votes_own_delete on public.poll_votes;
create policy poll_votes_own_delete on public.poll_votes
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_app_account()));

-- Bound how many distinct polls one attendee can store a vote for (a client could
-- otherwise insert rows for thousands of fabricated poll ids). Re-voting an existing
-- poll updates in place and never trips the cap. Re-declares the shared function to
-- add the `poll_votes` arm, keeping the bookmarks/push_subscriptions arms.
create or replace function public.app_enforce_row_caps()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  existing int;
  cap int := case tg_table_name
    when 'bookmarks' then 1000
    when 'push_subscriptions' then 10
    when 'poll_votes' then 200
  end;
begin
  -- Re-registering a known endpoint (register_push_subscription's upsert) adds no row.
  -- (Nested, not AND-ed: `new.endpoint` only exists on push_subscriptions.)
  if tg_table_name = 'push_subscriptions' then
    if exists (select 1 from public.push_subscriptions where endpoint = to_jsonb(new) ->> 'endpoint') then
      return new;
    end if;
  end if;
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into existing using new.user_id;
  if existing >= cap then
    raise exception '% limit reached', tg_table_name using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke all on function public.app_enforce_row_caps() from public, anon, authenticated;
drop trigger if exists poll_votes_row_cap on public.poll_votes;
create trigger poll_votes_row_cap before insert on public.poll_votes
  for each row execute function public.app_enforce_row_caps();

-- Cast or change the caller's vote on one poll. Account-only; upserts on the primary
-- key so a second call replaces the earlier choice. SECURITY INVOKER: the own-row
-- policies and the row-cap trigger still authorize and bound the write.
create or replace function public.cast_poll_vote(p_poll_id text, p_option_id text)
returns void
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_account() then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if p_poll_id is null or char_length(p_poll_id) not between 1 and 120
     or p_option_id is null or char_length(p_option_id) not between 1 and 120 then
    raise exception 'bad_vote' using errcode = '22023';
  end if;
  insert into public.poll_votes (user_id, poll_id, option_id)
  values (auth.uid(), p_poll_id, p_option_id)
  on conflict (user_id, poll_id) do update
    set option_id = excluded.option_id, updated_at = now();
end;
$$;
revoke all on function public.cast_poll_vote(text, text) from public, anon, authenticated;
grant execute on function public.cast_poll_vote(text, text) to authenticated;

-- Aggregated tallies for the admin app's Stats tab. Organizer-only; returns one entry
-- per option that has received at least one vote: [{poll_id, option_id, votes}].
create or replace function public.poll_vote_counts()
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
    select jsonb_agg(
             jsonb_build_object('poll_id', v.poll_id, 'option_id', v.option_id, 'votes', v.votes)
             order by v.poll_id, v.votes desc, v.option_id)
    from (
      select poll_id, option_id, count(*)::int as votes
      from public.poll_votes
      group by poll_id, option_id
    ) v), '[]'::jsonb);
end;
$$;
revoke all on function public.poll_vote_counts() from public, anon, authenticated;
grant execute on function public.poll_vote_counts() to authenticated;

commit;
