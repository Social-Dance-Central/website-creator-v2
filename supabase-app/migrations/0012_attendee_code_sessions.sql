-- Festival app backend — schema version 12: attendee rows refuse password sessions.
--
-- Schema 8 found that a PASSWORD pre-registration of an address survives its owner's
-- later code sign-in (GoTrue confirms the email when the owner verifies a code and
-- KEEPS the password), and closed that for organizers only: is_app_organizer()
-- requires an emailed-code ("otp") entry in the session's amr claim. Since schema 11
-- attendees have ACCOUNTS too, and the same trick works on them: someone signs up an
-- attendee's address with a password before the attendee's first sign-in; once the
-- attendee verifies a code or link, the attacker's password session is that account.
-- It could read the attendee's bookmarks and devices (endpoints, user agents), delete
-- or re-claim their push subscriptions, and register its own device to receive their
-- reminders.
--
-- 1. public.is_trusted_attendee_session(): true for an ANONYMOUS session (the default
--    attendee: no email, nothing to pre-register) and for a session established with
--    an emailed code or link (amr "otp": the published app's /auth/v1/verify always
--    issues it, for the code and for the link's token hash). A password session — or
--    any other non-anonymous one — is refused. The JWT is signed by the project, so
--    the claims cannot be forged.
-- 2. Every attendee-owned row requires it: the bookmarks and push_subscriptions
--    own-row policies, and register_push_subscription() (SECURITY DEFINER, acting for
--    the caller). A refused session sees no rows and changes none.
-- 3. Bounded push keys (coordinated with the app server, which reads subscriptions a
--    page at a time under a response-size cap): p256dh ≤ 100 characters (a P-256 key is
--    87 in base64url) and auth ≤ 32 (a 16-byte secret is 22). The endpoint keeps
--    schema 1's ≤ 1024 (Windows push channel URLs run past 512). Added NOT VALID: rows
--    stored before are never re-checked, so the upgrade cannot abort on them; the
--    attendee client (attendee-api.ts PUSH_P256DH_MAX / PUSH_AUTH_MAX) refuses longer
--    keys before calling.
-- 4. Grants re-stated explicitly for every role (Supabase no longer grants new objects
--    to the API roles automatically).
--
-- Organizer rights are unchanged (schema 8). Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (12) on conflict (version) do nothing;

-- ── 1. A trusted attendee session ───────────────────────────────────────────
create or replace function public.is_trusted_attendee_session()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
    or coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb;
$$;
revoke all on function public.is_trusted_attendee_session() from public, anon, authenticated;
grant execute on function public.is_trusted_attendee_session() to authenticated, service_role;

-- ── 2. Attendee-owned rows ──────────────────────────────────────────────────
drop policy if exists push_subscriptions_own_select on public.push_subscriptions;
create policy push_subscriptions_own_select on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_trusted_attendee_session()));
drop policy if exists push_subscriptions_own_insert on public.push_subscriptions;
create policy push_subscriptions_own_insert on public.push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_trusted_attendee_session()));
drop policy if exists push_subscriptions_own_update on public.push_subscriptions;
create policy push_subscriptions_own_update on public.push_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_trusted_attendee_session()))
  with check (user_id = (select auth.uid()) and (select public.is_trusted_attendee_session()));
drop policy if exists push_subscriptions_own_delete on public.push_subscriptions;
create policy push_subscriptions_own_delete on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_trusted_attendee_session()));

drop policy if exists bookmarks_own_select on public.bookmarks;
create policy bookmarks_own_select on public.bookmarks
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_trusted_attendee_session()));
drop policy if exists bookmarks_own_insert on public.bookmarks;
create policy bookmarks_own_insert on public.bookmarks
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_trusted_attendee_session()));
drop policy if exists bookmarks_own_delete on public.bookmarks;
create policy bookmarks_own_delete on public.bookmarks
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_trusted_attendee_session()));

-- Schema 11's registration (make room for a new device), now for trusted sessions only.
create or replace function public.register_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null, p_push_public_key text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  -- Keep in step with app_enforce_row_caps() (schema 1).
  cap constant int := 10;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not public.is_trusted_attendee_session() then
    raise exception 'sign in with an emailed code' using errcode = '42501';
  end if;
  -- A device new to this user (a new endpoint, or one re-claimed from another user,
  -- e.g. the device's previous anonymous identity) when they are at the cap: forget
  -- their least recently seen devices (keeping cap - 1), so the row fits.
  if not exists (select 1 from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()) then
    delete from public.push_subscriptions
    where id in (
      select id from public.push_subscriptions
      where user_id = auth.uid()
      order by last_seen_at desc, created_at desc
      offset cap - 1
    );
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, push_public_key)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, p_user_agent, p_push_public_key)
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        push_public_key = excluded.push_public_key,
        last_seen_at = now(),
        failed_count = 0;
end;
$$;

-- ── 3. Bounded push keys ────────────────────────────────────────────────────
alter table public.push_subscriptions drop constraint if exists push_subscriptions_key_lengths;
alter table public.push_subscriptions add constraint push_subscriptions_key_lengths check (
  char_length(p256dh) <= 100 and char_length(auth) <= 32
) not valid;

-- ── 4. Grants ───────────────────────────────────────────────────────────────
revoke all on function public.register_push_subscription(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.register_push_subscription(text, text, text, text, text) to authenticated;
revoke all on public.push_subscriptions, public.bookmarks from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, delete on public.bookmarks to authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.bookmarks to service_role;

commit;
