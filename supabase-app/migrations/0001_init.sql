-- Festival app backend — schema version 1.
--
-- Runs in the FESTIVAL's own Supabase project (SQL editor), never in the
-- editor's database: these files are NOT under supabase/migrations, so the
-- editor's deploy never applies them. The editor ships the concatenation of
-- every file in this folder as supabase-app/setup.sql ("Copy setup SQL" in
-- Admin → App backend). Idempotent: safe to run again.
--
-- Who is who:
--   * attendees   — anonymous Supabase users (anonymous sign-ins) created by the
--                   published app; `auth.uid()` is the attendee. Role: authenticated.
--   * organizers  — real (non-anonymous) users who signed in with a confirmed
--                   email listed in app_organizers. They write announcements.
--   * the app server — the published site's server.js with the service key
--                   (Railway env APP_SUPABASE_SERVICE_KEY). Bypasses RLS; the
--                   only writer of delivery logs and reminder bookkeeping.
-- Every table has RLS on. Client roles get only the table privileges listed
-- here (Supabase grants ALL to anon/authenticated by default; it is revoked).

begin;

-- ── Schema version ──────────────────────────────────────────────────────────
create table if not exists public.app_schema_version (
  version int primary key,
  applied_at timestamptz not null default now()
);
insert into public.app_schema_version (version) values (1) on conflict (version) do nothing;

alter table public.app_schema_version enable row level security;
revoke all on public.app_schema_version from anon, authenticated;
grant select on public.app_schema_version to anon, authenticated;
drop policy if exists app_schema_version_read on public.app_schema_version;
create policy app_schema_version_read on public.app_schema_version
  for select to anon, authenticated using (true);

-- ── Organizers ──────────────────────────────────────────────────────────────
-- Emails allowed to manage announcements. No client access at all: add rows in
-- the SQL editor (setup.sql ends with the first one).
create table if not exists public.app_organizers (
  email text primary key
    check (email = lower(email) and char_length(email) between 3 and 320 and position('@' in email) > 1),
  added_at timestamptz not null default now()
);
alter table public.app_organizers enable row level security;
revoke all on public.app_organizers from anon, authenticated;

-- An organizer is a NON-anonymous user whose CONFIRMED email is listed above.
-- Reads auth.users (not just JWT claims) so an unconfirmed sign-up that merely
-- claims an organizer's address never qualifies. SECURITY DEFINER with a pinned
-- search_path: callers cannot read app_organizers or auth.users themselves.
create or replace function public.is_app_organizer()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1
      from auth.users u
      join public.app_organizers o on o.email = lower(u.email)
      where u.id = auth.uid()
        and u.email_confirmed_at is not null
        and coalesce(u.is_anonymous, false) = false
    );
$$;
revoke all on function public.is_app_organizer() from public, anon, authenticated;
grant execute on function public.is_app_organizer() to authenticated, service_role;

-- ── Push subscriptions ──────────────────────────────────────────────────────
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 12 and 1024 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) between 1 and 256),
  auth text not null check (char_length(auth) between 1 and 64),
  user_agent text check (user_agent is null or char_length(user_agent) <= 512),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  failed_count int not null default 0 check (failed_count >= 0)
);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
drop policy if exists push_subscriptions_own_select on public.push_subscriptions;
create policy push_subscriptions_own_select on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists push_subscriptions_own_insert on public.push_subscriptions;
create policy push_subscriptions_own_insert on public.push_subscriptions
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists push_subscriptions_own_update on public.push_subscriptions;
create policy push_subscriptions_own_update on public.push_subscriptions
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists push_subscriptions_own_delete on public.push_subscriptions;
create policy push_subscriptions_own_delete on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- A browser keeps its push endpoint when its anonymous session is lost (storage
-- cleared, reinstall), so the endpoint may already belong to an older attendee
-- row the caller cannot see. The endpoint URL is an unguessable capability
-- issued to this browser, so whoever presents it may (re)claim the row.
create or replace function public.register_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, p_user_agent)
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        last_seen_at = now(),
        failed_count = 0;
end;
$$;
revoke all on function public.register_push_subscription(text, text, text, text) from public, anon, authenticated;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;

-- ── Bookmarks (synced "my schedule") ────────────────────────────────────────
create table if not exists public.bookmarks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id text not null check (char_length(session_id) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (user_id, session_id)
);
alter table public.bookmarks enable row level security;
revoke all on public.bookmarks from anon, authenticated;
grant select, insert, delete on public.bookmarks to authenticated;
drop policy if exists bookmarks_own_select on public.bookmarks;
create policy bookmarks_own_select on public.bookmarks
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists bookmarks_own_insert on public.bookmarks;
create policy bookmarks_own_insert on public.bookmarks
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists bookmarks_own_delete on public.bookmarks;
create policy bookmarks_own_delete on public.bookmarks
  for delete to authenticated using (user_id = (select auth.uid()));

-- Anonymous sign-ins make accounts cheap; bound what one attendee can store.
create or replace function public.app_enforce_row_caps()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  existing int;
  cap int := case tg_table_name when 'bookmarks' then 1000 when 'push_subscriptions' then 10 end;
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
drop trigger if exists bookmarks_row_cap on public.bookmarks;
create trigger bookmarks_row_cap before insert on public.bookmarks
  for each row execute function public.app_enforce_row_caps();
drop trigger if exists push_subscriptions_row_cap on public.push_subscriptions;
create trigger push_subscriptions_row_cap before insert on public.push_subscriptions
  for each row execute function public.app_enforce_row_caps();

-- ── Announcements ───────────────────────────────────────────────────────────
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  body text check (body is null or char_length(body) <= 4000),
  -- An https link or a same-site path ("/schedule"); never javascript:/data:.
  url text check (url is null or (char_length(url) <= 2048 and (url ~ '^https://' or (url ~ '^/' and url !~ '^//')))),
  publish_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  -- Set by the app server once the push fan-out ran; organizers cannot touch it.
  sent_at timestamptz
);
create index if not exists announcements_publish_at_idx on public.announcements (publish_at desc);

alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to anon, authenticated;
-- Column-level: organizers write content and scheduling only (not created_by, sent_at).
grant insert (title, body, url, publish_at) on public.announcements to authenticated;
grant update (title, body, url, publish_at) on public.announcements to authenticated;
grant delete on public.announcements to authenticated;
drop policy if exists announcements_published_read on public.announcements;
create policy announcements_published_read on public.announcements
  for select to anon, authenticated using (publish_at <= now());
drop policy if exists announcements_organizer_read on public.announcements;
create policy announcements_organizer_read on public.announcements
  for select to authenticated using ((select public.is_app_organizer()));
drop policy if exists announcements_organizer_insert on public.announcements;
create policy announcements_organizer_insert on public.announcements
  for insert to authenticated with check ((select public.is_app_organizer()));
drop policy if exists announcements_organizer_update on public.announcements;
create policy announcements_organizer_update on public.announcements
  for update to authenticated using ((select public.is_app_organizer())) with check ((select public.is_app_organizer()));
drop policy if exists announcements_organizer_delete on public.announcements;
create policy announcements_organizer_delete on public.announcements
  for delete to authenticated using ((select public.is_app_organizer()));

-- ── Delivery log (written by the app server) ────────────────────────────────
create table if not exists public.announcement_deliveries (
  announcement_id uuid primary key references public.announcements (id) on delete cascade,
  sent int not null default 0 check (sent >= 0),
  failed int not null default 0 check (failed >= 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
alter table public.announcement_deliveries enable row level security;
revoke all on public.announcement_deliveries from anon, authenticated;
grant select on public.announcement_deliveries to authenticated;
drop policy if exists announcement_deliveries_organizer_read on public.announcement_deliveries;
create policy announcement_deliveries_organizer_read on public.announcement_deliveries
  for select to authenticated using ((select public.is_app_organizer()));

-- ── Bookmark reminders already sent (app server only) ───────────────────────
create table if not exists public.reminders_sent (
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id text not null check (char_length(session_id) between 1 and 200),
  sent_at timestamptz not null default now(),
  primary key (user_id, session_id)
);
alter table public.reminders_sent enable row level security;
revoke all on public.reminders_sent from anon, authenticated;

-- ── Live scores (Teams & scores scoreboard) ─────────────────────────────────
-- Organizers publish team points; every app reads them. (The current editor →
-- media CDN → server.js channel moves here in a later release.)
create table if not exists public.live_scores (
  team_id text primary key check (char_length(team_id) between 1 and 80),
  points numeric not null check (points between -1000000000 and 1000000000),
  updated_at timestamptz not null default now()
);
-- Single row: when the scoreboard was last published (one write per "Publish").
create table if not exists public.live_scores_meta (
  id int primary key default 1 check (id = 1),
  updated_at timestamptz not null default now()
);
alter table public.live_scores enable row level security;
alter table public.live_scores_meta enable row level security;
revoke all on public.live_scores, public.live_scores_meta from anon, authenticated;
grant select on public.live_scores, public.live_scores_meta to anon, authenticated;
grant insert, update, delete on public.live_scores, public.live_scores_meta to authenticated;
drop policy if exists live_scores_read on public.live_scores;
create policy live_scores_read on public.live_scores
  for select to anon, authenticated using (true);
drop policy if exists live_scores_organizer_insert on public.live_scores;
create policy live_scores_organizer_insert on public.live_scores
  for insert to authenticated with check ((select public.is_app_organizer()));
drop policy if exists live_scores_organizer_update on public.live_scores;
create policy live_scores_organizer_update on public.live_scores
  for update to authenticated using ((select public.is_app_organizer())) with check ((select public.is_app_organizer()));
drop policy if exists live_scores_organizer_delete on public.live_scores;
create policy live_scores_organizer_delete on public.live_scores
  for delete to authenticated using ((select public.is_app_organizer()));
drop policy if exists live_scores_meta_read on public.live_scores_meta;
create policy live_scores_meta_read on public.live_scores_meta
  for select to anon, authenticated using (true);
drop policy if exists live_scores_meta_organizer_insert on public.live_scores_meta;
create policy live_scores_meta_organizer_insert on public.live_scores_meta
  for insert to authenticated with check ((select public.is_app_organizer()));
drop policy if exists live_scores_meta_organizer_update on public.live_scores_meta;
create policy live_scores_meta_organizer_update on public.live_scores_meta
  for update to authenticated using ((select public.is_app_organizer())) with check ((select public.is_app_organizer()));
drop policy if exists live_scores_meta_organizer_delete on public.live_scores_meta;
create policy live_scores_meta_organizer_delete on public.live_scores_meta
  for delete to authenticated using ((select public.is_app_organizer()));

-- ── Health-check helper (app server only) ───────────────────────────────────
-- Lets the published app's /api/v1/app-backend/health confirm RLS is on for
-- every app table without SQL access. Reads only the catalog.
create or replace function public.app_rls_status()
returns table (table_name text, rls_enabled boolean)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select c.relname::text, c.relrowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p');
$$;
revoke all on function public.app_rls_status() from public, anon, authenticated;
grant execute on function public.app_rls_status() to service_role;

commit;
