-- Festival app backend — schema version 24: each team's private WhatsApp group.
--
-- An admin gives each team (house, faction) the invite link of its WhatsApp group in
-- the editor (Schedule → Teams, signed in to the festival project). The link is private:
-- no table grant, no public function. The signed-in attendee's pass
-- (`app_pass_response()`, so `my_festival_pass()` and the other pass calls) returns
-- `team_group_url`: the group of THEIR OWN team only, else null.
--
-- * `team_groups`: one row per team of the published schedule. `team_id` is the schedule's
--   team id; `names` are its lower-cased id, name and full name, matched against the
--   person's `attendees.team` (the import writes whichever the door list carries).
-- * `set_team_group(p_team_id, p_names, p_url)` (admins): saves, changes or clears (empty
--   URL) a team's link. Only a WhatsApp group invite (`https://chat.whatsapp.com/<code>`)
--   is accepted (`bad_group_link`); it is saved without its query string.
-- * `team_groups()` (admins): every saved link.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (24) on conflict (version) do nothing;

-- ── 1. The links ────────────────────────────────────────────────────────────
create table if not exists public.team_groups (
  team_id text primary key check (char_length(team_id) between 1 and 80),
  names text[] not null check (cardinality(names) between 1 and 3),
  url text not null check (url ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9]{10,40}$'),
  updated_at timestamptz not null default now()
);
create index if not exists team_groups_names on public.team_groups using gin (names);
alter table public.team_groups enable row level security;
revoke all on public.team_groups from anon, authenticated;
grant select, insert, update, delete on public.team_groups to service_role;

create or replace function public.set_team_group(p_team_id text, p_names text[], p_url text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_id text := nullif(btrim(coalesce(p_team_id, '')), '');
  v_names text[];
  v_code text := substring(btrim(coalesce(p_url, '')) from '^https://chat\.whatsapp\.com/(?:invite/)?([A-Za-z0-9]{10,40})/?(?:\?.*)?$');
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if v_id is null or char_length(v_id) > 80 then
    raise exception 'bad_team' using errcode = '22023';
  end if;
  if btrim(coalesce(p_url, '')) = '' then
    delete from public.team_groups where team_id = v_id;
    return jsonb_build_object('team_id', v_id, 'url', null);
  end if;
  if v_code is null then
    raise exception 'bad_group_link' using errcode = '22023';
  end if;
  select array_agg(distinct n) into v_names
  from (
    select left(lower(btrim(x)), 80) as n from unnest(array_prepend(v_id, coalesce(p_names, '{}'::text[]))) x
  ) s
  where n <> '';
  if cardinality(v_names) > 3 then
    raise exception 'bad_team' using errcode = '22023';
  end if;
  insert into public.team_groups (team_id, names, url, updated_at)
  values (v_id, v_names, 'https://chat.whatsapp.com/' || v_code, now())
  on conflict (team_id) do update set names = excluded.names, url = excluded.url, updated_at = excluded.updated_at;
  return jsonb_build_object('team_id', v_id, 'url', 'https://chat.whatsapp.com/' || v_code);
end;
$$;
revoke all on function public.set_team_group(text, text[], text) from public, anon, authenticated;
grant execute on function public.set_team_group(text, text[], text) to authenticated;

create or replace function public.team_groups()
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
  return coalesce((select jsonb_agg(jsonb_build_object('team_id', g.team_id, 'url', g.url) order by g.team_id) from public.team_groups g), '[]'::jsonb);
end;
$$;
revoke all on function public.team_groups() from public, anon, authenticated;
grant execute on function public.team_groups() to authenticated;

-- ── 2. The pass shows the person's own team group ───────────────────────────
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
        'team', a.team,
        'team_group_url', (
          select g.url from public.team_groups g
          where nullif(lower(btrim(a.team)), '') = any (g.names)
          order by g.team_id limit 1
        ),
        'profile_public', a.profile_public,
        'public_name', a.public_name,
        'instagram', a.instagram,
        'points', (select coalesce(sum(w.points), 0)::int from public.points_awards w where w.attendee_id = a.id),
        'wristband_id', a.wristband_id,
        'checked_in_at', a.checked_in_at,
        'link_method', a.link_method,
        'linked_at', a.linked_at,
        'tickets', coalesce((
          select jsonb_agg(jsonb_build_object('source', t.source, 'external_id', t.external_id, 'ticket_type', t.ticket_type, 'pass_kind', t.pass_kind, 'status', t.status)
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

commit;
