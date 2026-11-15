-- Stages (itinerary), three QR types, profiles, avatars, login markers. Safe to run once on top of the init migration.

-- ============ THREE QRs: entry, food (shown as "Lunch"), tea ============
alter table attendees add column if not exists tea_token text not null default replace(gen_random_uuid()::text,'-','');
create unique index if not exists attendees_tea_token_key on attendees (tea_token);
alter table staff add column if not exists photo_url text;

alter table scans drop constraint if exists scans_phase_check;
alter table scans add constraint scans_phase_check check (phase in ('entry','food','tea'));

-- ============ EVENT STATE: what is on every guest's home screen ============
alter table event_state drop constraint if exists event_state_phase_check;
alter table event_state alter column phase drop not null;                     -- null = an announcement is showing, no QR
alter table event_state add constraint event_state_phase_check check (phase is null or phase in ('entry','food','tea'));
alter table event_state add column if not exists stage text not null default 'registration';
alter table event_state add column if not exists title text;
alter table event_state add column if not exists note text;
alter table event_state add column if not exists unlocked text[] not null default '{entry}';   -- QRs guests may see (home or profile)
alter table event_state add column if not exists pushed_at timestamptz not null default now();
update event_state set stage = 'registration', phase = 'entry', title = 'Registration', note = null, unlocked = '{entry}', pushed_at = now() where id = 1;

-- ============ ADMIN: push a stage ============
create or replace function set_stage(p_stage text, p_title text default null, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare ph text; unl text[];
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  ph := case p_stage when 'registration' then 'entry' when 'lunch' then 'food' when 'tea' then 'tea' else null end;
  select unlocked into unl from event_state where id = 1;
  if p_stage = 'registration' then unl := array['entry'];                      -- revert: lunch and tea QRs are hidden again
  elsif ph is not null and not (ph = any(unl)) then unl := unl || ph;
  end if;
  update event_state set stage = p_stage, phase = ph, unlocked = unl, pushed_at = now(),
    title = nullif(trim(coalesce(p_title, '')), ''), note = nullif(trim(coalesce(p_note, '')), '') where id = 1;
end $$;

create or replace function current_stage() returns json language plpgsql security definer set search_path = public as $$
begin
  if my_role() is null then raise exception 'not_staff'; end if;
  return (select json_build_object('stage', stage, 'title', title, 'note', note, 'phase', phase, 'pushed_at', pushed_at) from event_state where id = 1);
end $$;

drop function if exists set_phase(text);

-- ============ GUEST: home + profile data ============
create or replace function my_card() returns json language plpgsql security definer set search_path = public as $$
declare
  a attendees; s event_state; passes json;
  avatar text := coalesce(auth.jwt()->'user_metadata'->>'avatar_url', auth.jwt()->'user_metadata'->>'picture');
begin
  select * into a from attendees where lower(email) = my_email();
  if not found then raise exception 'not_registered'; end if;
  if a.photo_url is null and avatar is not null then
    update attendees set photo_url = avatar where id = a.id;
    a.photo_url := avatar;
  end if;
  select * into s from event_state where id = 1;
  select coalesce(json_agg(json_build_object(
      'phase', p.ph,
      'token', case p.ph when 'entry' then a.entry_token when 'food' then a.food_token else a.tea_token end,   -- only unlocked QRs are ever sent
      'used', exists (select 1 from scans c where c.attendee_id = a.id and c.phase = p.ph)) order by p.ord), '[]'::json)
    into passes
    from (values ('entry', 1), ('food', 2), ('tea', 3)) as p(ph, ord) where p.ph = any(s.unlocked);
  return json_build_object(
    'name', a.name, 'portfolio', a.portfolio, 'photo_url', a.photo_url,
    'stage', s.stage, 'title', s.title, 'note', s.note, 'phase', s.phase, 'pushed_at', s.pushed_at, 'passes', passes,
    'has_password', exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(u.encrypted_password, '') <> ''));
end $$;

create or replace function update_my_profile(p_name text, p_portfolio text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update attendees set name = p_name, portfolio = p_portfolio where lower(email) = my_email();
  update staff set name = nullif(trim(p_name), '') where lower(email) = my_email();
end $$;

create or replace function my_profile() returns json language plpgsql security definer set search_path = public as $$
declare st staff;
begin
  select * into st from staff where lower(email) = my_email();
  if not found then raise exception 'not_staff'; end if;
  return json_build_object('name', st.name, 'photo_url', st.photo_url, 'role', st.role, 'email', st.email,
    'has_password', exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(u.encrypted_password, '') <> ''));
end $$;

create or replace function set_my_photo(p_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_url, '') <> '' and position('/storage/v1/object/public/avatars/' in p_url) = 0 then raise exception 'bad_photo'; end if;
  update attendees set photo_url = nullif(p_url, '') where lower(email) = my_email();
  update staff set photo_url = nullif(p_url, '') where lower(email) = my_email();
end $$;

-- ============ SCANNER: accepts any unlocked QR, once each ============
create or replace function scan_qr(p_token text) returns json language plpgsql security definer set search_path = public as $$
declare a attendees; ph text; unl text[]; n int; prev timestamptz;
begin
  if my_role() is null then raise exception 'not_staff'; end if;
  select unlocked into unl from event_state where id = 1;
  select * into a from attendees where entry_token = p_token or food_token = p_token or tea_token = p_token;
  if not found then return json_build_object('status', 'invalid'); end if;
  ph := case when a.entry_token = p_token then 'entry' when a.food_token = p_token then 'food' else 'tea' end;
  if not (ph = any(unl)) then return json_build_object('status', 'wrong_phase', 'phase', ph); end if;
  insert into scans (attendee_id, phase, scanned_by) values (a.id, ph, my_email()) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then
    select scanned_at into prev from scans where attendee_id = a.id and phase = ph;
    return json_build_object('status','duplicate','phase',ph,'at',prev,'name',a.name,'portfolio',a.portfolio,'photo_url',a.photo_url);
  end if;
  return json_build_object('status','ok','phase',ph,'name',a.name,'portfolio',a.portfolio,'photo_url',a.photo_url);
end $$;

-- ============ ADMIN LISTS: with "has signed in" and "has a password" markers ============
drop function if exists staff_attendees();
create or replace function staff_attendees()
returns table (id uuid, email text, name text, portfolio text, photo_url text, entered boolean, ate boolean, tea boolean,
               logged_in boolean, has_password boolean, last_login timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is null then raise exception 'not_staff'; end if;
  return query
    select a.id, a.email, a.name, a.portfolio, a.photo_url,
      exists (select 1 from scans s where s.attendee_id = a.id and s.phase = 'entry'),
      exists (select 1 from scans s where s.attendee_id = a.id and s.phase = 'food'),
      exists (select 1 from scans s where s.attendee_id = a.id and s.phase = 'tea'),
      (u.last_sign_in_at is not null), (coalesce(u.encrypted_password, '') <> ''), u.last_sign_in_at
    from attendees a left join auth.users u on lower(u.email) = lower(a.email)
    order by a.name;
end $$;

drop function if exists admin_staff();
create or replace function admin_staff() returns table (email text, name text, role text, logged_in boolean, has_password boolean)
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  return query
    select s.email, s.name, s.role, (u.last_sign_in_at is not null), (coalesce(u.encrypted_password, '') <> '')
    from staff s left join auth.users u on lower(u.email) = lower(s.email) order by s.role, s.email;
end $$;

-- Used only by the server route that sets passwords (service role). Never callable from the browser.
create or replace function auth_user_id(p_email text) returns uuid language sql security definer set search_path = public, auth as
$$ select id from auth.users where lower(email) = lower(p_email) limit 1 $$;

-- ============ AVATAR STORAGE: public read, each user writes only inside their own folder ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];

drop policy if exists "avatars read" on storage.objects;
drop policy if exists "avatars insert own" on storage.objects;
drop policy if exists "avatars update own" on storage.objects;
drop policy if exists "avatars delete own" on storage.objects;
create policy "avatars read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============ PERMISSIONS ============
revoke execute on all functions in schema public from public, anon;
revoke execute on function auth_user_id(text) from public, anon, authenticated;
grant execute on function auth_user_id(text) to service_role;
grant execute on function my_card(), update_my_profile(text,text), my_profile(), set_my_photo(text), current_stage(),
  scan_qr(text), staff_attendees(), admin_staff(), set_stage(text,text,text) to authenticated;
