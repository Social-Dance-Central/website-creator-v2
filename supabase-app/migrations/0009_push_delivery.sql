-- Festival app backend — schema version 9: push delivery correctness (2026-11-02 re-audit).
--
-- 1. The push key of each subscription (R3-H3 / SEC-APP-2). A browser subscription
--    only works with the VAPID key pair it was made with. After "Regenerate push
--    keys", every subscription made with the old key is refused by its push service
--    (401/403), exactly like a server with the wrong VAPID private key. The app now
--    sends the push public key it subscribed with (push_public_key, the 87-character
--    base64url form of the 65-byte key), so the app server can tell the two apart:
--    a refused subscription made with ANOTHER key is stale and is deleted; only
--    refusals of subscriptions made with the CURRENT key can stop a pass. Rows stored
--    before schema 9 keep NULL (unknown) until the attendee's app opens again and
--    re-registers. register_push_subscription() gains p_push_public_key (default
--    null, so an app published before schema 9 keeps registering); the 4-argument
--    version is dropped, because PostgREST cannot choose between two overloads that
--    both accept the same named arguments.
-- 2. Reminders are claimed in bounded chunks (R3-H4 / SEC-APP-1).
--    claim_session_reminders() claimed EVERY due (attendee, session) row in one
--    statement, but the app server reads the claimed rows from one PostgREST
--    response, which Supabase caps at 1000 rows (and server.js at 1 MB): rows past
--    the cap were recorded as sent and never pushed. It now claims at most p_limit
--    rows (default 500, at most 1000), skipping rows already recorded, and the
--    server calls it again until a call returns fewer than it asked for. Each chunk
--    is claimed before it is sent, so a reminder is still sent at most once. An app
--    server published before schema 9 calls it without p_limit and gets the first
--    500; its next minute pass claims the rest.
-- 3. release_session_reminders(): the app server gives back claimed reminders it
--    delivered to NO ONE (the push services refused every send of the chunk, or the
--    attendees' subscriptions could not be loaded), so the next pass, still before
--    the session starts, retries them. Service role only. (Announcements are
--    released the same way by resetting sent_at, which the service role can do.)
-- 4. Grants re-stated explicitly for every role (Supabase no longer grants new
--    objects to the API roles automatically).
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (9) on conflict (version) do nothing;

-- ── 1. The push key each subscription was made with ─────────────────────────
alter table public.push_subscriptions add column if not exists push_public_key text;
alter table public.push_subscriptions drop constraint if exists push_subscriptions_push_public_key_format;
alter table public.push_subscriptions add constraint push_subscriptions_push_public_key_format check (
  push_public_key is null or push_public_key ~ '^[A-Za-z0-9_-]{87}$'
);

drop function if exists public.register_push_subscription(text, text, text, text);
create or replace function public.register_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null, p_push_public_key text default null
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
revoke all on function public.register_push_subscription(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.register_push_subscription(text, text, text, text, text) to authenticated;

-- ── 2. Claim due reminders in bounded chunks (app server only) ──────────────
drop function if exists public.claim_session_reminders(text[]);
create or replace function public.claim_session_reminders(p_session_ids text[], p_limit integer default 500)
returns table (user_id uuid, session_id text)
language sql
volatile
set search_path = public, pg_temp
as $$
  insert into public.reminders_sent as r (user_id, session_id)
  select b.user_id, b.session_id
  from public.bookmarks b
  where b.session_id = any (p_session_ids[1:200])
    and exists (select 1 from public.push_subscriptions s where s.user_id = b.user_id)
    and not exists (
      select 1 from public.reminders_sent done
      where done.user_id = b.user_id and done.session_id = b.session_id
    )
  order by b.session_id, b.user_id
  limit greatest(1, least(coalesce(p_limit, 500), 1000))
  on conflict on constraint reminders_sent_pkey do nothing
  returning r.user_id, r.session_id;
$$;
revoke all on function public.claim_session_reminders(text[], integer) from public, anon, authenticated;
grant execute on function public.claim_session_reminders(text[], integer) to service_role;

-- ── 3. Give back reminders that reached no one (app server only) ────────────
create or replace function public.release_session_reminders(p_user_ids uuid[], p_session_ids text[])
returns integer
language sql
volatile
set search_path = public, pg_temp
as $$
  with released as (
    delete from public.reminders_sent r
    using unnest(p_user_ids[1:1000], p_session_ids[1:1000]) as x (user_id, session_id)
    where r.user_id = x.user_id and r.session_id = x.session_id
    returning 1
  )
  select count(*)::integer from released;
$$;
revoke all on function public.release_session_reminders(uuid[], text[]) from public, anon, authenticated;
grant execute on function public.release_session_reminders(uuid[], text[]) to service_role;

-- ── 4. Grants ───────────────────────────────────────────────────────────────
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.reminders_sent to service_role;

commit;
