-- Festival app backend — schema version 6: push and profile hardening (2026-10-31 audit).
--
-- 1. Push endpoints (SEC-APP-1): a subscription's endpoint must be one of the
--    browsers' push services — FCM (fcm.googleapis.com), Mozilla autopush
--    (*.push.services.mozilla.com), Apple (*.push.apple.com) or Windows WNS
--    (*.notify.windows.com). The app server POSTs to every stored endpoint, so
--    any other https URL made it send blind requests to a host of the
--    attendee's choosing. Mirrored by PUSH_ENDPOINT_RE in
--    server/worker/templates/express-server.mjs (which also deletes an older
--    row outside the list instead of sending to it) and in
--    src/lib/public/attendee-api.ts. Added NOT VALID: new and updated rows are
--    checked; rows stored before schema 6 are left for the server to drop.
-- 2. Announcement links (SEC-APP-14): a same-site path may not start with
--    "//" or "/\" and may not contain control characters (browsers drop tabs
--    and newlines from URLs, so "/<tab>/host" becomes "//host"): all three
--    open another site. An https:// link is unchanged. NOT VALID as above.
-- 3. Wristband profiles are private by default (SEC-APP-6, owner decision):
--    profile_public now defaults to false and organizers can no longer set it
--    (column grants revoked) — making a profile public will be the attendee's
--    own choice once attendees can sign in. ONE-TIME backfill: when a project
--    upgrades from a schema before 6, every existing profile becomes private.
--    The guard reads app_schema_version before version 6 is recorded, so
--    running this setup again later never undoes an attendee's opt-in.
--
-- No new tables or functions, so no new grants (service_role keeps schema 3's).
-- Idempotent: safe to run again.

begin;

-- ── 3a. One-time backfill (only while upgrading from a schema before 6) ─────
do $$
begin
  if not exists (select 1 from public.app_schema_version where version >= 6) then
    update public.attendees set profile_public = false where profile_public;
  end if;
end;
$$;

insert into public.app_schema_version (version) values (6) on conflict (version) do nothing;

-- ── 1. Push endpoints: the browsers' push services only ─────────────────────
alter table public.push_subscriptions drop constraint if exists push_subscriptions_endpoint_push_service;
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_push_service check (
  endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(:443)?/'
) not valid;

-- ── 2. Announcement links: an https link or a path of the app itself ────────
-- Replaces schema 1's inline column check (Postgres named it announcements_url_check).
alter table public.announcements drop constraint if exists announcements_url_check;
alter table public.announcements add constraint announcements_url_check check (
  url is null or (
    char_length(url) <= 2048
    and (url ~ '^https://' or (url ~ '^/' and url !~ '^/[/\\]' and url !~ '[[:cntrl:]]'))
  )
) not valid;

-- ── 3b. Profiles: private by default; organizers cannot publish them ────────
alter table public.attendees alter column profile_public set default false;
revoke insert (profile_public), update (profile_public) on public.attendees from authenticated;

commit;
