-- Festival app backend — schema version 8: organizers must sign in with an emailed code.
--
-- Until schema 7 an organizer was any confirmed, non-anonymous user whose email is
-- listed in app_organizers. "Confirmed" does not prove that the person holding the
-- session controls the mailbox (checked on GoTrue v2.197.0, the auth server
-- Supabase ships today):
--   * Someone signs up a listed address with a PASSWORD before the organizer's
--     first sign-in. When the real organizer later signs in with a code, GoTrue
--     confirms the email and KEEPS that password, so the attacker's password
--     sign-in is then a confirmed, listed user.
--   * With "Confirm email" off (`mailer_autoconfirm`), a password sign-up of a
--     listed address, or an anonymous attendee setting that address on their
--     account, is confirmed at once.
-- Organizers only ever sign in with an emailed code (/manage and the editor's
-- Notifications tab: POST /auth/v1/otp, then /auth/v1/verify type "email"). A code
-- session carries `"amr": [{"method": "otp", "timestamp": …}]` in its access token,
-- and keeps it on every refresh; a password session carries "password" and an
-- anonymous one "anonymous" (an anonymous user who adds an email keeps
-- "anonymous"). So is_app_organizer() now also requires an "otp" entry in the
-- CURRENT session's amr claim. The JWT is signed by the project, so the claim
-- cannot be forged.
--
-- Deliberately NOT checked: whether the user has a password (auth.users
-- encrypted_password). The amr check already refuses every password session, and
-- refusing users with a password would let anyone lock a listed organizer out by
-- pre-registering their address with a password.
--
-- The published app's "Check setup" also fails while "Confirm email" is off: with
-- autoconfirm on, a sign-up proves nothing about the mailbox at all.
--
-- Organizers already signed in with a code keep working; a password session for
-- an organizer email loses organizer rights. Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (8) on conflict (version) do nothing;

create or replace function public.is_app_organizer()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb
    and exists (
      select 1
      from auth.users u
      join public.app_organizers o on o.email = lower(u.email)
      where u.id = auth.uid()
        and u.email_confirmed_at is not null
        and coalesce(u.is_anonymous, false) = false
    );
$$;
revoke all on function public.is_app_organizer() from public, anon, authenticated;
grant execute on function public.is_app_organizer() to authenticated, service_role;

commit;
