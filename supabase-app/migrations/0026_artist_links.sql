-- Festival app backend — schema version 26: an artist's link image on the public profile.
--
-- An artist's public profile (the wristband's QR page and the in-app card) can show a
-- clickable image box that opens the artist's own webpage: a promo banner, a show poster,
-- a "book us" card. Two pieces, both already private-by-default profile fields set by the
-- organizer (never the attendee), like photo_url since schema 2:
--
-- 1. `attendees.link_image_url`: the image shown in the box (an https URL; the app hosts no
--    uploads, so it points at an image hosted elsewhere). The webpage it links to is the
--    existing `website` column. The box shows only when BOTH are set, so a stray image with
--    no destination never appears.
-- 2. `public_profile_card()` returns `link_image` next to `website` (its columns are
--    unchanged otherwise). The branded page (wristband-profile.mjs) renders the box when the
--    card carries both; the schema-2 `public_profile()` table is left as it was (apps on a
--    project older than schema 16 read it and never had this field).
--
-- "Only for artists" is a desk choice, not a schema rule: `/manage` offers the Website and
-- Link image fields only when the person's ticket makes them an Artist (personTicketCategory),
-- so only artists ever get link_image_url set. The card simply shows whatever is stored.
--
-- 3. Organizers write the new column: the column-level insert/update grant is stated for it
--    (never profile_public, revoked from them since schema 6). Grants stated explicitly for
--    every role (Supabase no longer grants new objects automatically).
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (26) on conflict (version) do nothing;

-- ── 1. The link image ───────────────────────────────────────────────────────
alter table public.attendees add column if not exists link_image_url text;
alter table public.attendees drop constraint if exists attendees_link_image_url_check;
alter table public.attendees add constraint attendees_link_image_url_check
  check (link_image_url is null or char_length(link_image_url) between 1 and 2048);

-- Organizers set it, like website and photo_url (schema 2); the attendee never does.
grant insert (link_image_url), update (link_image_url) on public.attendees to authenticated;

-- ── 2. The public card returns it ───────────────────────────────────────────
-- Same shape as schema 16, with link_image added; null for a private or unknown band.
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
    'link_image', a.link_image_url,
    'team', a.team
  )
  from public.attendees a
  where a.wristband_id = upper(p_wristband_id)
    and a.profile_public;
$$;
revoke all on function public.public_profile_card(text) from public, anon, authenticated;
grant execute on function public.public_profile_card(text) to anon, authenticated, service_role;

commit;
