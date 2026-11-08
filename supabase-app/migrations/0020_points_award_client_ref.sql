-- Festival app backend — schema version 20: a points award sent twice counts once.
--
-- /manage keeps wristbands and points given at the door in a queue on the phone and sends
-- them when the connection lets it, retrying after a timeout. A wristband is safe to send
-- again (`assign_wristband()` answers the same for the same band). An award was not: a
-- retry after an answer lost on the way added the points twice. `points_awards.client_ref`
-- is the id the phone gives each award, unique, and `award_points()` takes it as
-- `p_client_ref`: an award already saved with that id is not added again (the answer is
-- the person's total either way). Without it (apps published before schema 20) every call
-- adds, as before.
--
-- Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (20) on conflict (version) do nothing;

alter table public.points_awards add column if not exists client_ref uuid;
create unique index if not exists points_awards_client_ref_key on public.points_awards (client_ref);

-- The 3-argument version is replaced (a call naming only the first three still matches).
drop function if exists public.award_points(uuid, int, text);

-- An award; returns the person's new total. The same p_client_ref twice = one award.
create or replace function public.award_points(p_attendee_id uuid, p_points int, p_reason text default null, p_client_ref uuid default null)
returns int
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text := left(nullif(btrim(regexp_replace(coalesce(p_reason, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 120);
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_points is null or p_points = 0 or p_points not between -1000 and 1000 then
    raise exception 'bad_points' using errcode = '22023';
  end if;
  if not exists (select 1 from public.attendees where id = p_attendee_id) then
    raise exception 'attendee_gone' using errcode = '22023';
  end if;
  insert into public.points_awards (attendee_id, points, reason, client_ref)
  values (p_attendee_id, p_points, v_reason, p_client_ref)
  on conflict (client_ref) do nothing;
  return (select coalesce(sum(points), 0)::int from public.points_awards where attendee_id = p_attendee_id);
end;
$$;
revoke all on function public.award_points(uuid, int, text, uuid) from public, anon, authenticated;
grant execute on function public.award_points(uuid, int, text, uuid) to authenticated;

commit;
