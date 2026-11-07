-- Festival app backend — schema version 16: attendees run their own public profile.
--
-- The wristband's QR code opens the wearer's public profile (`public_profile()`, schema 2),
-- private by default since schema 6 ("making a profile public will be the attendee's own
-- choice once attendees can sign in"). With accounts (schemas 11–14) that choice is here:
--
-- 1. `attendees.public_name`: the name the profile shows (1–60 characters); unset = the
--    ticket name. The desk keeps `name` (the ticket holder, checked against an ID).
-- 2. `update_my_profile(p_public, p_name, p_instagram)`: the signed-in account's person
--    switches the profile on or off and sets the public name and Instagram (a handle, an
--    @handle or a profile link; empty clears it). Only a code-verified account session
--    linked to a person (`no_pass` otherwise); organizers still cannot publish anyone.
--    Returns the pass, as `my_festival_pass()` does.
-- 3. The pass carries profile_public, public_name and instagram, so the app shows the
--    switch and a preview.
-- 4. `public_profile()` returns the public name (else the ticket name); its columns stay
--    (servers published before schema 16 read them). `public_profile_card(id)` returns
--    everything the branded page shows as one object, the team included.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (16) on conflict (version) do nothing;

-- ── 1. The public name ──────────────────────────────────────────────────────
alter table public.attendees add column if not exists public_name text;
alter table public.attendees drop constraint if exists attendees_public_name_check;
alter table public.attendees add constraint attendees_public_name_check check (public_name is null or char_length(public_name) between 1 and 60);

-- ── 2. The attendee's own profile ───────────────────────────────────────────
create or replace function public.update_my_profile(p_public boolean default null, p_name text default null, p_instagram text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.app_account_user();
  mine uuid;
  v_name text := left(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 60);
  v_instagram text := btrim(coalesce(p_instagram, ''));
begin
  if uid is null then
    raise exception 'account_session_required' using errcode = '42501';
  end if;
  select id into mine from public.attendees where user_id = uid;
  if mine is null then
    raise exception 'no_pass' using errcode = '22023';
  end if;
  -- A profile link or an @handle becomes the handle.
  v_instagram := coalesce(substring(v_instagram from 'instagram\.com/([A-Za-z0-9._]{1,30})'), v_instagram);
  v_instagram := regexp_replace(v_instagram, '^@', '');
  if v_instagram = '' then
    v_instagram := null;
  elsif v_instagram !~ '^[A-Za-z0-9._]{1,30}$' then
    raise exception 'bad_instagram' using errcode = '22023';
  end if;
  update public.attendees set
    profile_public = coalesce(p_public, profile_public),
    public_name = v_name,
    instagram = v_instagram
  where id = mine;
  return public.app_pass_response(uid, false);
end;
$$;
revoke all on function public.update_my_profile(boolean, text, text) from public, anon, authenticated;
grant execute on function public.update_my_profile(boolean, text, text) to authenticated;

-- ── 3. The pass shows the profile ───────────────────────────────────────────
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
        'profile_public', a.profile_public,
        'public_name', a.public_name,
        'instagram', a.instagram,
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

-- ── 4. The public page: public name and team ────────────────────────────────
-- Same columns as schema 2 (a re-run of 0002 re-creates this signature; CREATE OR REPLACE
-- cannot change result columns), now with the public name.
create or replace function public.public_profile(p_wristband_id text)
returns table (name text, photo_url text, bio text, instagram text, website text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(a.public_name, a.name), a.photo_url, a.bio, a.instagram, a.website
  from public.attendees a
  where a.wristband_id = upper(p_wristband_id)
    and a.profile_public;
$$;
revoke all on function public.public_profile(text) from public, anon, authenticated;
grant execute on function public.public_profile(text) to anon, authenticated, service_role;

-- Everything the branded page shows, team included; null for a private or unknown band.
create or replace function public.public_profile_card(p_wristband_id text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'name', coalesce(a.public_name, a.name),
    'photo_url', a.photo_url,
    'bio', a.bio,
    'instagram', a.instagram,
    'website', a.website,
    'team', a.team
  )
  from public.attendees a
  where a.wristband_id = upper(p_wristband_id)
    and a.profile_public;
$$;
revoke all on function public.public_profile_card(text) from public, anon, authenticated;
grant execute on function public.public_profile_card(text) to anon, authenticated, service_role;

commit;
