-- Festival app backend — schema version 4: the registry of generated wristband codes.
--
-- Organizers generate wristband codes in the published app's /manage screen
-- (Codes tab) and send the batch to the wristband printer (CSV or a print sheet
-- of QR codes). Every code is recorded here first, so a code is never issued
-- twice across batches (primary key) and the scanner can tell a code from one of
-- our batches from anything else. `base_url` is the address printed in the QR
-- code (https://<app host>/<code>); it is kept per code because printed codes
-- can never change.
--
-- Codes follow src/lib/public/wristband-id.ts (8 Crockford base32 characters,
-- the last a check character; the check character is validated by the app).
-- Attaching a code to an attendee stays in public.attendees.wristband_id.

begin;

insert into public.app_schema_version (version) values (4) on conflict (version) do nothing;

create table if not exists public.wristband_codes (
  id text primary key check (id ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  batch text not null check (char_length(batch) between 1 and 80),
  base_url text not null check (char_length(base_url) <= 200 and base_url ~ '^https://[a-z0-9.-]+(:[0-9]+)?$'),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists wristband_codes_batch_idx on public.wristband_codes (batch);

alter table public.wristband_codes enable row level security;
revoke all on public.wristband_codes from anon, authenticated;
-- Organizers list, add and remove codes (a batch can be removed before it is
-- printed); never created_by or created_at (defaults own them).
grant select, delete on public.wristband_codes to authenticated;
grant insert (id, batch, base_url) on public.wristband_codes to authenticated;
-- The app server (service_role) must be granted explicitly on current Supabase projects (see 0003).
grant select, insert, update, delete on public.wristband_codes to service_role;

drop policy if exists wristband_codes_organizer_select on public.wristband_codes;
create policy wristband_codes_organizer_select on public.wristband_codes
  for select to authenticated using ((select public.is_app_organizer()));
drop policy if exists wristband_codes_organizer_insert on public.wristband_codes;
create policy wristband_codes_organizer_insert on public.wristband_codes
  for insert to authenticated with check ((select public.is_app_organizer()));
drop policy if exists wristband_codes_organizer_delete on public.wristband_codes;
create policy wristband_codes_organizer_delete on public.wristband_codes
  for delete to authenticated using ((select public.is_app_organizer()));

commit;
