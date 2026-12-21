-- Export files go with their rows. Until now only deleting an account, a club or a library course queued
-- the removal of export PDFs; deleting an event cascaded to its exports and left their files in Storage.
-- Now a trigger on exports queues a delete_files job (see migration account_and_club_deletion) for the
-- files of every deleted export row, whatever deleted it (an event, a library course, a club, an account),
-- and the functions that queued export files themselves no longer do, so no file is queued twice.

create function private.delete_export_files()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  files jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('bucket', 'exports', 'name', g.path)), '[]'::jsonb) into files
  from gone g
  where g.path is not null;
  if jsonb_array_length(files) > 0 then
    insert into public.jobs (type, payload) values ('delete_files', jsonb_build_object('files', files));
  end if;
  return null;
end;
$$;

revoke execute on function private.delete_export_files() from public, anon, authenticated;

create trigger exports_delete_files
  after delete on public.exports
  referencing old table as gone
  for each statement execute function private.delete_export_files();

-- A club's files, now without its exports: the trigger queues those as the club's exports go.
create or replace function private.club_files(club uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'name', o.name)), '[]'::jsonb)
  from storage.objects o
  where o.bucket_id in ('map-originals', 'map-tiles') and o.name like club::text || '/%';
$$;

-- As in migration account_and_club_deletion, without queueing the export files: they go with the account.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  blocking text[];
  club uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- Clubs that would be left without an admin while others are still in them.
  select array_agg(c.name order by c.name) into blocking
  from public.club_members m
  join public.clubs c on c.id = m.club_id
  where m.user_id = uid and m.role = 'admin'
    and not exists (select 1 from public.club_members o where o.club_id = m.club_id and o.role = 'admin' and o.user_id <> uid)
    and exists (select 1 from public.club_members o where o.club_id = m.club_id and o.user_id <> uid);
  if blocking is not null then
    raise exception 'you are the only admin of a club with other members'
      using errcode = 'P0001', hint = 'only_admin', detail = to_jsonb(blocking)::text;
  end if;

  -- Clubs where they are the only member go with them.
  for club in
    select m.club_id from public.club_members m
    where m.user_id = uid and not exists (select 1 from public.club_members o where o.club_id = m.club_id and o.user_id <> uid)
  loop
    perform private.remove_club(club);
  end loop;

  -- The profile, memberships, event access and exports (their files queued by the trigger) cascade from here.
  delete from auth.users where id = uid;
end;
$$;

-- As in migration create_library, without queueing the PDFs: they go with the entry's exports.
create or replace function public.delete_library_course(entry uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.library_courses;
begin
  select * into l from public.library_courses where id = entry for update;
  -- coalesce: an entry whose publisher is gone has published_by null.
  if not found or not coalesce(
    (l.published_by = auth.uid() and private.is_club_member(l.club_id)) or private.is_club_admin(l.club_id), false
  ) then
    raise exception 'library course not found' using errcode = '42501';
  end if;
  delete from public.library_courses where id = entry;
end;
$$;
