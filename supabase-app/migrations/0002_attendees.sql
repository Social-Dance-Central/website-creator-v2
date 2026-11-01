-- Festival app backend — schema version 2: attendees, tickets and wristbands.
--
-- An attendee is a person the organizers add (by hand or from the ticket list).
-- Each one may carry a ticket id (the ticketing platform's reference) and, once
-- scanned at the entrance, the id printed in the QR code on their wristband.
-- That QR code is also a link to the attendee's public profile page
-- (`https://<app host>/<wristband id>`), served by the published app through
-- `public_profile()` below. Only organizers see the table itself.
--
-- Wristband ids follow src/lib/public/wristband-id.ts: 8 Crockford base32
-- characters (digits and uppercase letters without I, L, O and U), stored in
-- canonical uppercase form. Keep the check constraint, that module and the
-- profile route in server/worker/templates/server/wristband-profile.mjs in step.

begin;

insert into public.app_schema_version (version) values (2) on conflict (version) do nothing;

-- ── Attendees ───────────────────────────────────────────────────────────────
create table if not exists public.attendees (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  -- For matching the ticketing platform's list; never shown on the public profile.
  email text check (email is null or (email = lower(email) and char_length(email) between 3 and 320 and position('@' in email) > 1)),
  ticket_id text unique check (ticket_id is null or char_length(ticket_id) between 1 and 64),
  wristband_id text unique check (wristband_id is null or wristband_id ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  -- Public profile (what the wristband link shows). profile_public off hides it entirely.
  profile_public boolean not null default true,
  photo_url text check (photo_url is null or (char_length(photo_url) <= 2048 and photo_url ~ '^https://')),
  bio text check (bio is null or char_length(bio) <= 500),
  instagram text check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  website text check (website is null or (char_length(website) <= 2048 and website ~ '^https://')),
  -- Organizer-only free text (e.g. "paid cash", "VIP").
  notes text check (notes is null or char_length(notes) <= 2000),
  wristband_attached_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists attendees_name_idx on public.attendees (lower(name));

-- Bookkeeping the client never sets: updated_at, and when a wristband was (re)attached.
create or replace function public.attendees_before_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.wristband_attached_at := case when new.wristband_id is null then null else now() end;
  elsif new.wristband_id is distinct from old.wristband_id then
    new.wristband_attached_at := case when new.wristband_id is null then null else now() end;
  else
    new.wristband_attached_at := old.wristband_attached_at;
  end if;
  return new;
end;
$$;
revoke all on function public.attendees_before_write() from public, anon, authenticated;
drop trigger if exists attendees_before_write on public.attendees;
create trigger attendees_before_write before insert or update on public.attendees
  for each row execute function public.attendees_before_write();

alter table public.attendees enable row level security;
revoke all on public.attendees from anon, authenticated;
-- Organizers manage attendees through the management screen of the published app
-- (their own JWT, so RLS is the gate). Column-level: never created_by or the
-- timestamps (the trigger owns them).
grant select, delete on public.attendees to authenticated;
grant insert (id, name, email, ticket_id, wristband_id, profile_public, photo_url, bio, instagram, website, notes)
  on public.attendees to authenticated;
grant update (name, email, ticket_id, wristband_id, profile_public, photo_url, bio, instagram, website, notes)
  on public.attendees to authenticated;
drop policy if exists attendees_organizer_select on public.attendees;
create policy attendees_organizer_select on public.attendees
  for select to authenticated using ((select public.is_app_organizer()));
drop policy if exists attendees_organizer_insert on public.attendees;
create policy attendees_organizer_insert on public.attendees
  for insert to authenticated with check ((select public.is_app_organizer()));
drop policy if exists attendees_organizer_update on public.attendees;
create policy attendees_organizer_update on public.attendees
  for update to authenticated using ((select public.is_app_organizer())) with check ((select public.is_app_organizer()));
drop policy if exists attendees_organizer_delete on public.attendees;
create policy attendees_organizer_delete on public.attendees
  for delete to authenticated using ((select public.is_app_organizer()));

-- ── Public profile (the wristband link) ─────────────────────────────────────
-- The only thing a visitor can learn from a wristband id: the public fields of a
-- public profile, by exact id. No listing, no email, no ticket, no notes.
-- SECURITY DEFINER with a pinned search_path; callers never read the table.
create or replace function public.public_profile(p_wristband_id text)
returns table (name text, photo_url text, bio text, instagram text, website text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.name, a.photo_url, a.bio, a.instagram, a.website
  from public.attendees a
  where a.wristband_id = upper(p_wristband_id)
    and a.profile_public;
$$;
revoke all on function public.public_profile(text) from public, anon, authenticated;
grant execute on function public.public_profile(text) to anon, authenticated, service_role;

commit;
