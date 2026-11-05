-- Festival app backend — schema version 10: announcement types (the in-app inbox).
--
-- 1. announcements.kind: 'info' (default), 'schedule' (a programme change) or 'urgent'.
--    The editor's composer picks it; the app's inbox, popup and banner show it, and the
--    push title carries it ("Urgent: …"). Existing rows become 'info' (the column is
--    added with that default), so nothing written before schema 10 changes meaning.
--    The list mirrors ANNOUNCEMENT_KINDS (server/shared/announcement-kinds.ts).
-- 2. Organizers may write the new column: the column-level insert/update grants are
--    re-stated with kind (never created_by or sent_at, as in schema 1).
-- 3. Reading is unchanged: everyone (anon included) reads PUBLISHED announcements
--    (publish_at <= now(), schema 1's announcements_published_read), which is what the
--    app's inbox lists — no session needed, so it works without push permission.
--    Apps published before schema 10 select explicit columns without kind and keep
--    working; apps published after it fall back to those columns on a schema-9 project.
-- 4. Grants re-stated explicitly for every role (Supabase no longer grants new
--    objects to the API roles automatically).
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (10) on conflict (version) do nothing;

-- ── 1. The announcement type ────────────────────────────────────────────────
alter table public.announcements add column if not exists kind text not null default 'info';
alter table public.announcements drop constraint if exists announcements_kind_check;
alter table public.announcements add constraint announcements_kind_check check (kind in ('info', 'schedule', 'urgent'));

-- ── 2 + 4. Grants ───────────────────────────────────────────────────────────
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to anon, authenticated;
grant insert (title, body, url, publish_at, kind) on public.announcements to authenticated;
grant update (title, body, url, publish_at, kind) on public.announcements to authenticated;
grant delete on public.announcements to authenticated;
grant select, insert, update, delete on public.announcements to service_role;

commit;
