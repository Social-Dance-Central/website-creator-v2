-- Festival app backend — schema version 23: the door gives a friend's ticket to the friend.
--
-- One email often buys several passes (a friend's, a partner's). Every such ticket matches
-- the buyer's email, so a friend arriving at the door without an app account cannot sign in
-- to theirs. Schema 19 lets only an ADMIN set the email a ticket was given to
-- (`attendees.assigned_email`). `organizer_set_assigned_email(p_attendee_id, p_email)` now
-- also lets DOOR staff set, change or clear it, but only for a person who:
--
-- * has no app account yet (`already_linked`), and
-- * holds a valid ticket whose email is on another valid ticket too (`ticket_not_shared`):
--   the multi-pass case. A ticket bought with its holder's own email stays theirs.
--
-- Admins keep schema 19's rights. Score staff still cannot. It never links or unlinks
-- anyone and sends no email: the friend signs in with the address.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (23) on conflict (version) do nothing;

create or replace function public.organizer_set_assigned_email(p_attendee_id uuid, p_email text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  e text := public.app_clean_email(p_email);
  v_user uuid;
begin
  if not public.is_app_staff() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if btrim(coalesce(p_email, '')) <> '' and e is null then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  if not public.is_app_organizer() then
    -- Door staff: an unlinked person with a ticket bought together with other tickets.
    select a.user_id into v_user from public.attendees a where a.id = p_attendee_id for update;
    if not found then
      raise exception 'attendee_gone' using errcode = '22023';
    end if;
    if v_user is not null then
      raise exception 'already_linked' using errcode = '42501';
    end if;
    if not exists (
      select 1
      from public.tickets t
      where t.attendee_id = p_attendee_id and t.status = 'valid' and t.match_email is not null
        and exists (select 1 from public.tickets o where o.match_email = t.match_email and o.status = 'valid' and o.id <> t.id)
    ) then
      raise exception 'ticket_not_shared' using errcode = '42501';
    end if;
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
