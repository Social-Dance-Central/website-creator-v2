-- Festival app backend — schema version 25: house announcements (Teams & scores).
--
-- 1. announcements.kind gains 'team': an announcement from one house of the Teams &
--    scores plugin. `team` is the house's name (the push title prefix and the app's
--    label, "Casa Fuego: Meet at the bar") and `team_color` its colour (the app paints
--    the label with it); both are copied from the page's teams when it is written, so a
--    house renamed later does not change what was sent. A 'team' row always has a name;
--    no other kind has one. The list mirrors ANNOUNCEMENT_KINDS
--    (server/shared/announcement-kinds.ts).
-- 2. `team_only`: the announcement goes to that house's members only. `team_keys` are the
--    names the house goes by (its id, short and full name, lower-cased: teamMatchKeys in
--    announcement-kinds.ts), matched against an attendee's `team` (schema 15) the way the
--    app's findTeam does. A member is a signed-in account linked to a person of the
--    house (`attendees.user_id`); a phone without an account, or an account in another
--    house, neither reads it nor gets its push.
-- 3. Reading: everyone still reads published announcements, but a team-only one only
--    by its members (`app_in_team(team_keys)`, security definer: the attendees table
--    stays closed to attendees). Organizers read everything (schema 1).
-- 4. Sending: `team_push_subscriptions(keys)` lists the push subscriptions of a house's
--    members for the app server (service role only). Apps published before schema 25
--    send a team-only announcement to EVERY phone: republish the app after running this.
-- 5. Organizers write the new columns: the column-level insert/update grants are
--    re-stated with them (never created_by or sent_at, as in schema 1). Grants re-stated
--    explicitly for every role (Supabase no longer grants new objects automatically).
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (25) on conflict (version) do nothing;

-- ── 1 + 2. The house and its audience ───────────────────────────────────────
alter table public.announcements add column if not exists team text;
alter table public.announcements add column if not exists team_color text;
alter table public.announcements add column if not exists team_keys text[] not null default '{}';
alter table public.announcements add column if not exists team_only boolean not null default false;

alter table public.announcements drop constraint if exists announcements_kind_check;
alter table public.announcements add constraint announcements_kind_check check (kind in ('info', 'schedule', 'urgent', 'team'));
alter table public.announcements drop constraint if exists announcements_team_check;
alter table public.announcements add constraint announcements_team_check check (
  (kind = 'team') = (team is not null)
  and (team is null or char_length(btrim(team)) between 1 and 80)
);
alter table public.announcements drop constraint if exists announcements_team_color_check;
alter table public.announcements add constraint announcements_team_color_check check (
  team_color is null
  or (char_length(team_color) <= 80 and team_color ~* '^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([0-9a-z.,%/ +-]{1,60}\))$')
);
alter table public.announcements drop constraint if exists announcements_team_keys_check;
alter table public.announcements add constraint announcements_team_keys_check check (
  cardinality(team_keys) <= 3
  and array_position(team_keys, null) is null
  and (kind = 'team' or cardinality(team_keys) = 0)
);
alter table public.announcements drop constraint if exists announcements_team_only_check;
alter table public.announcements add constraint announcements_team_only_check check (
  not team_only or (kind = 'team' and cardinality(team_keys) > 0)
);

-- Is the signed-in attendee a member of the house going by `p_keys`? An anonymous
-- visitor (no account linked to a person) never is.
create or replace function public.app_in_team(p_keys text[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and exists (
    select 1 from public.attendees a
    where a.user_id = auth.uid()
      and a.team is not null
      and lower(btrim(a.team)) = any (p_keys)
  );
$$;
revoke all on function public.app_in_team(text[]) from public, anon, authenticated;
grant execute on function public.app_in_team(text[]) to anon, authenticated, service_role;

-- ── 3. Reading ──────────────────────────────────────────────────────────────
drop policy if exists announcements_published_read on public.announcements;
create policy announcements_published_read on public.announcements
  for select to anon, authenticated using (
    publish_at <= now() and (not team_only or (select public.app_in_team(team_keys)))
  );

-- ── 4. Sending ──────────────────────────────────────────────────────────────
-- The push subscriptions of the house's members, in id order (as the app server reads
-- every subscription for an announcement to everyone).
create or replace function public.team_push_subscriptions(p_keys text[])
returns table (id uuid, endpoint text, p256dh text, auth text, failed_count int, push_public_key text)
language sql
stable
set search_path = public, pg_temp
as $$
  select s.id, s.endpoint, s.p256dh, s.auth, s.failed_count, s.push_public_key
  from public.push_subscriptions s
  where exists (
    select 1 from public.attendees a
    where a.user_id = s.user_id
      and a.team is not null
      and lower(btrim(a.team)) = any (p_keys)
  )
  order by s.id;
$$;
revoke all on function public.team_push_subscriptions(text[]) from public, anon, authenticated;
grant execute on function public.team_push_subscriptions(text[]) to service_role;

-- ── 5. Grants ───────────────────────────────────────────────────────────────
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to anon, authenticated;
grant insert (title, body, url, publish_at, kind, team, team_color, team_keys, team_only) on public.announcements to authenticated;
grant update (title, body, url, publish_at, kind, team, team_color, team_keys, team_only) on public.announcements to authenticated;
grant delete on public.announcements to authenticated;
grant select, insert, update, delete on public.announcements to service_role;

commit;
