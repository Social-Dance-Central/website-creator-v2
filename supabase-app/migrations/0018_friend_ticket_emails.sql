-- Festival app backend — schema version 18: a buyer gives their friends' tickets to them.
--
-- One email often buys several tickets (a pass for a friend, a partner, a group). Every
-- such ticket matches the buyer's email, so before this only the buyer could claim them.
--
-- 1. `attendees.assigned_email`: the email the buyer gave this person's ticket to. When
--    set, it REPLACES the ticket emails for matching (`app_link_candidates()`): the friend
--    signing in with that email finds the ticket (linked by itself when it is their only
--    one), and the buyer's email no longer matches it. A re-import never touches it (the
--    ticket emails it overrides stay as the platform sent them). `assigned_by` /
--    `assigned_at` record who set it and when.
-- 2. `my_friend_tickets()`: for an account linked to its own person, the OTHER people
--    whose valid tickets (or contact email) match one of the account's proven emails:
--    name, ticket types, the email given (if any) and whether they are in the app yet.
-- 3. `set_friend_ticket_email(p_attendee_id, p_email)`: give one of those tickets to an
--    email (empty clears it). Only while that person has no app account (`already_linked`),
--    never one of the account's own emails (`own_email`); returns the list again.
-- 4. `request_email_claim()` ("my ticket is under another email") also sends a code for a
--    given ticket's email, and no longer for the buyer's email once a ticket is given away.
--
-- Nothing tells the buyer whether an email has an account: a friend shows as in the app
-- only after they sign in and the ticket links.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (18) on conflict (version) do nothing;

-- ── 1. The given email ──────────────────────────────────────────────────────
alter table public.attendees add column if not exists assigned_email text;
alter table public.attendees add column if not exists assigned_by uuid references auth.users (id) on delete set null;
alter table public.attendees add column if not exists assigned_at timestamptz;
alter table public.attendees drop constraint if exists attendees_assigned_email_check;
alter table public.attendees add constraint attendees_assigned_email_check
  check (assigned_email is null or (assigned_email = lower(assigned_email) and char_length(assigned_email) between 3 and 320 and position('@' in assigned_email) > 1));
create index if not exists attendees_assigned_email_idx on public.attendees (assigned_email) where assigned_email is not null;

-- The people an account may claim by email: unlinked, not refused by this account,
-- matching a proven email (the given email when the buyer set one; otherwise the
-- contact email or a valid ticket's email), and not a person whose every ticket is void.
create or replace function public.app_link_candidates(p_user uuid, p_email text default null)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with emails as (
    select e from public.app_account_emails(p_user) e where p_email is null or e = p_email
  )
  select a.id
  from public.attendees a
  where a.user_id is null
    and not exists (select 1 from public.link_rejections r where r.attendee_id = a.id and r.user_id = p_user)
    and case when a.assigned_email is not null then a.assigned_email in (select e from emails)
             else a.email in (select e from emails)
                  or exists (select 1 from public.tickets t
                             where t.attendee_id = a.id and t.status = 'valid' and t.match_email in (select e from emails)) end
    and (
      not exists (select 1 from public.tickets t where t.attendee_id = a.id)
      or exists (select 1 from public.tickets t where t.attendee_id = a.id and t.status = 'valid')
    );
$$;
revoke all on function public.app_link_candidates(uuid, text) from public, anon, authenticated;

-- ── 2. The buyer's other tickets ────────────────────────────────────────────
-- The people (other than the account's own) bought with one of its proven emails.
create or replace function public.app_friend_tickets(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with emails as (select e from public.app_account_emails(p_user) e)
  select coalesce(jsonb_agg(jsonb_build_object(
    'attendee_id', a.id,
    'name', a.name,
    'ticket_types', coalesce((select jsonb_agg(t.ticket_type order by t.created_at) from public.tickets t
                              where t.attendee_id = a.id and t.status = 'valid' and t.ticket_type is not null), '[]'::jsonb),
    'email', a.assigned_email,
    'in_app', a.user_id is not null
  ) order by a.name, a.id), '[]'::jsonb)
  from public.attendees a
  where exists (select 1 from public.attendees mine where mine.user_id = p_user)
    and a.user_id is distinct from p_user
    and exists (select 1 from public.tickets t where t.attendee_id = a.id and t.status = 'valid')
    and (a.email in (select e from emails)
         or exists (select 1 from public.tickets t where t.attendee_id = a.id and t.status = 'valid' and t.match_email in (select e from emails)));
$$;
revoke all on function public.app_friend_tickets(uuid) from public, anon, authenticated;

create or replace function public.my_friend_tickets()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  return public.app_friend_tickets(uid);
end;
$$;
revoke all on function public.my_friend_tickets() from public, anon, authenticated;
grant execute on function public.my_friend_tickets() to authenticated;

-- ── 3. Give a ticket to a friend's email ────────────────────────────────────
create or replace function public.set_friend_ticket_email(p_attendee_id uuid, p_email text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  e text := public.app_clean_email(p_email);
  linked uuid;
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.attendees where user_id = uid) then
    raise exception 'no_pass' using errcode = '22023';
  end if;
  if p_attendee_id is null or not exists (
    select 1 from jsonb_array_elements(public.app_friend_tickets(uid)) f where (f ->> 'attendee_id')::uuid = p_attendee_id
  ) then
    raise exception 'not_your_ticket' using errcode = '42501';
  end if;
  if btrim(coalesce(p_email, '')) <> '' and e is null then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  if e in (select x from public.app_account_emails(uid) x) then
    raise exception 'own_email' using errcode = '22023';
  end if;
  select user_id into linked from public.attendees where id = p_attendee_id for update;
  if linked is not null then
    raise exception 'already_linked' using errcode = '23505';
  end if;
  update public.attendees
  set assigned_email = e, assigned_by = case when e is null then null else uid end, assigned_at = case when e is null then null else now() end
  where id = p_attendee_id;
  return public.app_friend_tickets(uid);
end;
$$;
revoke all on function public.set_friend_ticket_email(uuid, text) from public, anon, authenticated;
grant execute on function public.set_friend_ticket_email(uuid, text) to authenticated;

-- ── 4. "My ticket is under another email" knows given tickets ───────────────
create or replace function public.request_email_claim(p_email text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  e text := public.app_clean_email(p_email);
  claim uuid := gen_random_uuid();
  digits text;
  sendable boolean;
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if e is null then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  if exists (select 1 from public.attendees where user_id = uid) then
    raise exception 'already_linked' using errcode = '23505';
  end if;
  if (select count(*) from public.claim_tokens where kind = 'email_code' and user_id = uid and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.claim_tokens where kind = 'email_code' and email = e and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many_requests' using errcode = '54000';
  end if;
  digits := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0');
  sendable := exists (
    select 1 from public.attendees a
    where a.user_id is null
      and case when a.assigned_email is not null then a.assigned_email = e
               else a.email = e or exists (select 1 from public.tickets t where t.attendee_id = a.id and t.status = 'valid' and t.match_email = e) end
  );
  insert into public.claim_tokens (id, kind, token_hash, user_id, email, code, expires_at)
  values (claim, 'email_code', public.app_token_hash(claim::text || ':' || digits), uid, e,
          case when sendable then digits end, now() + interval '15 minutes');
  return claim;
end;
$$;
revoke all on function public.request_email_claim(text) from public, anon, authenticated;
grant execute on function public.request_email_claim(text) to authenticated;

commit;
