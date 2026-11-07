-- Festival app backend — schema version 14: one identity per person (tickets, accounts, wristbands).
--
-- A festival has three things that point at a person, and none of them is the person:
--
-- * TICKETS come from the ticketing platforms' lists (Ticket Tailor and others, each with
--   its own id format). Most carry an email; some share one (a buyer bought for friends);
--   some carry none. Invited guests have no ticket at all.
-- * ACCOUNTS (Accounts plugin, schema 11) are optional; an attendee may sign up with
--   another email than the one on their ticket.
-- * WRISTBANDS are attached at the entrance and can be replaced during the event (lost,
--   damaged), so they are never the source of truth either.
--
-- The person is `public.attendees`. Its `id` (uuid) is the internal id that points,
-- teams and every other feature key on; `ref` is a short code people can read out at
-- the desk (7 Crockford base32 characters, so it never looks like an 8-character
-- wristband code). A person holds 0..n tickets (`tickets`), at most one account
-- (`attendees.user_id`) and at most one wristband at a time (`attendees.wristband_id`,
-- with every change kept in `wristband_events`).
--
-- 1. Tickets. `import_tickets()` (organizers) takes a parsed ticket list for one source
--    and upserts it by (source, external_id): a re-import never duplicates, a ticket the
--    list marks void becomes void (never deleted), and with p_complete a ticket missing
--    from the list is flagged `missing_since` for review. A new ticket joins the person
--    with the same email AND the same name (a pass plus an add-on); otherwise it gets a
--    person of its own. p_dry_run returns the same report and changes nothing, so the
--    import preview and the import are one piece of code.
-- 2. Accounts. An account's candidates are the unlinked people whose contact email or a
--    valid ticket's email equals an email the account has PROVEN: its own (signed in
--    with an emailed code, schema 12) or one confirmed with `verify_email_claim()`.
--    `my_festival_pass()` links the single candidate automatically and otherwise lists
--    them (names and ticket types only) for `choose_my_ticket()`. `unlink_my_pass()`
--    ("Not me") remembers the refusal, and an account that refused once is never linked
--    automatically again. Without an email match: a code sent to the ticket's email
--    (`request_email_claim()`; the app server mails it with `take_email_claim()`), an
--    organizer's invite code for guests (`create_attendee_invite()` /
--    `redeem_attendee_invite()`), a short-lived pass QR staff scan at the entrance
--    (`create_pairing_token()` / `resolve_pairing_token()`), or the organizer
--    (`organizer_link_account()`). A ticket reference alone never links anyone: ticket
--    ids are not secret.
-- 3. Wristbands. `assign_wristband()` attaches a band and, when the person already wears
--    one, releases it with a reason; a lost or damaged band is blocked
--    (`wristband_blocks`) so it can never be attached again until an organizer unblocks
--    it. The attendees trigger enforces the block and records history for EVERY write,
--    including the direct table writes of apps published before schema 14.
-- 4. Organizer tools: `merge_attendees()`, `split_ticket()`, `organizer_accounts()`.
--
-- Existing rows: every attendee gets a `ref`; ONE-TIME (only while upgrading from a
-- schema before 14) each legacy `ticket_id` is copied to a `manual` ticket and
-- `checked_in_at` is taken from the attached wristband. `attendees.ticket_id` stays for
-- apps published before schema 14 and is not read by newer ones.
--
-- Errors carry a stable slug as the message (e.g. `wristband_taken`) and a SQLSTATE the
-- organizer client already maps: 42501 forbidden, 23505 conflict, 22023 invalid,
-- 23514 blocked, 54000 rate limited. Functions that must record a failed attempt return
-- a status instead of raising (a raise would roll the attempt counter back).
--
-- Idempotent: safe to run again.

begin;

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- A fresh, unused person ref: 7 characters of the wristband alphabet (35 random bits,
-- from the uuid's fully random bytes; byte 6 carries the uuid version).
create or replace function public.new_attendee_ref()
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  positions constant int[] := array[0, 1, 2, 3, 4, 5, 7];
  bytes bytea;
  candidate text;
  p int;
begin
  loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    candidate := '';
    foreach p in array positions loop
      candidate := candidate || substr(alphabet, (get_byte(bytes, p) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.attendees where ref = candidate);
  end loop;
  return candidate;
end;
$$;
revoke all on function public.new_attendee_ref() from public, anon, authenticated;
-- A column default runs with the inserting role's rights (organizers insert attendees).
grant execute on function public.new_attendee_ref() to authenticated, service_role;

-- An email as the schema stores it (trimmed, lower case), or null when it is not one.
create or replace function public.app_clean_email(p_email text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when e ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(e) between 3 and 320 then e end
  from (select lower(btrim(coalesce(p_email, ''))) as e) s;
$$;
revoke all on function public.app_clean_email(text) from public, anon, authenticated;
grant execute on function public.app_clean_email(text) to service_role;

-- A name for grouping tickets of one person: lower case, common accents folded,
-- whitespace collapsed. Null when empty.
create or replace function public.app_name_key(p_name text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select nullif(btrim(regexp_replace(
    translate(lower(coalesce(p_name, '')), 'áàâäãåāéèêëēíìîïīóòôöõøōúùûüūñçýÿšžł', 'aaaaaaaeeeeeiiiiiooooooouuuuuncyyszl'),
    '[[:space:]]+', ' ', 'g')), '');
$$;
revoke all on function public.app_name_key(text) from public, anon, authenticated;
grant execute on function public.app_name_key(text) to service_role;

-- A single-use token typed or scanned by people: upper case, spaces and hyphens
-- dropped, Crockford's aliases applied (I and L read as 1, O as 0).
create or replace function public.app_clean_token(p_token text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select translate(upper(regexp_replace(coalesce(p_token, ''), '[[:space:]-]+', '', 'g')), 'ILO', '110');
$$;
revoke all on function public.app_clean_token(text) from public, anon, authenticated;
grant execute on function public.app_clean_token(text) to service_role;

-- n random characters of the wristband alphabet (5 random bits each).
create or replace function public.app_random_token(p_length int)
returns text
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  bytes bytea := decode(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 'hex');
  out text := '';
  p int := 0;
begin
  while char_length(out) < p_length loop
    -- skip the version (6, 22) and variant (8, 24) bytes of the two uuids
    if p not in (6, 8, 22, 24) then
      out := out || substr(alphabet, (get_byte(bytes, p) % 32) + 1, 1);
    end if;
    p := p + 1;
    if p >= 32 then
      bytes := decode(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 'hex');
      p := 0;
    end if;
  end loop;
  return out;
end;
$$;
revoke all on function public.app_random_token(int) from public, anon, authenticated;

create or replace function public.app_token_hash(p_token text)
returns bytea
language sql
immutable
set search_path = public, pg_temp
as $$
  select sha256(convert_to(p_token, 'UTF8'));
$$;
revoke all on function public.app_token_hash(text) from public, anon, authenticated;

-- ── The person ──────────────────────────────────────────────────────────────
alter table public.attendees add column if not exists ref text;
alter table public.attendees add column if not exists kind text not null default 'manual';
alter table public.attendees add column if not exists user_id uuid;
alter table public.attendees add column if not exists linked_at timestamptz;
alter table public.attendees add column if not exists link_method text;
alter table public.attendees add column if not exists checked_in_at timestamptz;

update public.attendees set ref = public.new_attendee_ref() where ref is null;
alter table public.attendees alter column ref set default public.new_attendee_ref();
alter table public.attendees alter column ref set not null;

alter table public.attendees drop constraint if exists attendees_ref_format;
alter table public.attendees add constraint attendees_ref_format check (ref ~ '^[0-9A-HJKMNP-TV-Z]{7}$');
create unique index if not exists attendees_ref_key on public.attendees (ref);
alter table public.attendees drop constraint if exists attendees_kind_check;
alter table public.attendees add constraint attendees_kind_check check (kind in ('ticket', 'guest', 'door', 'manual'));
alter table public.attendees drop constraint if exists attendees_link_method_check;
alter table public.attendees add constraint attendees_link_method_check check (
  link_method is null or link_method in ('email_auto', 'email_chosen', 'email_code', 'claim_code', 'entrance_pair', 'organizer')
);
alter table public.attendees drop constraint if exists attendees_user_id_fkey;
alter table public.attendees add constraint attendees_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;
-- One account is one person.
create unique index if not exists attendees_user_id_key on public.attendees (user_id) where user_id is not null;
create index if not exists attendees_email_idx on public.attendees (email) where email is not null;

-- ── Tickets ─────────────────────────────────────────────────────────────────
create table if not exists public.ticket_imports (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  file_name text check (file_name is null or char_length(file_name) <= 200),
  complete boolean not null default false,
  report jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  attendee_id uuid not null references public.attendees (id) on delete cascade,
  -- 'tickettailor', 'other-platform', 'manual', …: ids are unique per source only.
  source text not null check (source ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  external_id text not null check (char_length(external_id) between 1 and 128),
  order_ref text check (order_ref is null or char_length(order_ref) <= 128),
  ticket_type text check (ticket_type is null or char_length(ticket_type) <= 120),
  holder_name text check (holder_name is null or char_length(holder_name) between 1 and 120),
  holder_email text check (holder_email is null or (holder_email = lower(holder_email) and char_length(holder_email) between 3 and 320 and position('@' in holder_email) > 1)),
  buyer_email text check (buyer_email is null or (buyer_email = lower(buyer_email) and char_length(buyer_email) between 3 and 320 and position('@' in buyer_email) > 1)),
  -- The email an account must prove to claim this ticket: the holder's, else the buyer's.
  match_email text generated always as (coalesce(holder_email, buyer_email)) stored,
  status text not null default 'valid' check (status in ('valid', 'void')),
  -- Set when a complete list of this source no longer has the ticket (refund?): review it.
  missing_since timestamptz,
  -- Set when an import changed the email of a ticket whose person has an account: review it.
  email_changed_at timestamptz,
  last_import_id uuid references public.ticket_imports (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_id)
);
create index if not exists tickets_attendee_idx on public.tickets (attendee_id);
create index if not exists tickets_match_email_idx on public.tickets (match_email) where match_email is not null;

create or replace function public.tickets_before_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.tickets_before_write() from public, anon, authenticated;
drop trigger if exists tickets_before_write on public.tickets;
create trigger tickets_before_write before insert or update on public.tickets
  for each row execute function public.tickets_before_write();

-- ── Wristband history and blocks ────────────────────────────────────────────
create table if not exists public.wristband_events (
  id bigint generated always as identity primary key,
  wristband_id text not null check (wristband_id ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  attendee_id uuid references public.attendees (id) on delete set null,
  -- Kept so the history still reads after the person is deleted.
  attendee_name text,
  action text not null check (action in ('attach', 'detach')),
  reason text check (reason is null or reason in ('lost', 'damaged', 'swap', 'mistake', 'merge', 'deleted')),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists wristband_events_wristband_idx on public.wristband_events (wristband_id, created_at);
create index if not exists wristband_events_attendee_idx on public.wristband_events (attendee_id, created_at);

-- A band that may not be attached again (reported lost or damaged, or voided).
create table if not exists public.wristband_blocks (
  wristband_id text primary key check (wristband_id ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  reason text not null check (reason in ('lost', 'damaged', 'void')),
  attendee_name text,
  blocked_at timestamptz not null default now(),
  blocked_by uuid default auth.uid() references auth.users (id) on delete set null
);

-- ── Account linking bookkeeping (no client access; functions only) ──────────
-- Extra emails an account proved with a code (its own email is proven by signing in).
create table if not exists public.account_emails (
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 320 and position('@' in email) > 1),
  verified_at timestamptz not null default now(),
  primary key (user_id, email)
);

-- "Not me": this account is never offered or linked to this person again automatically.
create table if not exists public.link_rejections (
  attendee_id uuid not null references public.attendees (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (attendee_id, user_id)
);

-- Single-use proofs: an emailed code for a ticket email, an organizer's invite for a
-- person, a pass QR shown at the entrance. Only hashes are kept, except an emailed
-- code's plain text until the app server takes it to send (take_email_claim).
create table if not exists public.claim_tokens (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('email_code', 'invite', 'pairing')),
  token_hash bytea not null,
  user_id uuid references auth.users (id) on delete cascade,
  attendee_id uuid references public.attendees (id) on delete cascade,
  email text,
  code text,
  attempts int not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists claim_tokens_hash_idx on public.claim_tokens (token_hash);
create index if not exists claim_tokens_user_idx on public.claim_tokens (user_id, kind, created_at);
create index if not exists claim_tokens_email_idx on public.claim_tokens (email, created_at) where email is not null;

-- Failed invite redemptions, for the per-account rate limit.
create table if not exists public.claim_failures (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists claim_failures_user_idx on public.claim_failures (user_id, created_at);

-- ── One-time backfill (only while upgrading from a schema before 14) ────────
do $$
begin
  if not exists (select 1 from public.app_schema_version where version >= 14) then
    insert into public.tickets (attendee_id, source, external_id, holder_name, holder_email)
    select a.id, 'manual', a.ticket_id, left(a.name, 120), a.email
    from public.attendees a
    where a.ticket_id is not null
    on conflict (source, external_id) do nothing;
    update public.attendees set checked_in_at = wristband_attached_at
    where wristband_id is not null and checked_in_at is null;
  end if;
end;
$$;

insert into public.app_schema_version (version) values (14) on conflict (version) do nothing;

-- ── Attendee bookkeeping: blocks, check-in, link stamps, ref ────────────────
-- SECURITY DEFINER so the block check sees wristband_blocks for every writer.
create or replace function public.attendees_before_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.wristband_attached_at := case when new.wristband_id is null then null else now() end;
  else
    new.ref := coalesce(old.ref, new.ref);
    if new.wristband_id is distinct from old.wristband_id then
      new.wristband_attached_at := case when new.wristband_id is null then null else now() end;
    else
      new.wristband_attached_at := old.wristband_attached_at;
    end if;
  end if;
  if new.wristband_id is not null
     and (tg_op = 'INSERT' or new.wristband_id is distinct from old.wristband_id)
     and exists (select 1 from public.wristband_blocks b where b.wristband_id = new.wristband_id) then
    raise exception 'wristband_blocked' using errcode = '23514',
      detail = (select reason from public.wristband_blocks where wristband_id = new.wristband_id);
  end if;
  -- Checked in = the first wristband; never undone. (Clients cannot write the column.)
  new.checked_in_at := coalesce(new.checked_in_at, case when tg_op = 'UPDATE' then old.checked_in_at end,
                                case when new.wristband_id is not null then now() end);
  if new.user_id is null then
    new.link_method := null;
    new.linked_at := null;
  elsif tg_op = 'INSERT' or new.user_id is distinct from old.user_id then
    new.linked_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.attendees_before_write() from public, anon, authenticated;
drop trigger if exists attendees_before_write on public.attendees;
create trigger attendees_before_write before insert or update on public.attendees
  for each row execute function public.attendees_before_write();

-- Every wristband change becomes history, whoever wrote it. Functions name the reason
-- with the transaction-local setting app.wristband_reason.
create or replace function public.attendees_wristband_history()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  why text := nullif(current_setting('app.wristband_reason', true), '');
begin
  if why is not null and why not in ('lost', 'damaged', 'swap', 'mistake', 'merge') then
    why := null;
  end if;
  if tg_op = 'DELETE' then
    if old.wristband_id is not null then
      insert into public.wristband_events (wristband_id, attendee_id, attendee_name, action, reason)
      values (old.wristband_id, null, old.name, 'detach', 'deleted');
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.wristband_id is not null and new.wristband_id is distinct from old.wristband_id then
    insert into public.wristband_events (wristband_id, attendee_id, attendee_name, action, reason)
    values (old.wristband_id, new.id, new.name, 'detach', why);
  end if;
  if new.wristband_id is not null and (tg_op = 'INSERT' or new.wristband_id is distinct from old.wristband_id) then
    insert into public.wristband_events (wristband_id, attendee_id, attendee_name, action, reason)
    values (new.wristband_id, new.id, new.name, 'attach', why);
  end if;
  return new;
end;
$$;
revoke all on function public.attendees_wristband_history() from public, anon, authenticated;
drop trigger if exists attendees_wristband_history on public.attendees;
create trigger attendees_wristband_history after insert or update of wristband_id or delete on public.attendees
  for each row execute function public.attendees_wristband_history();

-- ── Linking internals (not callable by clients) ─────────────────────────────
-- The caller's account when the session is a real account signed in with an emailed
-- code or link (never anonymous, never a password session: schema 12), else null.
create or replace function public.app_account_user()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.id
  from auth.users u
  where u.id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb
    and u.email is not null
    and u.email_confirmed_at is not null
    and coalesce(u.is_anonymous, false) = false;
$$;
revoke all on function public.app_account_user() from public, anon, authenticated;

-- The emails an account has proven: its own (confirmed) and any confirmed with a code.
create or replace function public.app_account_emails(p_user uuid)
returns setof text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select lower(u.email) from auth.users u
  where u.id = p_user and u.email is not null and u.email_confirmed_at is not null and coalesce(u.is_anonymous, false) = false
  union
  select e.email from public.account_emails e where e.user_id = p_user;
$$;
revoke all on function public.app_account_emails(uuid) from public, anon, authenticated;

-- The people an account may claim by email: unlinked, not refused by this account,
-- matching a proven email by contact email or by a valid ticket, and not a person
-- whose every ticket is void.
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
    and (
      a.email in (select e from emails)
      or exists (select 1 from public.tickets t
                 where t.attendee_id = a.id and t.status = 'valid' and t.match_email in (select e from emails))
    )
    and (
      not exists (select 1 from public.tickets t where t.attendee_id = a.id)
      or exists (select 1 from public.tickets t where t.attendee_id = a.id and t.status = 'valid')
    );
$$;
revoke all on function public.app_link_candidates(uuid, text) from public, anon, authenticated;

-- Link an account to its single candidate. Never for an account that already has a
-- person, nor for one that ever said "Not me" (it chooses for itself from then on).
-- Returns the linked person, or null.
create or replace function public.app_try_auto_link(p_user uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  ids uuid[];
begin
  if exists (select 1 from public.attendees where user_id = p_user)
     or exists (select 1 from public.link_rejections where user_id = p_user) then
    return null;
  end if;
  select array_agg(c) into ids from public.app_link_candidates(p_user) c;
  if coalesce(cardinality(ids), 0) <> 1 then
    return null;
  end if;
  begin
    update public.attendees set user_id = p_user, link_method = 'email_auto'
    where id = ids[1] and user_id is null;
    if not found then
      return null;
    end if;
  exception when unique_violation then
    -- Linked elsewhere at the same moment.
    return null;
  end;
  return ids[1];
end;
$$;
revoke all on function public.app_try_auto_link(uuid) from public, anon, authenticated;

-- What the attendee app shows: the account's person (if any) or its candidates.
create or replace function public.app_pass_response(p_user uuid, p_new_link boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'pass', (
      select jsonb_build_object(
        'attendee_id', a.id,
        'ref', a.ref,
        'name', a.name,
        'kind', a.kind,
        'wristband_id', a.wristband_id,
        'checked_in_at', a.checked_in_at,
        'link_method', a.link_method,
        'linked_at', a.linked_at,
        'tickets', coalesce((
          select jsonb_agg(jsonb_build_object('source', t.source, 'external_id', t.external_id, 'ticket_type', t.ticket_type, 'status', t.status)
                           order by t.status, t.created_at)
          from public.tickets t where t.attendee_id = a.id), '[]'::jsonb)
      )
      from public.attendees a where a.user_id = p_user
    ),
    'new_link', p_new_link,
    'candidates', case when exists (select 1 from public.attendees where user_id = p_user) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'attendee_id', a.id,
        'name', a.name,
        'ticket_types', coalesce((select jsonb_agg(t.ticket_type order by t.created_at) from public.tickets t
                                  where t.attendee_id = a.id and t.status = 'valid' and t.ticket_type is not null), '[]'::jsonb)
      ) order by a.name, a.id)
      from public.attendees a
      where a.id in (select c from public.app_link_candidates(p_user) c)), '[]'::jsonb) end
  );
$$;
revoke all on function public.app_pass_response(uuid, boolean) from public, anon, authenticated;

-- ── Attendee (account) functions ────────────────────────────────────────────
-- The signed-in account's festival pass, linking the single email match on the way.
create or replace function public.my_festival_pass()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  linked boolean;
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  -- Link first, read after: the reading statement must see the new link.
  linked := public.app_try_auto_link(uid) is not null;
  return public.app_pass_response(uid, linked);
end;
$$;
revoke all on function public.my_festival_pass() from public, anon, authenticated;
grant execute on function public.my_festival_pass() to authenticated;

-- "This one is me", among the candidates.
create or replace function public.choose_my_ticket(p_attendee_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if exists (select 1 from public.attendees where user_id = uid) then
    raise exception 'already_linked' using errcode = '23505';
  end if;
  if p_attendee_id is null or p_attendee_id not in (select c from public.app_link_candidates(uid) c) then
    raise exception 'not_your_ticket' using errcode = '42501';
  end if;
  begin
    update public.attendees set user_id = uid, link_method = 'email_chosen' where id = p_attendee_id and user_id is null;
  exception when unique_violation then
    raise exception 'already_linked' using errcode = '23505';
  end;
  return public.app_pass_response(uid, true);
end;
$$;
revoke all on function public.choose_my_ticket(uuid) from public, anon, authenticated;
grant execute on function public.choose_my_ticket(uuid) to authenticated;

-- "Not me": unlink, and never offer or auto-link this person to this account again.
create or replace function public.unlink_my_pass()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  mine uuid;
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  select id into mine from public.attendees where user_id = uid;
  if mine is not null then
    insert into public.link_rejections (attendee_id, user_id) values (mine, uid) on conflict do nothing;
    update public.attendees set user_id = null where id = mine;
  end if;
  return public.app_pass_response(uid, false);
end;
$$;
revoke all on function public.unlink_my_pass() from public, anon, authenticated;
grant execute on function public.unlink_my_pass() to authenticated;

-- "My ticket is under another email": ask for a code to that email. Always answers
-- the same (a claim id), so it never tells whether the email has a ticket; the code
-- is only kept for sending when an unlinked person matches it. Limits: 5 requests
-- per account per hour, 5 per email per day.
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
      and (a.email = e or exists (select 1 from public.tickets t where t.attendee_id = a.id and t.status = 'valid' and t.match_email = e))
  );
  insert into public.claim_tokens (id, kind, token_hash, user_id, email, code, expires_at)
  values (claim, 'email_code', public.app_token_hash(claim::text || ':' || digits), uid, e,
          case when sendable then digits end, now() + interval '15 minutes');
  return claim;
end;
$$;
revoke all on function public.request_email_claim(text) from public, anon, authenticated;
grant execute on function public.request_email_claim(text) to authenticated;

-- The app server takes a pending code ONCE to email it (nothing to send: no rows).
create or replace function public.take_email_claim(p_claim_id uuid)
returns table (email text, code text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  claim public.claim_tokens;
begin
  select c.* into claim from public.claim_tokens c
  where c.id = p_claim_id and c.kind = 'email_code' and c.code is not null and c.used_at is null and c.expires_at > now()
  for update;
  if not found then
    return;
  end if;
  update public.claim_tokens c set code = null where c.id = claim.id;
  email := claim.email;
  code := claim.code;
  return next;
end;
$$;
revoke all on function public.take_email_claim(uuid) from public, anon, authenticated;
grant execute on function public.take_email_claim(uuid) to service_role;

-- Check the emailed code. Returns {status: ok | wrong_code | expired | too_many_attempts,
-- pass, candidates}. On ok the email counts as the account's, and the single unlinked
-- person matching THAT email is linked (the attendee asked for it explicitly).
create or replace function public.verify_email_claim(p_email text, p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  e text := public.app_clean_email(p_email);
  claim public.claim_tokens;
  ids uuid[];
  linked boolean := false;
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  select * into claim from public.claim_tokens
  where kind = 'email_code' and user_id = uid and email = e and used_at is null and expires_at > now()
  order by created_at desc limit 1
  for update;
  if not found then
    return jsonb_build_object('status', 'expired');
  end if;
  if claim.attempts >= 5 then
    return jsonb_build_object('status', 'too_many_attempts');
  end if;
  if claim.token_hash is distinct from public.app_token_hash(claim.id::text || ':' || btrim(coalesce(p_code, ''))) then
    update public.claim_tokens set attempts = attempts + 1 where id = claim.id;
    return jsonb_build_object('status', case when claim.attempts + 1 >= 5 then 'too_many_attempts' else 'wrong_code' end);
  end if;
  update public.claim_tokens set used_at = now(), code = null where id = claim.id;
  insert into public.account_emails (user_id, email) values (uid, e) on conflict do nothing;
  if not exists (select 1 from public.attendees where user_id = uid) then
    select array_agg(c) into ids from public.app_link_candidates(uid, e) c;
    if coalesce(cardinality(ids), 0) = 1 then
      begin
        update public.attendees set user_id = uid, link_method = 'email_code' where id = ids[1] and user_id is null;
        linked := found;
      exception when unique_violation then
        linked := false;
      end;
    end if;
  end if;
  return jsonb_build_object('status', 'ok') || public.app_pass_response(uid, linked);
end;
$$;
revoke all on function public.verify_email_claim(text, text) from public, anon, authenticated;
grant execute on function public.verify_email_claim(text, text) to authenticated;

-- An organizer's invite for a person without a usable email (guests): a 12-character
-- code (60 random bits), valid p_days (1–90), replacing any earlier invite.
create or replace function public.create_attendee_invite(p_attendee_id uuid, p_days int default 30)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  token text := public.app_random_token(12);
  until timestamptz := now() + make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90));
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.attendees where id = p_attendee_id) then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  if exists (select 1 from public.attendees where id = p_attendee_id and user_id is not null) then
    raise exception 'attendee_linked' using errcode = '23505';
  end if;
  update public.claim_tokens set expires_at = now()
  where kind = 'invite' and attendee_id = p_attendee_id and used_at is null and expires_at > now();
  insert into public.claim_tokens (kind, token_hash, attendee_id, expires_at)
  values ('invite', public.app_token_hash(token), p_attendee_id, until);
  return jsonb_build_object('code', token, 'expires_at', until);
end;
$$;
revoke all on function public.create_attendee_invite(uuid, int) from public, anon, authenticated;
grant execute on function public.create_attendee_invite(uuid, int) to authenticated;

-- Redeem an invite. Returns {status: ok | invalid | already_linked | taken |
-- too_many_attempts, pass, candidates}. 10 failed tries per account per hour.
create or replace function public.redeem_attendee_invite(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  claim public.claim_tokens;
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if (select count(*) from public.claim_failures where user_id = uid and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('status', 'too_many_attempts');
  end if;
  if exists (select 1 from public.attendees where user_id = uid) then
    return jsonb_build_object('status', 'already_linked') || public.app_pass_response(uid, false);
  end if;
  select * into claim from public.claim_tokens
  where kind = 'invite' and token_hash = public.app_token_hash(public.app_clean_token(p_code))
    and used_at is null and expires_at > now()
  for update;
  if not found then
    insert into public.claim_failures (user_id) values (uid);
    return jsonb_build_object('status', 'invalid');
  end if;
  begin
    update public.attendees set user_id = uid, link_method = 'claim_code' where id = claim.attendee_id and user_id is null;
    if not found then
      return jsonb_build_object('status', 'taken');
    end if;
  exception when unique_violation then
    return jsonb_build_object('status', 'already_linked') || public.app_pass_response(uid, false);
  end;
  update public.claim_tokens set used_at = now() where id = claim.id;
  delete from public.link_rejections where attendee_id = claim.attendee_id and user_id = uid;
  return jsonb_build_object('status', 'ok') || public.app_pass_response(uid, true);
end;
$$;
revoke all on function public.redeem_attendee_invite(text) from public, anon, authenticated;
grant execute on function public.redeem_attendee_invite(text) to authenticated;

-- The pass QR: a 16-character token (80 random bits) valid 10 minutes, so a screenshot
-- is useless later. 30 per account per hour.
create or replace function public.create_pairing_token()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  token text := public.app_random_token(16);
  until timestamptz := now() + interval '10 minutes';
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  if (select count(*) from public.claim_tokens where kind = 'pairing' and user_id = uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too_many_requests' using errcode = '54000';
  end if;
  delete from public.claim_tokens where kind = 'pairing' and user_id = uid and expires_at < now() - interval '1 day';
  insert into public.claim_tokens (kind, token_hash, user_id, expires_at)
  values ('pairing', public.app_token_hash(token), uid, until);
  return jsonb_build_object('token', token, 'expires_at', until);
end;
$$;
revoke all on function public.create_pairing_token() from public, anon, authenticated;
grant execute on function public.create_pairing_token() to authenticated;

-- ── Organizer functions ─────────────────────────────────────────────────────
-- The account behind a scanned pass QR (null when unknown or expired).
create or replace function public.resolve_pairing_token(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  select user_id into uid from public.claim_tokens
  where kind = 'pairing' and token_hash = public.app_token_hash(public.app_clean_token(p_token)) and expires_at > now();
  if uid is null then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'user_id', u.id,
      'email', lower(u.email),
      'display_name', u.raw_user_meta_data ->> 'display_name',
      'attendee', (select jsonb_build_object('id', a.id, 'ref', a.ref, 'name', a.name, 'wristband_id', a.wristband_id)
                   from public.attendees a where a.user_id = u.id)
    )
    from auth.users u where u.id = uid
  );
end;
$$;
revoke all on function public.resolve_pairing_token(text) from public, anon, authenticated;
grant execute on function public.resolve_pairing_token(text) to authenticated;

-- Every attendee account (non-anonymous, confirmed) and the person it is linked to.
create or replace function public.organizer_accounts()
returns table (user_id uuid, email text, display_name text, created_at timestamptz, attendee_id uuid)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  return query
  select u.id, lower(u.email), u.raw_user_meta_data ->> 'display_name', u.created_at, a.id
  from auth.users u
  left join public.attendees a on a.user_id = u.id
  where u.email is not null and u.email_confirmed_at is not null and coalesce(u.is_anonymous, false) = false
  order by u.created_at desc;
end;
$$;
revoke all on function public.organizer_accounts() from public, anon, authenticated;
grant execute on function public.organizer_accounts() to authenticated;

-- An attendee row as the organizer screens read it.
create or replace function public.app_attendee_json(p_attendee_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select to_jsonb(a) - 'created_by' from public.attendees a where a.id = p_attendee_id;
$$;
revoke all on function public.app_attendee_json(uuid) from public, anon, authenticated;

-- Link an account to a person (desk, review list, or a scanned pass QR). p_replace
-- moves an existing link of either side; without it a conflict names the other side.
create or replace function public.organizer_link_account(p_attendee_id uuid, p_user_id uuid, p_method text default 'organizer', p_replace boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid;
  other_person text;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_method is null or p_method not in ('organizer', 'entrance_pair') then
    raise exception 'bad_method' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id and u.email is not null
                 and u.email_confirmed_at is not null and coalesce(u.is_anonymous, false) = false) then
    raise exception 'not_an_account' using errcode = '22023';
  end if;
  select user_id into current_user_id from public.attendees where id = p_attendee_id for update;
  if not found then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  if current_user_id = p_user_id then
    return public.app_attendee_json(p_attendee_id);
  end if;
  select name into other_person from public.attendees where user_id = p_user_id;
  if not p_replace and current_user_id is not null then
    raise exception 'attendee_linked' using errcode = '23505';
  end if;
  if not p_replace and other_person is not null then
    raise exception 'account_linked' using errcode = '23505', detail = other_person;
  end if;
  update public.attendees set user_id = null where user_id = p_user_id;
  update public.attendees set user_id = p_user_id, link_method = p_method where id = p_attendee_id;
  delete from public.link_rejections where attendee_id = p_attendee_id and user_id = p_user_id;
  return public.app_attendee_json(p_attendee_id);
end;
$$;
revoke all on function public.organizer_link_account(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.organizer_link_account(uuid, uuid, text, boolean) to authenticated;

create or replace function public.organizer_unlink_account(p_attendee_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  update public.attendees set user_id = null where id = p_attendee_id;
  if not found then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  return public.app_attendee_json(p_attendee_id);
end;
$$;
revoke all on function public.organizer_unlink_account(uuid) from public, anon, authenticated;
grant execute on function public.organizer_unlink_account(uuid) to authenticated;

-- Attach a wristband. When the person already wears one it is released with
-- p_replace_reason (lost / damaged block it for good; swap does not). A band on someone
-- else is a conflict naming them, unless p_move (a mistake at the desk) takes it over.
create or replace function public.assign_wristband(p_attendee_id uuid, p_wristband_id text, p_replace_reason text default null, p_move boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  band text := upper(btrim(coalesce(p_wristband_id, '')));
  person public.attendees;
  holder public.attendees;
  why text := coalesce(p_replace_reason, 'swap');
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if band !~ '^[0-9A-HJKMNP-TV-Z]{8}$' then
    raise exception 'bad_wristband' using errcode = '22023';
  end if;
  if why not in ('lost', 'damaged', 'swap') then
    raise exception 'bad_reason' using errcode = '22023';
  end if;
  select * into person from public.attendees where id = p_attendee_id for update;
  if not found then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  if person.wristband_id = band then
    return public.app_attendee_json(p_attendee_id);
  end if;
  if exists (select 1 from public.wristband_blocks where wristband_id = band) then
    raise exception 'wristband_blocked' using errcode = '23514',
      detail = (select reason from public.wristband_blocks where wristband_id = band);
  end if;
  select * into holder from public.attendees where wristband_id = band for update;
  if found then
    if not coalesce(p_move, false) then
      raise exception 'wristband_taken' using errcode = '23505', detail = holder.name;
    end if;
    perform set_config('app.wristband_reason', 'mistake', true);
    update public.attendees set wristband_id = null where id = holder.id;
  end if;
  if person.wristband_id is not null and why in ('lost', 'damaged') then
    insert into public.wristband_blocks (wristband_id, reason, attendee_name)
    values (person.wristband_id, why, person.name)
    on conflict (wristband_id) do update set reason = excluded.reason;
  end if;
  perform set_config('app.wristband_reason', case when person.wristband_id is null then '' else why end, true);
  update public.attendees set wristband_id = band where id = p_attendee_id;
  perform set_config('app.wristband_reason', '', true);
  return public.app_attendee_json(p_attendee_id);
end;
$$;
revoke all on function public.assign_wristband(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.assign_wristband(uuid, text, text, boolean) to authenticated;

-- Block a band (lost, damaged, void), taking it off whoever wears it. Returns the
-- wearer's attendee row, or null.
create or replace function public.report_wristband(p_wristband_id text, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  band text := upper(btrim(coalesce(p_wristband_id, '')));
  holder public.attendees;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if band !~ '^[0-9A-HJKMNP-TV-Z]{8}$' then
    raise exception 'bad_wristband' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in ('lost', 'damaged', 'void') then
    raise exception 'bad_reason' using errcode = '22023';
  end if;
  select * into holder from public.attendees where wristband_id = band for update;
  insert into public.wristband_blocks (wristband_id, reason, attendee_name)
  values (band, p_reason, holder.name)
  on conflict (wristband_id) do update set reason = excluded.reason;
  if holder.id is not null then
    perform set_config('app.wristband_reason', case when p_reason = 'void' then '' else p_reason end, true);
    update public.attendees set wristband_id = null where id = holder.id;
    perform set_config('app.wristband_reason', '', true);
    return public.app_attendee_json(holder.id);
  end if;
  return null;
end;
$$;
revoke all on function public.report_wristband(text, text) from public, anon, authenticated;
grant execute on function public.report_wristband(text, text) to authenticated;

create or replace function public.unblock_wristband(p_wristband_id text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  delete from public.wristband_blocks where wristband_id = upper(btrim(coalesce(p_wristband_id, '')));
end;
$$;
revoke all on function public.unblock_wristband(text) from public, anon, authenticated;
grant execute on function public.unblock_wristband(text) to authenticated;

-- One person entered twice (added at the door, then imported): keep p_keep, move
-- p_drop's tickets, wristband, account, history and missing details to it, delete
-- p_drop. Refused when both wear a band or both have an account.
create or replace function public.merge_attendees(p_keep uuid, p_drop uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  keep public.attendees;
  dropped public.attendees;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_keep is null or p_drop is null or p_keep = p_drop then
    raise exception 'bad_merge' using errcode = '22023';
  end if;
  select * into keep from public.attendees where id = p_keep for update;
  select * into dropped from public.attendees where id = p_drop for update;
  if keep.id is null or dropped.id is null then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  if keep.wristband_id is not null and dropped.wristband_id is not null then
    raise exception 'both_wristbands' using errcode = '23505';
  end if;
  if keep.user_id is not null and dropped.user_id is not null then
    raise exception 'both_accounts' using errcode = '23505';
  end if;
  -- Free the dropped row's unique band and account first, then hand them over.
  perform set_config('app.wristband_reason', 'merge', true);
  update public.attendees set wristband_id = null, user_id = null where id = p_drop;
  update public.attendees set
    wristband_id = coalesce(keep.wristband_id, dropped.wristband_id),
    user_id = coalesce(keep.user_id, dropped.user_id),
    link_method = case when keep.user_id is not null then keep.link_method else dropped.link_method end,
    checked_in_at = least(keep.checked_in_at, dropped.checked_in_at),
    email = coalesce(keep.email, dropped.email),
    photo_url = coalesce(keep.photo_url, dropped.photo_url),
    bio = coalesce(keep.bio, dropped.bio),
    instagram = coalesce(keep.instagram, dropped.instagram),
    website = coalesce(keep.website, dropped.website),
    kind = case when keep.kind = 'manual' then dropped.kind else keep.kind end,
    notes = left(nullif(concat_ws(E'\n', keep.notes, dropped.notes), ''), 2000)
  where id = p_keep;
  perform set_config('app.wristband_reason', '', true);
  -- Then everything else that points at the dropped row (its band history included).
  update public.tickets set attendee_id = p_keep where attendee_id = p_drop;
  update public.wristband_events set attendee_id = p_keep where attendee_id = p_drop;
  insert into public.link_rejections (attendee_id, user_id, created_at)
  select p_keep, user_id, created_at from public.link_rejections where attendee_id = p_drop
  on conflict do nothing;
  update public.claim_tokens set attendee_id = p_keep where attendee_id = p_drop;
  delete from public.attendees where id = p_drop;
  return public.app_attendee_json(p_keep);
end;
$$;
revoke all on function public.merge_attendees(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_attendees(uuid, uuid) to authenticated;

-- The opposite: a ticket grouped with the wrong person becomes a person of its own.
create or replace function public.split_ticket(p_ticket_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  t public.tickets;
  fresh uuid;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  select * into t from public.tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'ticket_gone' using errcode = '22023';
  end if;
  if (select count(*) from public.tickets where attendee_id = t.attendee_id) < 2 then
    raise exception 'only_ticket' using errcode = '22023';
  end if;
  insert into public.attendees (name, email, kind)
  values (coalesce(t.holder_name, 'Ticket ' || left(t.external_id, 100)), t.match_email, 'ticket')
  returning id into fresh;
  update public.tickets set attendee_id = fresh where id = p_ticket_id;
  return public.app_attendee_json(fresh);
end;
$$;
revoke all on function public.split_ticket(uuid) from public, anon, authenticated;
grant execute on function public.split_ticket(uuid) to authenticated;

-- Import one source's ticket list (at most 5000 rows). Each row: external_id
-- (required), holder_name, holder_email, buyer_email, ticket_type, order_ref, status
-- ('valid' default, or 'void'). Returns a report; p_dry_run changes nothing.
create or replace function public.import_tickets(
  p_source text, p_rows jsonb, p_file_name text default null, p_complete boolean default false, p_dry_run boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  max_rows constant int := 5000;
  import_id uuid := gen_random_uuid();
  r jsonb;
  i int := 0;
  ext text;
  v_name text;
  v_holder_email text;
  v_buyer_email text;
  v_type text;
  v_order text;
  v_status text;
  v_match text;
  t public.tickets;
  a_id uuid;
  ids uuid[];
  acct record;
  n_created_people int := 0;
  n_grouped int := 0;
  n_new int := 0;
  n_updated int := 0;
  n_unchanged int := 0;
  n_voided int := 0;
  n_revived int := 0;
  n_missing int := 0;
  n_missing_total int := 0;
  n_email_changed int := 0;
  n_bad_emails int := 0;
  n_linked int := 0;
  n_ambiguous int := 0;
  n_skipped int := 0;
  skipped jsonb := '[]'::jsonb;
  v_report jsonb;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_source is null or p_source !~ '^[a-z0-9][a-z0-9_-]{0,39}$' then
    raise exception 'bad_source' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'bad_rows' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > max_rows then
    raise exception 'too_many_rows' using errcode = '22023';
  end if;

  begin
    create temp table if not exists app_import_seen (external_id text primary key) on commit drop;
    create temp table if not exists app_import_touched (attendee_id uuid primary key) on commit drop;
    truncate app_import_seen, app_import_touched;

    insert into public.ticket_imports (id, source, file_name, complete)
    values (import_id, p_source, left(nullif(btrim(coalesce(p_file_name, '')), ''), 200), coalesce(p_complete, false));

    for r in select value from jsonb_array_elements(p_rows) loop
      i := i + 1;
      if jsonb_typeof(r) <> 'object' then
        n_skipped := n_skipped + 1;
        if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_object('row', i, 'reason', 'not_an_object'); end if;
        continue;
      end if;
      ext := nullif(btrim(coalesce(r ->> 'external_id', '')), '');
      if ext is null or char_length(ext) > 128 then
        n_skipped := n_skipped + 1;
        if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_object('row', i, 'reason', 'missing_id'); end if;
        continue;
      end if;
      v_status := lower(btrim(coalesce(r ->> 'status', 'valid')));
      if v_status = '' then v_status := 'valid'; end if;
      if v_status not in ('valid', 'void') then
        n_skipped := n_skipped + 1;
        if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_object('row', i, 'reason', 'bad_status', 'external_id', ext); end if;
        continue;
      end if;
      begin
        insert into app_import_seen (external_id) values (ext);
      exception when unique_violation then
        n_skipped := n_skipped + 1;
        if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_object('row', i, 'reason', 'duplicate_in_file', 'external_id', ext); end if;
        continue;
      end;
      v_name := left(nullif(btrim(regexp_replace(coalesce(r ->> 'holder_name', ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 120);
      v_holder_email := public.app_clean_email(r ->> 'holder_email');
      v_buyer_email := public.app_clean_email(r ->> 'buyer_email');
      if (v_holder_email is null and btrim(coalesce(r ->> 'holder_email', '')) <> '')
         or (v_buyer_email is null and btrim(coalesce(r ->> 'buyer_email', '')) <> '') then
        n_bad_emails := n_bad_emails + 1;
      end if;
      v_type := left(nullif(btrim(coalesce(r ->> 'ticket_type', '')), ''), 120);
      v_order := left(nullif(btrim(coalesce(r ->> 'order_ref', '')), ''), 128);
      v_match := coalesce(v_holder_email, v_buyer_email);

      select * into t from public.tickets where source = p_source and external_id = ext for update;
      if found then
        a_id := t.attendee_id;
        if (t.holder_name, t.holder_email, t.buyer_email, t.ticket_type, t.order_ref, t.status)
           is distinct from (v_name, v_holder_email, v_buyer_email, v_type, v_order, v_status) then
          n_updated := n_updated + 1;
          if t.status = 'valid' and v_status = 'void' then n_voided := n_voided + 1; end if;
          if t.status = 'void' and v_status = 'valid' then n_revived := n_revived + 1; end if;
          if t.match_email is distinct from v_match
             and exists (select 1 from public.attendees where id = a_id and user_id is not null) then
            n_email_changed := n_email_changed + 1;
            update public.tickets set email_changed_at = now() where id = t.id;
          end if;
          update public.tickets set
            holder_name = v_name, holder_email = v_holder_email, buyer_email = v_buyer_email,
            ticket_type = v_type, order_ref = v_order, status = v_status,
            missing_since = null, last_import_id = import_id
          where id = t.id;
          -- The list owns the name and email of a person made from this ticket alone.
          update public.attendees a set name = coalesce(v_name, a.name), email = v_match
          where a.id = a_id and a.kind = 'ticket'
            and (select count(*) from public.tickets x where x.attendee_id = a_id) = 1
            and (a.name, a.email) is distinct from (coalesce(v_name, a.name), v_match);
        else
          n_unchanged := n_unchanged + 1;
          update public.tickets set missing_since = null, last_import_id = import_id where id = t.id;
        end if;
      else
        a_id := null;
        -- Same email and same name: the same person (a pass plus an add-on).
        if v_match is not null and public.app_name_key(v_name) is not null then
          select array_agg(a.id) into ids from public.attendees a
          where a.email = v_match and public.app_name_key(a.name) = public.app_name_key(v_name);
          if coalesce(cardinality(ids), 0) = 1 then
            a_id := ids[1];
            n_grouped := n_grouped + 1;
          end if;
        end if;
        if a_id is null then
          insert into public.attendees (name, email, kind)
          values (coalesce(v_name, 'Ticket ' || left(ext, 100)), v_match, 'ticket')
          returning id into a_id;
          n_created_people := n_created_people + 1;
        end if;
        insert into public.tickets (attendee_id, source, external_id, order_ref, ticket_type, holder_name, holder_email, buyer_email, status, last_import_id)
        values (a_id, p_source, ext, v_order, v_type, v_name, v_holder_email, v_buyer_email, v_status, import_id);
        n_new := n_new + 1;
      end if;
      insert into app_import_touched (attendee_id) values (a_id) on conflict do nothing;
    end loop;

    if coalesce(p_complete, false) then
      update public.tickets set missing_since = now()
      where source = p_source and status = 'valid' and missing_since is null
        and external_id not in (select external_id from app_import_seen);
      get diagnostics n_missing = row_count;
    end if;
    select count(*) into n_missing_total from public.tickets
    where source = p_source and status = 'valid' and missing_since is not null;

    -- Accounts that already exist: link the single match, count the ambiguous ones.
    for acct in
      select distinct u.id
      from auth.users u
      where u.email is not null and u.email_confirmed_at is not null and coalesce(u.is_anonymous, false) = false
        and not exists (select 1 from public.attendees x where x.user_id = u.id)
        and lower(u.email) in (
          select a.email from public.attendees a join app_import_touched tt on tt.attendee_id = a.id where a.email is not null
          union
          select t2.match_email from public.tickets t2 join app_import_touched tt on tt.attendee_id = t2.attendee_id where t2.match_email is not null
        )
    loop
      if public.app_try_auto_link(acct.id) is not null then
        n_linked := n_linked + 1;
      elsif (select count(*) from public.app_link_candidates(acct.id)) > 1 then
        n_ambiguous := n_ambiguous + 1;
      end if;
    end loop;

    v_report := jsonb_build_object(
      'import_id', case when coalesce(p_dry_run, false) then null else import_id end,
      'dry_run', coalesce(p_dry_run, false),
      'rows', jsonb_array_length(p_rows),
      'people_created', n_created_people,
      'tickets_new', n_new,
      'tickets_grouped', n_grouped,
      'tickets_updated', n_updated,
      'tickets_unchanged', n_unchanged,
      'tickets_voided', n_voided,
      'tickets_revived', n_revived,
      'tickets_missing_now', n_missing,
      'tickets_missing_total', n_missing_total,
      'emails_changed', n_email_changed,
      'bad_emails', n_bad_emails,
      'accounts_linked', n_linked,
      'accounts_ambiguous', n_ambiguous,
      'skipped', n_skipped,
      'skipped_rows', skipped
    );
    update public.ticket_imports set report = v_report where id = import_id;

    if coalesce(p_dry_run, false) then
      raise exception 'sdc_dry_run' using errcode = 'P0001';
    end if;
  exception when raise_exception then
    if sqlerrm <> 'sdc_dry_run' then
      raise;
    end if;
  end;
  return v_report;
end;
$$;
revoke all on function public.import_tickets(text, jsonb, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.import_tickets(text, jsonb, text, boolean, boolean) to authenticated;

-- ── Row-level security and grants ───────────────────────────────────────────
alter table public.tickets enable row level security;
alter table public.ticket_imports enable row level security;
alter table public.wristband_events enable row level security;
alter table public.wristband_blocks enable row level security;
alter table public.account_emails enable row level security;
alter table public.link_rejections enable row level security;
alter table public.claim_tokens enable row level security;
alter table public.claim_failures enable row level security;
revoke all on public.tickets, public.ticket_imports, public.wristband_events, public.wristband_blocks,
  public.account_emails, public.link_rejections, public.claim_tokens, public.claim_failures
  from anon, authenticated;

-- Organizers read and correct tickets by hand (the import goes through import_tickets).
grant select, delete on public.tickets to authenticated;
grant insert (attendee_id, source, external_id, order_ref, ticket_type, holder_name, holder_email, buyer_email, status)
  on public.tickets to authenticated;
grant update (attendee_id, order_ref, ticket_type, holder_name, holder_email, buyer_email, status, missing_since, email_changed_at)
  on public.tickets to authenticated;
drop policy if exists tickets_organizer_select on public.tickets;
create policy tickets_organizer_select on public.tickets
  for select to authenticated using ((select public.is_app_organizer()));
drop policy if exists tickets_organizer_insert on public.tickets;
create policy tickets_organizer_insert on public.tickets
  for insert to authenticated with check ((select public.is_app_organizer()));
drop policy if exists tickets_organizer_update on public.tickets;
create policy tickets_organizer_update on public.tickets
  for update to authenticated using ((select public.is_app_organizer())) with check ((select public.is_app_organizer()));
drop policy if exists tickets_organizer_delete on public.tickets;
create policy tickets_organizer_delete on public.tickets
  for delete to authenticated using ((select public.is_app_organizer()));

-- Organizers read the import log, the wristband history and the blocks; only the
-- functions above write them.
grant select on public.ticket_imports, public.wristband_events, public.wristband_blocks to authenticated;
drop policy if exists ticket_imports_organizer_select on public.ticket_imports;
create policy ticket_imports_organizer_select on public.ticket_imports
  for select to authenticated using ((select public.is_app_organizer()));
drop policy if exists wristband_events_organizer_select on public.wristband_events;
create policy wristband_events_organizer_select on public.wristband_events
  for select to authenticated using ((select public.is_app_organizer()));
drop policy if exists wristband_blocks_organizer_select on public.wristband_blocks;
create policy wristband_blocks_organizer_select on public.wristband_blocks
  for select to authenticated using ((select public.is_app_organizer()));

-- The person's kind is the organizer's to set; ref, account link and check-in are not.
grant insert (kind), update (kind) on public.attendees to authenticated;

-- The app server (service_role) is granted explicitly on current Supabase projects (see 0003).
grant select, insert, update, delete on public.tickets, public.ticket_imports, public.wristband_events,
  public.wristband_blocks, public.account_emails, public.link_rejections, public.claim_tokens, public.claim_failures
  to service_role;
grant usage, select on all sequences in schema public to service_role;

commit;
