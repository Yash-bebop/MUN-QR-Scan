-- ============ TABLES (browser has NO direct access; everything goes through the functions below) ============
create table if not exists attendees (
  id uuid primary key default gen_random_uuid(),
  email text not null,                       -- store lowercase
  name text,
  portfolio text,
  photo_url text,
  entry_token text not null unique default replace(gen_random_uuid()::text,'-',''),
  food_token  text not null unique default replace(gen_random_uuid()::text,'-','')
);
create unique index if not exists attendees_email_key on attendees (lower(email));

create table if not exists staff (
  email text primary key,                    -- store lowercase
  role text not null check (role in ('organiser','admin'))
);

create table if not exists event_state (
  id int primary key default 1 check (id = 1),
  phase text not null default 'entry' check (phase in ('entry','food'))
);
insert into event_state (id, phase) values (1, 'entry') on conflict do nothing;

-- The primary key IS the "one scan per QR per phase" rule, enforced atomically by Postgres.
create table if not exists scans (
  attendee_id uuid references attendees(id) on delete cascade,
  phase text check (phase in ('entry','food')),
  scanned_by text,
  scanned_at timestamptz not null default now(),
  primary key (attendee_id, phase)
);

alter table attendees   enable row level security;
alter table staff       enable row level security;
alter table event_state enable row level security;
alter table scans       enable row level security;

-- ============ HELPERS ============
-- Only a CONFIRMED email counts, so nobody can claim a profile or OC role by signing up with someone else's address.
create or replace function my_email() returns text language sql stable security definer set search_path = public, auth as
$$ select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null $$;

create or replace function my_role() returns text language sql stable security definer set search_path = public as
$$ select role from staff where lower(email) = my_email() $$;

-- ============ ATTENDEE FUNCTIONS ============
create or replace function my_card() returns json language plpgsql security definer set search_path = public as $$
declare
  a attendees; p text;
  avatar text := coalesce(auth.jwt()->'user_metadata'->>'avatar_url', auth.jwt()->'user_metadata'->>'picture');
begin
  select * into a from attendees where lower(email) = my_email();
  if not found then raise exception 'not_registered'; end if;
  if a.photo_url is null and avatar is not null then
    update attendees set photo_url = avatar where id = a.id;
    a.photo_url := avatar;
  end if;
  select phase into p from event_state;
  return json_build_object(
    'name', a.name, 'portfolio', a.portfolio, 'photo_url', a.photo_url, 'phase', p,
    'token', case p when 'entry' then a.entry_token else a.food_token end,   -- only the CURRENT QR is ever sent
    'used', exists (select 1 from scans where attendee_id = a.id and phase = p));
end $$;

create or replace function update_my_profile(p_name text, p_portfolio text) returns void
language sql security definer set search_path = public as
$$ update attendees set name = p_name, portfolio = p_portfolio where lower(email) = my_email() $$;

-- ============ ORGANISER FUNCTIONS ============
create or replace function current_phase() returns text language plpgsql security definer set search_path = public as $$
begin
  if my_role() is null then raise exception 'not_staff'; end if;
  return (select phase from event_state);
end $$;

create or replace function scan_qr(p_token text) returns json language plpgsql security definer set search_path = public as $$
declare cur text; a attendees; n int; prev timestamptz;
begin
  if my_role() is null then raise exception 'not_staff'; end if;
  select phase into cur from event_state;
  select * into a from attendees
   where (cur = 'entry' and entry_token = p_token) or (cur = 'food' and food_token = p_token);
  if not found then
    if exists (select 1 from attendees where entry_token = p_token or food_token = p_token) then
      return json_build_object('status', 'wrong_phase');
    end if;
    return json_build_object('status', 'invalid');
  end if;
  insert into scans (attendee_id, phase, scanned_by) values (a.id, cur, my_email()) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then
    select scanned_at into prev from scans where attendee_id = a.id and phase = cur;
    return json_build_object('status','duplicate','at',prev,'name',a.name,'portfolio',a.portfolio,'photo_url',a.photo_url);
  end if;
  return json_build_object('status','ok','name',a.name,'portfolio',a.portfolio,'photo_url',a.photo_url);
end $$;

create or replace function staff_attendees()
returns table (id uuid, email text, name text, portfolio text, photo_url text, entered boolean, ate boolean)
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is null then raise exception 'not_staff'; end if;
  return query
    select a.id, a.email, a.name, a.portfolio, a.photo_url,
      exists (select 1 from scans s where s.attendee_id = a.id and s.phase = 'entry'),
      exists (select 1 from scans s where s.attendee_id = a.id and s.phase = 'food')
    from attendees a order by a.name;
end $$;

create or replace function staff_update_attendee(p_id uuid, p_name text, p_portfolio text, p_photo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is null then raise exception 'not_staff'; end if;
  update attendees set name = p_name, portfolio = p_portfolio, photo_url = nullif(p_photo, '') where id = p_id;
end $$;

-- ============ ADMIN ONLY ============
create or replace function set_phase(p_phase text) returns void language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  update event_state set phase = p_phase where id = 1;
end $$;


-- ============ ADMIN: ADD / REMOVE ATTENDEES FROM THE APP ============
create or replace function admin_add_attendees(p_rows json) returns json
language plpgsql security definer set search_path = public as $$
declare r json; e text; c int; n int := 0;
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  for r in select value from json_array_elements(p_rows) loop
    e := lower(trim(coalesce(r->>'email', '')));
    if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then continue; end if;
    insert into attendees (email, name, portfolio)
      values (e, nullif(trim(coalesce(r->>'name','')), ''), nullif(trim(coalesce(r->>'portfolio','')), ''))
      on conflict (lower(email)) do nothing;
    get diagnostics c = row_count;
    n := n + c;
  end loop;
  return json_build_object('added', n, 'skipped', json_array_length(p_rows) - n);
end $$;

create or replace function admin_delete_attendee(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  delete from attendees where id = p_id;
end $$;


-- ============ ADMIN: ADD / LIST / REMOVE OC MEMBERS FROM THE APP ============
alter table staff add column if not exists name text;

create or replace function admin_add_staff(p_rows json) returns json
language plpgsql security definer set search_path = public as $$
declare r json; e text; c int; n int := 0;
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  for r in select value from json_array_elements(p_rows) loop
    e := lower(trim(coalesce(r->>'email', '')));
    if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then continue; end if;
    insert into staff (email, role, name) values (e, 'organiser', nullif(trim(coalesce(r->>'name','')), ''))
      on conflict (email) do nothing;
    get diagnostics c = row_count;
    n := n + c;
  end loop;
  return json_build_object('added', n, 'skipped', json_array_length(p_rows) - n);
end $$;

create or replace function admin_staff() returns table (email text, name text, role text)
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  return query select s.email, s.name, s.role from staff s order by s.role, s.email;
end $$;

create or replace function admin_remove_staff(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  delete from staff where lower(email) = lower(p_email) and role <> 'admin';   -- admins can only be changed in SQL
end $$;

-- ============ THE THREE ADMINS ============
insert into staff (email, role) values
  ('dobhalyashvardhan06@gmail.com', 'admin'),
  ('inquireofyash@gmail.com', 'admin'),
  ('aashujoshisbps@gmail.com', 'admin')
on conflict (email) do update set role = 'admin';

-- ============ PERMISSIONS ============
revoke execute on all functions in schema public from public, anon;
grant execute on function my_card(), update_my_profile(text,text), my_role(), current_phase(),
  scan_qr(text), staff_attendees(), staff_update_attendee(uuid,text,text,text), set_phase(text),
  admin_add_attendees(json), admin_delete_attendee(uuid),
  admin_add_staff(json), admin_staff(), admin_remove_staff(text) to authenticated;
