-- Festival app backend — schema version 17: only an admin unlinks an app account from a person.
--
-- 1. `unlink_my_pass()` (schema 14, the app's "Not me") is gone: an attendee can no longer
--    unlink their own pass. The app stops offering it; a wrong link is fixed at the desk.
-- 2. `organizer_unlink_account(p_attendee_id)` (admins, /manage) now also records the
--    refusal "Not me" used to record, so the account's email never links that person again
--    by itself; `organizer_link_account()` still links them by hand (and clears it).
--
-- Idempotent: safe to run again (setup.sql re-runs 0014, which re-creates the old
-- function; this file drops it again).

begin;

insert into public.app_schema_version (version) values (17) on conflict (version) do nothing;

drop function if exists public.unlink_my_pass();

create or replace function public.organizer_unlink_account(p_attendee_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  linked uuid;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  select user_id into linked from public.attendees where id = p_attendee_id for update;
  if not found then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  if linked is not null then
    insert into public.link_rejections (attendee_id, user_id) values (p_attendee_id, linked) on conflict do nothing;
    update public.attendees set user_id = null where id = p_attendee_id;
  end if;
  return public.app_attendee_json(p_attendee_id);
end;
$$;
revoke all on function public.organizer_unlink_account(uuid) from public, anon, authenticated;
grant execute on function public.organizer_unlink_account(uuid) to authenticated;

commit;
