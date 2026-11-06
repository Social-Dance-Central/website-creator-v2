-- Festival app backend — schema version 11: attendee accounts (Accounts plugin).
--
-- Attendees may sign in with their email (an emailed code or link, like organizers)
-- so their notifications and bookmarks follow them across devices. An account is an
-- ordinary non-anonymous user of this project: the published app signs in with
-- POST /auth/v1/otp (create_user: true, so the first sign-in IS the sign-up) and
-- /auth/v1/verify, and keeps the display name in the user's metadata. Nothing new
-- is stored per account: push subscriptions and bookmarks are already keyed by
-- auth.uid(), so a device that signs in re-registers its push subscription
-- (register_push_subscription re-claims the endpoint for the new user) and adds its
-- bookmarks to the account's. Every device of an account then gets every
-- announcement and every reminder (owner rule: rather too many notifications than
-- too few).
--
-- 1. A new device is never refused. Until now the 11th subscription of one user was
--    refused by the row cap ("push_subscriptions limit reached"), which an account
--    used on many phones (or one phone reinstalled many times) would hit.
--    register_push_subscription() now first drops the user's least recently seen
--    subscriptions so the new one fits under the cap of 10. Direct inserts (the
--    table grant) still meet the cap trigger unchanged.
-- 2. Grants re-stated explicitly for every role (Supabase no longer grants new
--    objects to the API roles automatically).
--
-- Organizer rights are unchanged: is_app_organizer() still needs an app_organizers
-- listing AND an emailed-code session (schema 8), whichever screen signed in.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (11) on conflict (version) do nothing;

-- ── 1. Make room for a new device ───────────────────────────────────────────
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

-- ── 2. Grants ───────────────────────────────────────────────────────────────
revoke all on function public.register_push_subscription(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.register_push_subscription(text, text, text, text, text) to authenticated;

commit;
