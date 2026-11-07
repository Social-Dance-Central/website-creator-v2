-- Festival app backend — schema version 15: pass kinds and the door list's details.
--
-- What the first real ticket list (a Ticket Tailor door list) needs on top of schema 14:
--
-- 1. Pass kinds. A festival sells several passes that all count the same in the app
--    (points, features) but give different access and a different wristband at the door
--    (Full pass, Battle pass). `tickets.pass_kind` labels each ticket (the import maps
--    every ticket type to one) and `wristband_codes.pass_kind` labels a printed batch,
--    so /manage can show which wristband a person gets and warn before attaching a band
--    of another kind. Labels are free text (1–40 characters), compared case-insensitively.
-- 2. Buyer and attendee names. A door list has the BUYER's name and email on every
--    ticket of an order and, separately, the name the attendee typed (often only a first
--    name or a nickname; in a group order, the friend's name). `tickets.buyer_name` and
--    `tickets.holder_alias` keep both, so the desk finds a person by either.
-- 3. The person's answers: `attendees.team` (the team chosen at checkout, by team name;
--    organizers set it by hand for people who left it open) and `attendees.dance_role`.
--    Organizers may write both. The import fills them, and Instagram, only where the
--    person has none yet, so a correction at the desk survives the next import.
-- 4. `import_tickets(…, p_group)`: grouping "same email and same name = one person" can be
--    turned off (a list of passes only: every ticket is its own person, so a buyer who
--    left a friend's name blank is never merged with them). The five-argument function
--    is replaced (two overloads would make PostgREST refuse the call); a caller that does
--    not send p_group keeps schema 14's behaviour.
-- 5. The attendee's pass also returns each ticket's pass kind and the person's team.
--
-- Columns added as nullable; no existing row changes. Idempotent: safe to run again.

begin;

insert into public.app_schema_version (version) values (15) on conflict (version) do nothing;

-- ── 1–3. Columns ────────────────────────────────────────────────────────────
alter table public.tickets add column if not exists pass_kind text;
alter table public.tickets add column if not exists buyer_name text;
alter table public.tickets add column if not exists holder_alias text;
alter table public.tickets drop constraint if exists tickets_pass_kind_check;
alter table public.tickets add constraint tickets_pass_kind_check check (pass_kind is null or char_length(pass_kind) between 1 and 40);
alter table public.tickets drop constraint if exists tickets_buyer_name_check;
alter table public.tickets add constraint tickets_buyer_name_check check (buyer_name is null or char_length(buyer_name) between 1 and 120);
alter table public.tickets drop constraint if exists tickets_holder_alias_check;
alter table public.tickets add constraint tickets_holder_alias_check check (holder_alias is null or char_length(holder_alias) between 1 and 120);

alter table public.wristband_codes add column if not exists pass_kind text;
alter table public.wristband_codes drop constraint if exists wristband_codes_pass_kind_check;
alter table public.wristband_codes add constraint wristband_codes_pass_kind_check check (pass_kind is null or char_length(pass_kind) between 1 and 40);

alter table public.attendees add column if not exists team text;
alter table public.attendees add column if not exists dance_role text;
alter table public.attendees drop constraint if exists attendees_team_check;
alter table public.attendees add constraint attendees_team_check check (team is null or char_length(team) between 1 and 80);
alter table public.attendees drop constraint if exists attendees_dance_role_check;
alter table public.attendees add constraint attendees_dance_role_check check (dance_role is null or char_length(dance_role) between 1 and 40);
create index if not exists attendees_team_idx on public.attendees (lower(team)) where team is not null;

-- ── 4. The import ───────────────────────────────────────────────────────────
drop function if exists public.import_tickets(text, jsonb, text, boolean, boolean);

-- Import one source's ticket list (at most 5000 rows). Each row: external_id
-- (required), holder_name, holder_alias, buyer_name, holder_email, buyer_email,
-- ticket_type, pass_kind, order_ref, status ('valid' default, or 'void'), and for the
-- person: instagram, team, dance_role (filled only where the person has none yet, so
-- an organizer's change is never undone by the next import). p_group = a new ticket
-- joins the person with the same email and name (a pass plus an add-on); off = every
-- ticket is its own person. Returns a report; p_dry_run changes nothing.
create or replace function public.import_tickets(
  p_source text, p_rows jsonb, p_file_name text default null, p_complete boolean default false, p_dry_run boolean default false,
  p_group boolean default true
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  max_rows constant int := 5000;
  import_id uuid := gen_random_uuid();
  r jsonb;
  i int := 0;
  ext text;
  v_name text;
  v_holder_email text;
  v_buyer_email text;
  v_type text;
  v_order text;
  v_status text;
  v_match text;
  v_buyer_name text;
  v_alias text;
  v_kind text;
  v_instagram text;
  v_team text;
  v_role text;
  t public.tickets;
  a_id uuid;
  ids uuid[];
  acct record;
  n_created_people int := 0;
  n_grouped int := 0;
  n_new int := 0;
  n_updated int := 0;
  n_unchanged int := 0;
  n_voided int := 0;
  n_revived int := 0;
  n_missing int := 0;
  n_missing_total int := 0;
  n_email_changed int := 0;
  n_bad_emails int := 0;
  n_linked int := 0;
  n_ambiguous int := 0;
  n_skipped int := 0;
  skipped jsonb := '[]'::jsonb;
  v_report jsonb;
begin
  if not public.is_app_organizer() then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if p_source is null or p_source !~ '^[a-z0-9][a-z0-9_-]{0,39}$' then
    raise exception 'bad_source' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'bad_rows' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > max_rows then
    raise exception 'too_many_rows' using errcode = '22023';
  end if;

  begin
    create temp table if not exists app_import_seen (external_id text primary key) on commit drop;
    create temp table if not exists app_import_touched (attendee_id uuid primary key) on commit drop;
    truncate app_import_seen, app_import_touched;

    insert into public.ticket_imports (id, source, file_name, complete)
    values (import_id, p_source, left(nullif(btrim(coalesce(p_file_name, '')), ''), 200), coalesce(p_complete, false));

    for r in select value from jsonb_array_elements(p_rows) loop
      i := i + 1;
      if jsonb_typeof(r) <> 'object' then
        n_skipped := n_skipped + 1;
        if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_object('row', i, 'reason', 'not_an_object'); end if;
        continue;
      end if;
      ext := nullif(btrim(coalesce(r ->> 'external_id', '')), '');
      if ext is null or char_length(ext) > 128 then
        n_skipped := n_skipped + 1;
        if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_object('row', i, 'reason', 'missing_id'); end if;
        continue;
      end if;
      v_status := lower(btrim(coalesce(r ->> 'status', 'valid')));
      if v_status = '' then v_status := 'valid'; end if;
      if v_status not in ('valid', 'void') then
        n_skipped := n_skipped + 1;
        if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_object('row', i, 'reason', 'bad_status', 'external_id', ext); end if;
        continue;
      end if;
      begin
        insert into app_import_seen (external_id) values (ext);
      exception when unique_violation then
        n_skipped := n_skipped + 1;
        if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_object('row', i, 'reason', 'duplicate_in_file', 'external_id', ext); end if;
        continue;
      end;
      v_name := left(nullif(btrim(regexp_replace(coalesce(r ->> 'holder_name', ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 120);
      v_holder_email := public.app_clean_email(r ->> 'holder_email');
      v_buyer_email := public.app_clean_email(r ->> 'buyer_email');
      if (v_holder_email is null and btrim(coalesce(r ->> 'holder_email', '')) <> '')
         or (v_buyer_email is null and btrim(coalesce(r ->> 'buyer_email', '')) <> '') then
        n_bad_emails := n_bad_emails + 1;
      end if;
      v_type := left(nullif(btrim(coalesce(r ->> 'ticket_type', '')), ''), 120);
      v_order := left(nullif(btrim(coalesce(r ->> 'order_ref', '')), ''), 128);
      v_match := coalesce(v_holder_email, v_buyer_email);
      v_buyer_name := left(nullif(btrim(regexp_replace(coalesce(r ->> 'buyer_name', ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 120);
      v_alias := left(nullif(btrim(regexp_replace(coalesce(r ->> 'holder_alias', ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 120);
      if public.app_name_key(v_alias) is not distinct from public.app_name_key(v_name) then v_alias := null; end if;
      v_kind := left(nullif(btrim(regexp_replace(coalesce(r ->> 'pass_kind', ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 40);
      v_instagram := regexp_replace(btrim(coalesce(r ->> 'instagram', '')), '^@', '');
      if v_instagram !~ '^[A-Za-z0-9._]{1,30}$' then v_instagram := null; end if;
      v_team := left(nullif(btrim(regexp_replace(coalesce(r ->> 'team', ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 80);
      v_role := left(nullif(btrim(regexp_replace(coalesce(r ->> 'dance_role', ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), 40);

      select * into t from public.tickets where source = p_source and external_id = ext for update;
      if found then
        a_id := t.attendee_id;
        if (t.holder_name, t.holder_email, t.buyer_email, t.ticket_type, t.order_ref, t.status, t.buyer_name, t.holder_alias, t.pass_kind)
           is distinct from (v_name, v_holder_email, v_buyer_email, v_type, v_order, v_status, v_buyer_name, v_alias, v_kind) then
          n_updated := n_updated + 1;
          if t.status = 'valid' and v_status = 'void' then n_voided := n_voided + 1; end if;
          if t.status = 'void' and v_status = 'valid' then n_revived := n_revived + 1; end if;
          if t.match_email is distinct from v_match
             and exists (select 1 from public.attendees where id = a_id and user_id is not null) then
            n_email_changed := n_email_changed + 1;
            update public.tickets set email_changed_at = now() where id = t.id;
          end if;
          update public.tickets set
            holder_name = v_name, holder_email = v_holder_email, buyer_email = v_buyer_email,
            ticket_type = v_type, order_ref = v_order, status = v_status,
            buyer_name = v_buyer_name, holder_alias = v_alias, pass_kind = v_kind,
            missing_since = null, last_import_id = import_id
          where id = t.id;
          -- The list owns the name and email of a person made from this ticket alone.
          update public.attendees a set name = coalesce(v_name, a.name), email = v_match
          where a.id = a_id and a.kind = 'ticket'
            and (select count(*) from public.tickets x where x.attendee_id = a_id) = 1
            and (a.name, a.email) is distinct from (coalesce(v_name, a.name), v_match);
        else
          n_unchanged := n_unchanged + 1;
          update public.tickets set missing_since = null, last_import_id = import_id where id = t.id;
        end if;
      else
        a_id := null;
        -- Same email and same name: the same person (a pass plus an add-on).
        if coalesce(p_group, true) and v_match is not null and public.app_name_key(v_name) is not null then
          select array_agg(a.id) into ids from public.attendees a
          where a.email = v_match and public.app_name_key(a.name) = public.app_name_key(v_name);
          if coalesce(cardinality(ids), 0) = 1 then
            a_id := ids[1];
            n_grouped := n_grouped + 1;
          end if;
        end if;
        if a_id is null then
          insert into public.attendees (name, email, kind)
          values (coalesce(v_name, v_buyer_name, 'Ticket ' || left(ext, 100)), v_match, 'ticket')
          returning id into a_id;
          n_created_people := n_created_people + 1;
        end if;
        insert into public.tickets (attendee_id, source, external_id, order_ref, ticket_type, holder_name, holder_email, buyer_email, status, last_import_id,
                                    buyer_name, holder_alias, pass_kind)
        values (a_id, p_source, ext, v_order, v_type, v_name, v_holder_email, v_buyer_email, v_status, import_id,
                v_buyer_name, v_alias, v_kind);
        n_new := n_new + 1;
      end if;
      -- The person's details from the list, only where they have none yet.
      update public.attendees a set
        instagram = coalesce(a.instagram, v_instagram),
        team = coalesce(a.team, v_team),
        dance_role = coalesce(a.dance_role, v_role)
      where a.id = a_id
        and ((a.instagram is null and v_instagram is not null) or (a.team is null and v_team is not null) or (a.dance_role is null and v_role is not null));
      insert into app_import_touched (attendee_id) values (a_id) on conflict do nothing;
    end loop;

    if coalesce(p_complete, false) then
      update public.tickets set missing_since = now()
      where source = p_source and status = 'valid' and missing_since is null
        and external_id not in (select external_id from app_import_seen);
      get diagnostics n_missing = row_count;
    end if;
    select count(*) into n_missing_total from public.tickets
    where source = p_source and status = 'valid' and missing_since is not null;

    -- Accounts that already exist: link the single match, count the ambiguous ones.
    for acct in
      select distinct u.id
      from auth.users u
      where u.email is not null and u.email_confirmed_at is not null and coalesce(u.is_anonymous, false) = false
        and not exists (select 1 from public.attendees x where x.user_id = u.id)
        and lower(u.email) in (
          select a.email from public.attendees a join app_import_touched tt on tt.attendee_id = a.id where a.email is not null
          union
          select t2.match_email from public.tickets t2 join app_import_touched tt on tt.attendee_id = t2.attendee_id where t2.match_email is not null
        )
    loop
      if public.app_try_auto_link(acct.id) is not null then
        n_linked := n_linked + 1;
      elsif (select count(*) from public.app_link_candidates(acct.id)) > 1 then
        n_ambiguous := n_ambiguous + 1;
      end if;
    end loop;

    v_report := jsonb_build_object(
      'import_id', case when coalesce(p_dry_run, false) then null else import_id end,
      'dry_run', coalesce(p_dry_run, false),
      'rows', jsonb_array_length(p_rows),
      'people_created', n_created_people,
      'tickets_new', n_new,
      'tickets_grouped', n_grouped,
      'tickets_updated', n_updated,
      'tickets_unchanged', n_unchanged,
      'tickets_voided', n_voided,
      'tickets_revived', n_revived,
      'tickets_missing_now', n_missing,
      'tickets_missing_total', n_missing_total,
      'emails_changed', n_email_changed,
      'bad_emails', n_bad_emails,
      'accounts_linked', n_linked,
      'accounts_ambiguous', n_ambiguous,
      'skipped', n_skipped,
      'skipped_rows', skipped
    );
    update public.ticket_imports set report = v_report where id = import_id;

    if coalesce(p_dry_run, false) then
      raise exception 'sdc_dry_run' using errcode = 'P0001';
    end if;
  exception when raise_exception then
    if sqlerrm <> 'sdc_dry_run' then
      raise;
    end if;
  end;
  return v_report;
end;
$$;
revoke all on function public.import_tickets(text, jsonb, text, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.import_tickets(text, jsonb, text, boolean, boolean, boolean) to authenticated;

-- ── 5. The attendee's pass ──────────────────────────────────────────────────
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

-- ── Grants ──────────────────────────────────────────────────────────────────
-- Organizers set a person's team and role, a ticket's pass kind and names, and the pass
-- kind of a code batch (relabelling it after printing changes nothing on the bands).
grant insert (team, dance_role), update (team, dance_role) on public.attendees to authenticated;
grant insert (pass_kind, buyer_name, holder_alias), update (pass_kind, buyer_name, holder_alias) on public.tickets to authenticated;
grant insert (pass_kind), update (pass_kind) on public.wristband_codes to authenticated;
drop policy if exists wristband_codes_organizer_update on public.wristband_codes;
create policy wristband_codes_organizer_update on public.wristband_codes
  for update to authenticated using ((select public.is_app_organizer())) with check ((select public.is_app_organizer()));

commit;
