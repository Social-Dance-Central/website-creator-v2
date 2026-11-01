-- Festival app backend — schema version 7: reminders for bookmarked sessions.
--
-- An attendee with notifications on gets a push 10 minutes before every session
-- they bookmarked. The published app mirrors the attendee's device-local
-- bookmarks into public.bookmarks (schema 1; until now unused) while their push
-- subscription is registered, and the app server's minute timer claims and
-- sends the reminders (server/worker/templates/server/reminders.mjs,
-- dispatchDueReminders). Nothing here runs without the app server.
--
-- 1. Bookmark keys: `<schedule section id>/<session id>` — the published app
--    keeps bookmarks per schedule section, and a session id is only unique
--    inside its section. Mirrors BOOKMARK_KEY_RE in
--    server/shared/session-reminders.ts. NOT VALID: rows stored before schema 7
--    (none were written by any app) never abort the upgrade.
-- 2. Lookups by session (the dispatcher asks "who bookmarked these sessions?"):
--    an index on bookmarks.session_id. reminders_sent's primary key
--    (user_id, session_id) is what makes every reminder at most once.
-- 3. claim_session_reminders(): ONE statement that records a reminder for every
--    attendee who bookmarked one of the given sessions and has a push
--    subscription, skipping those already recorded, and returns only the rows
--    it inserted. The server sends exactly those, so a restart or a second
--    server instance never sends a reminder twice (the claim happens before the
--    send: a crash mid-send drops a reminder rather than repeating it).
--    Service role only (the app server); clients never see reminders_sent.
-- 4. Grants re-stated explicitly for every role (Supabase no longer grants new
--    objects to the API roles automatically): attendees read, add and delete
--    their OWN bookmarks under RLS; reminders_sent stays service-role only.
--    The per-attendee cap of 1000 bookmarks (schema 1 trigger) still applies.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (7) on conflict (version) do nothing;

-- ── 1. Bookmark keys ────────────────────────────────────────────────────────
alter table public.bookmarks drop constraint if exists bookmarks_session_key;
alter table public.bookmarks add constraint bookmarks_session_key check (
  session_id ~ '^[A-Za-z0-9_.:-]{1,100}/[A-Za-z0-9_.:-]{1,99}$'
) not valid;

-- ── 2. Who bookmarked a session ─────────────────────────────────────────────
create index if not exists bookmarks_session_id_idx on public.bookmarks (session_id);

-- ── 3. Claim the due reminders (app server only) ────────────────────────────
create or replace function public.claim_session_reminders(p_session_ids text[])
returns table (user_id uuid, session_id text)
language sql
volatile
set search_path = public, pg_temp
as $$
  insert into public.reminders_sent as r (user_id, session_id)
  select distinct b.user_id, b.session_id
  from public.bookmarks b
  where b.session_id = any (p_session_ids[1:200])
    and exists (select 1 from public.push_subscriptions s where s.user_id = b.user_id)
  on conflict on constraint reminders_sent_pkey do nothing
  returning r.user_id, r.session_id;
$$;
revoke all on function public.claim_session_reminders(text[]) from public, anon, authenticated;
grant execute on function public.claim_session_reminders(text[]) to service_role;

-- ── 4. Grants ───────────────────────────────────────────────────────────────
revoke all on public.bookmarks, public.reminders_sent from anon, authenticated;
grant select, insert, delete on public.bookmarks to authenticated;
grant select, insert, update, delete on public.bookmarks, public.reminders_sent to service_role;

commit;
