-- Festival app backend — schema version 19: admins handle the email a ticket was given to.
--
-- Schema 18 lets a buyer give the other tickets bought with their email to their friends'
-- emails (`attendees.assigned_email`). `organizer_set_assigned_email(p_attendee_id, p_email)`
-- lets an ADMIN set, change or clear it from /manage (a typo, a friend without the buyer at
-- hand, a ticket the buyer gave to the wrong person). Empty clears it: the ticket matches its
-- ticket emails again. Staff cannot (`organizers only`). It never links or unlinks anyone:
-- a friend already in the app keeps their link (an admin unlinks separately). No email is
-- sent: the friend signs in with the address.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (19) on conflict (version) do nothing;

create or replace function public.organizer_set_assigned_email(p_attendee_id uuid, p_email text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  e text := public.app_clean_email(p_email);
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if btrim(coalesce(p_email, '')) <> '' and e is null then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  update public.attendees
  set assigned_email = e,
      assigned_by = case when e is null then null when e is distinct from assigned_email then auth.uid() else assigned_by end,
      assigned_at = case when e is null then null when e is distinct from assigned_email then now() else assigned_at end
  where id = p_attendee_id;
  if not found then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  return public.app_attendee_json(p_attendee_id);
end;
$$;
revoke all on function public.organizer_set_assigned_email(uuid, text) from public, anon, authenticated;
grant execute on function public.organizer_set_assigned_email(uuid, text) to authenticated;

commit;
