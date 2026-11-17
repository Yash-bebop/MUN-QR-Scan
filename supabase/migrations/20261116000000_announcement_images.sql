-- Pictures on custom announcements. Purely additive: set_stage(), my_card() and every other existing function are left exactly as they are.
-- Safe to re-run.
--
-- How it stays in step with the existing announcement without touching it: the picture row remembers the event_state.pushed_at of the
-- announcement it belongs to. set_stage() bumps pushed_at on every push (another announcement, a QR switch, "Clear announcement"),
-- so the moment anything else is pushed the stored picture stops matching and guests stop receiving it. No cleanup step needed.

-- ============ ONE ROW: the picture for the announcement currently live ============
create table if not exists announcement_image (
  id int primary key default 1 check (id = 1),
  url text not null,
  shape text not null default 'arch' check (shape in ('arch', 'wide')),   -- arch = 4:5 portrait in an arch frame, wide = 16:9 framed plate
  pushed_at timestamptz not null                                          -- the event_state.pushed_at this picture belongs to
);
alter table announcement_image enable row level security;                 -- no policies: the browser never reads it directly

-- ============ STORAGE: public read, admins only can write ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('announcements', 'announcements', true, 3145728, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg'];

drop policy if exists "announcements read" on storage.objects;
drop policy if exists "announcements admin insert" on storage.objects;
drop policy if exists "announcements admin update" on storage.objects;
drop policy if exists "announcements admin delete" on storage.objects;
create policy "announcements read" on storage.objects for select using (bucket_id = 'announcements');
create policy "announcements admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'announcements' and public.my_role() = 'admin');
create policy "announcements admin update" on storage.objects for update to authenticated
  using (bucket_id = 'announcements' and public.my_role() = 'admin')
  with check (bucket_id = 'announcements' and public.my_role() = 'admin');
create policy "announcements admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'announcements' and public.my_role() = 'admin');

-- ============ ADMIN: push a custom announcement together with its picture, in one step ============
create or replace function push_announcement(p_title text, p_note text, p_image_url text, p_shape text default 'arch') returns void
language plpgsql security definer set search_path = public as $$
declare shp text := case when p_shape = 'wide' then 'wide' else 'arch' end; pa timestamptz;
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  if coalesce(p_image_url, '') <> '' and position('/storage/v1/object/public/announcements/' in p_image_url) = 0 then raise exception 'bad_image'; end if;
  perform set_stage('custom', p_title, p_note);                          -- the existing function does the actual push, unchanged
  if coalesce(p_image_url, '') = '' then
    delete from announcement_image where id = 1;
  else
    select pushed_at into pa from event_state where id = 1;              -- the timestamp set_stage just wrote
    insert into announcement_image (id, url, shape, pushed_at) values (1, p_image_url, shp, pa)
    on conflict (id) do update set url = excluded.url, shape = excluded.shape, pushed_at = excluded.pushed_at;
  end if;
end $$;

-- ============ EVERYONE SIGNED IN: the picture that belongs to what is on screen right now (or null) ============
create or replace function my_announcement_image() returns json
language plpgsql security definer set search_path = public as $$
declare s event_state; i announcement_image;
begin
  if my_email() is null or not (exists (select 1 from attendees where lower(email) = my_email()) or my_role() is not null) then return null; end if;
  select * into s from event_state where id = 1;
  select * into i from announcement_image where id = 1;
  if not found or s.stage is distinct from 'custom' or i.pushed_at is distinct from s.pushed_at then return null; end if;
  return json_build_object('url', i.url, 'shape', i.shape);
end $$;

-- ============ PERMISSIONS (new functions only; nothing existing is touched) ============
revoke execute on function push_announcement(text, text, text, text), my_announcement_image() from public, anon;
grant execute on function push_announcement(text, text, text, text), my_announcement_image() to authenticated;
