-- The club course library: courses members publish from their events, for every member of the club to
-- find, rate, comment on and print, with or without access to the event.
--
-- An entry keeps a snapshot of the course: an event document with only that course in it (its controls,
-- the special symbols shown on it, its print settings and the layout), made in the browser by
-- libraryDoc() in packages/core. The PDF of an entry is made from the snapshot, on the map version the
-- event was on, so it prints as the event printed when the course was published. Only the publisher
-- changes an entry: its details, or a new snapshot from the event ("Update library entry"). The publisher
-- and club admins delete it.
--
-- PDFs are not stored: request_library_export() queues one like request_export() does (same rate limit,
-- same 24 hours), for any member. Images on the page are those the event could print when the course was
-- published (asset_ids); one deleted since is left out of the PDF.
--
-- Accounts: when the publisher (or the event's setter) deletes their account the entry stays without
-- them (shown as a former member); their ratings and comments go with them.

create table public.library_courses (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  -- No action: a version with entries on it cannot be deleted (see delete_map_version below); with the
  -- club both go.
  map_version_id uuid not null references public.map_versions (id),
  source_event_id uuid references public.events (id) on delete set null,
  source_course_id text not null check (char_length(source_course_id) between 1 and 100),
  name text not null check (char_length(btrim(name)) between 1 and 80 and name = btrim(name)),
  difficulty text not null check (difficulty in ('A', 'B', 'C', 'N')),
  area text not null check (area in ('sprint', 'forest')),
  description text not null default '' check (char_length(description) <= 2000),
  length_m integer not null check (length_m between 0 and 1000000),
  climb_m integer check (climb_m between 0 and 9999),
  control_count integer not null check (control_count between 0 and 1000),
  snapshot jsonb not null,
  -- The page's title (the event's name), date and setter when published.
  title text not null check (char_length(title) between 1 and 200),
  event_date date,
  setter_id uuid references public.profiles (id) on delete set null,
  asset_ids uuid[] not null default '{}' check (cardinality(asset_ids) <= 100),
  rating_count integer not null default 0,
  rating_total integer not null default 0,
  comment_count integer not null default 0,
  published_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_event_id, source_course_id)
);

create index library_courses_club_idx on public.library_courses (club_id, published_at desc);
create index library_courses_version_idx on public.library_courses (map_version_id);
create index library_courses_published_by_idx on public.library_courses (published_by);
create index library_courses_setter_idx on public.library_courses (setter_id);

create table public.library_ratings (
  course_id uuid not null references public.library_courses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  rated_at timestamptz not null default now(),
  primary key (course_id, user_id)
);

create index library_ratings_user_idx on public.library_ratings (user_id);

create table public.library_comments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.library_courses (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000 and body = btrim(body)),
  created_at timestamptz not null default now()
);

create index library_comments_course_idx on public.library_comments (course_id, created_at);
create index library_comments_author_idx on public.library_comments (author_id, created_at);

comment on table public.library_courses is 'Courses published to the club library, with a snapshot to print. See migration create_library.';
comment on table public.library_ratings is 'One rating (1-5 stars) per member and library course.';
comment on table public.library_comments is 'Comments on library courses.';

alter table public.library_courses enable row level security;
alter table public.library_ratings enable row level security;
alter table public.library_comments enable row level security;
revoke all on public.library_courses, public.library_ratings, public.library_comments from anon, authenticated;
grant select on public.library_courses, public.library_ratings, public.library_comments to authenticated;
grant all on public.library_courses, public.library_ratings, public.library_comments to service_role;

-- Whether the signed-in user is in the club of a library course.
create function private.can_read_library_course(entry uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.library_courses l where l.id = entry and private.is_club_member(l.club_id));
$$;

revoke execute on function private.can_read_library_course(uuid) from public, anon;
grant execute on function private.can_read_library_course(uuid) to authenticated;

-- Members read everything in their club's library; all writes go through the functions below.
create policy "library courses: members read" on public.library_courses
  for select to authenticated
  using (private.is_club_member(club_id));
create policy "library ratings: members read" on public.library_ratings
  for select to authenticated
  using (private.can_read_library_course(course_id));
create policy "library comments: members read" on public.library_comments
  for select to authenticated
  using (private.can_read_library_course(course_id));

-- The counts on the entry follow its ratings and comments (also when they go with an account).
create function private.library_rating_counts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  entry uuid;
begin
  entry := case when tg_op = 'DELETE' then old.course_id else new.course_id end;
  update public.library_courses l
  set rating_count = s.n, rating_total = s.total
  from (select count(*)::integer as n, coalesce(sum(r.stars), 0)::integer as total from public.library_ratings r where r.course_id = entry) s
  where l.id = entry;
  return null;
end;
$$;

create function private.library_comment_counts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  entry uuid;
begin
  entry := case when tg_op = 'DELETE' then old.course_id else new.course_id end;
  update public.library_courses l
  set comment_count = (select count(*)::integer from public.library_comments c where c.course_id = entry)
  where l.id = entry;
  return null;
end;
$$;

revoke execute on function private.library_rating_counts(), private.library_comment_counts() from public, anon, authenticated;

create trigger library_ratings_counts
  after insert or update or delete on public.library_ratings
  for each row execute function private.library_rating_counts();
create trigger library_comments_counts
  after insert or delete on public.library_comments
  for each row execute function private.library_comment_counts();

-- A snapshot is an event document of at most 1 MB with the one course; the worker checks the rest when
-- it prints it.
create function private.check_library_snapshot(snapshot jsonb, course_id text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if snapshot is null or jsonb_typeof(snapshot) <> 'object' or jsonb_typeof(snapshot -> 'courses') <> 'array'
     or jsonb_array_length(snapshot -> 'courses') <> 1 or snapshot -> 'courses' -> 0 ->> 'id' is distinct from course_id then
    raise exception 'the snapshot must hold the course and nothing else' using errcode = '22023', hint = 'bad_snapshot';
  end if;
  if octet_length(snapshot::text) > 1024 * 1024 then
    raise exception 'the course is too large for the library' using errcode = '54000', hint = 'snapshot_too_large';
  end if;
end;
$$;

revoke execute on function private.check_library_snapshot(jsonb, text) from public, anon, authenticated;

-- The images among `ids` an event may print now (see event_layout_assets).
create function private.allowed_assets(event uuid, ids uuid[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(a.id), '{}') from public.event_layout_assets(event, coalesce(ids, '{}')) a;
$$;

revoke execute on function private.allowed_assets(uuid, uuid[]) from public, anon, authenticated;

-- Publish a course of an event that the signed-in user has access to. Returns the entry's id.
create function public.publish_library_course(
  event uuid,
  course_id text,
  snapshot jsonb,
  name text,
  difficulty text,
  area text,
  description text default '',
  length_m integer default 0,
  climb_m integer default null,
  control_count integer default 0,
  asset_ids uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  e public.events;
  new_id uuid;
begin
  select * into e from public.events where id = event;
  if not found or uid is null or not private.can_access_event(event) then
    raise exception 'event not found' using errcode = '42501';
  end if;
  if not exists (select 1 from jsonb_array_elements(e.doc -> 'courses') c where c ->> 'id' = course_id) then
    raise exception 'no such course in the event' using errcode = '22023', hint = 'unknown_course';
  end if;
  perform private.check_library_snapshot(snapshot, course_id);
  if exists (select 1 from public.library_courses l where l.source_event_id = e.id and l.source_course_id = course_id) then
    raise exception 'the course is in the library already' using errcode = '23505', hint = 'already_published';
  end if;
  if (select count(*) from public.library_courses l where l.club_id = e.club_id) >= 1000 then
    raise exception 'the club library is full' using errcode = '54000', hint = 'library_full';
  end if;

  insert into public.library_courses (
    club_id, map_version_id, source_event_id, source_course_id, name, difficulty, area, description,
    length_m, climb_m, control_count, snapshot, title, event_date, setter_id, asset_ids, published_by
  ) values (
    e.club_id, e.map_version_id, e.id, course_id, btrim(name), difficulty, area, btrim(coalesce(description, '')),
    length_m, climb_m, control_count, snapshot, e.name, e.event_date, e.created_by,
    private.allowed_assets(e.id, asset_ids), uid
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- The publisher's entry (while they are in its club), locked for a change; raises otherwise.
create function private.own_library_course(entry uuid)
returns public.library_courses
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.library_courses;
begin
  select * into l from public.library_courses where id = entry for update;
  if not found or l.published_by is distinct from auth.uid() or not private.is_club_member(l.club_id) then
    raise exception 'library course not found' using errcode = '42501';
  end if;
  return l;
end;
$$;

revoke execute on function private.own_library_course(uuid) from public, anon, authenticated;

-- The publisher changes the details people see.
create function public.edit_library_course(entry uuid, name text, difficulty text, area text, description text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.own_library_course(entry);
  update public.library_courses
  set name = btrim(edit_library_course.name), difficulty = edit_library_course.difficulty, area = edit_library_course.area,
      description = btrim(coalesce(edit_library_course.description, '')), updated_at = now()
  where id = entry;
end;
$$;

-- The publisher puts in the course as it is in the event now (they need access to it still). Details,
-- ratings and comments stay.
create function public.republish_library_course(
  entry uuid,
  snapshot jsonb,
  length_m integer,
  climb_m integer default null,
  control_count integer default 0,
  asset_ids uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.library_courses := private.own_library_course(entry);
  e public.events;
begin
  select * into e from public.events where id = l.source_event_id;
  if not found then
    raise exception 'the event is gone' using errcode = '22023', hint = 'event_gone';
  end if;
  if not private.can_access_event(e.id) then
    raise exception 'no access to the event' using errcode = '42501', hint = 'no_event_access';
  end if;
  if not exists (select 1 from jsonb_array_elements(e.doc -> 'courses') c where c ->> 'id' = l.source_course_id) then
    raise exception 'the course is gone from the event' using errcode = '22023', hint = 'course_gone';
  end if;
  perform private.check_library_snapshot(snapshot, l.source_course_id);

  update public.library_courses
  set snapshot = republish_library_course.snapshot, map_version_id = e.map_version_id, title = e.name, event_date = e.event_date,
      setter_id = e.created_by, length_m = republish_library_course.length_m, climb_m = republish_library_course.climb_m,
      control_count = republish_library_course.control_count, asset_ids = private.allowed_assets(e.id, republish_library_course.asset_ids),
      updated_at = now()
  where id = entry;
end;
$$;

-- The publisher (while in the club) or a club admin deletes an entry, with its ratings, comments and PDFs.
create function public.delete_library_course(entry uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.library_courses;
  files jsonb;
begin
  select * into l from public.library_courses where id = entry for update;
  -- coalesce: an entry whose publisher is gone has published_by null.
  if not found or not coalesce(
    (l.published_by = auth.uid() and private.is_club_member(l.club_id)) or private.is_club_admin(l.club_id), false
  ) then
    raise exception 'library course not found' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('bucket', 'exports', 'name', x.path)), '[]'::jsonb) into files
  from public.exports x where x.library_course_id = entry and x.path is not null;
  if jsonb_array_length(files) > 0 then
    insert into public.jobs (type, payload) values ('delete_files', jsonb_build_object('files', files));
  end if;
  delete from public.library_courses where id = entry;
end;
$$;

-- A member rates a course 1-5 stars, or takes the rating back with null.
create function public.rate_library_course(entry uuid, stars integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not private.can_read_library_course(entry) then
    raise exception 'library course not found' using errcode = '42501';
  end if;
  if stars is null then
    delete from public.library_ratings where course_id = entry and user_id = uid;
  elsif stars between 1 and 5 then
    insert into public.library_ratings (course_id, user_id, stars) values (entry, uid, stars)
    on conflict (course_id, user_id) do update set stars = excluded.stars, rated_at = now();
  else
    raise exception 'a rating is 1 to 5 stars' using errcode = '22023', hint = 'bad_rating';
  end if;
end;
$$;

-- A member comments on a course (at most 30 comments an hour). Returns the comment's id.
create function public.add_library_comment(entry uuid, body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
begin
  if uid is null or not private.can_read_library_course(entry) then
    raise exception 'library course not found' using errcode = '42501';
  end if;
  if (select count(*) from public.library_comments c where c.author_id = uid and c.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many comments in the last hour' using errcode = '54000', hint = 'too_many_comments';
  end if;
  insert into public.library_comments (course_id, author_id, body) values (entry, uid, btrim(body))
  returning id into new_id;
  return new_id;
end;
$$;

-- Its author (while in the club) or a club admin deletes a comment.
create function public.delete_library_comment(comment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.library_comments;
  club uuid;
begin
  select * into c from public.library_comments where id = comment_id;
  select l.club_id into club from public.library_courses l where l.id = c.course_id;
  if c.id is null or not coalesce((c.author_id = auth.uid() and private.is_club_member(club)) or private.is_club_admin(club), false) then
    raise exception 'comment not found' using errcode = '42501';
  end if;
  delete from public.library_comments where id = comment_id;
end;
$$;

revoke execute on function public.publish_library_course(uuid, text, jsonb, text, text, text, text, integer, integer, integer, uuid[]) from public, anon;
revoke execute on function public.edit_library_course(uuid, text, text, text, text) from public, anon;
revoke execute on function public.republish_library_course(uuid, jsonb, integer, integer, integer, uuid[]) from public, anon;
revoke execute on function public.delete_library_course(uuid) from public, anon;
revoke execute on function public.rate_library_course(uuid, integer) from public, anon;
revoke execute on function public.add_library_comment(uuid, text) from public, anon;
revoke execute on function public.delete_library_comment(uuid) from public, anon;
grant execute on function public.publish_library_course(uuid, text, jsonb, text, text, text, text, integer, integer, integer, uuid[]) to authenticated;
grant execute on function public.edit_library_course(uuid, text, text, text, text) to authenticated;
grant execute on function public.republish_library_course(uuid, jsonb, integer, integer, integer, uuid[]) to authenticated;
grant execute on function public.delete_library_course(uuid) to authenticated;
grant execute on function public.rate_library_course(uuid, integer) to authenticated;
grant execute on function public.add_library_comment(uuid, text) to authenticated;
grant execute on function public.delete_library_comment(uuid) to authenticated;

-- Exports of a library course: no event, no revision (the snapshot is the course).
alter table public.exports
  alter column event_id drop not null,
  alter column revision drop not null,
  add column library_course_id uuid references public.library_courses (id) on delete cascade,
  add constraint exports_one_source check ((event_id is null) <> (library_course_id is null)),
  add constraint exports_revision_with_event check ((event_id is null) = (revision is null));

create index exports_library_course_idx on public.exports (library_course_id);

-- Whether the signed-in user may still see what an export is of: the event, or the library course.
create function private.can_read_export_source(event uuid, entry uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when event is not null then private.can_access_event(event) else private.can_read_library_course(entry) end;
$$;

revoke execute on function private.can_read_export_source(uuid, uuid) from public, anon;
grant execute on function private.can_read_export_source(uuid, uuid) to authenticated;

drop policy "exports: the requester reads" on public.exports;
create policy "exports: the requester reads" on public.exports
  for select to authenticated
  using (requested_by = (select auth.uid()) and private.can_read_export_source(event_id, library_course_id));

create or replace function private.may_read_export(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.exports x
    where x.path = object_name
      and x.status = 'ready'
      and x.expires_at > now()
      and x.requested_by = (select auth.uid())
      and private.can_read_export_source(x.event_id, x.library_course_id)
  );
$$;

-- Any member asks for the PDF of a library course; it counts in the same limit as request_export().
create function public.request_library_export(entry uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  l public.library_courses;
  new_id uuid;
begin
  select * into l from public.library_courses where id = entry;
  if not found or uid is null or not private.is_club_member(l.club_id) then
    raise exception 'library course not found' using errcode = '42501';
  end if;
  if (select count(*) from public.exports x where x.requested_by = uid and x.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too many exports in the last hour' using errcode = '54000', hint = 'too_many_exports';
  end if;

  insert into public.exports (club_id, library_course_id, requested_by, course_ids, separate)
  values (l.club_id, l.id, uid, array[l.source_course_id], false)
  returning id into new_id;
  insert into public.jobs (type, payload) values ('export_pdf', jsonb_build_object('export_id', new_id));
  return new_id;
end;
$$;

revoke execute on function public.request_library_export(uuid) from public, anon;
grant execute on function public.request_library_export(uuid) to authenticated;

-- A map version that events are set on, or that library courses print on, cannot be deleted. The library
-- courses' names come in the detail (JSON), for the admin to see which.
create or replace function public.delete_map_version(map_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.map_versions;
  used text[];
begin
  select * into v from public.map_versions where id = map_version_id for update;
  if not found or not private.is_club_admin(v.club_id) or v.status = 'deleted' then
    raise exception 'map version not found' using errcode = '42501';
  end if;
  if exists (select 1 from public.events e where e.map_version_id = v.id) then
    raise exception 'events use this map version' using errcode = '23503', hint = 'version_in_use';
  end if;
  select array_agg(l.name order by l.name) into used from public.library_courses l where l.map_version_id = v.id;
  if used is not null then
    raise exception 'library courses use this map version'
      using errcode = '23503', hint = 'version_in_library', detail = to_jsonb(used)::text;
  end if;

  update public.map_versions set status = 'deleted', deleted_at = now() where id = v.id;
  insert into public.jobs (type, payload) values ('delete_map_version', jsonb_build_object('map_version_id', v.id));
end;
$$;

-- Download my data: library courses published, ratings and comments; exports of library courses too.
create or replace function public.my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'exportedAt', now(),
    'account', (
      select jsonb_build_object(
        'id', u.id, 'email', u.email, 'name', p.display_name, 'avatarUrl', p.avatar_url, 'editorLevel', p.editor_level,
        'signInWith', u.raw_app_meta_data -> 'providers', 'createdAt', u.created_at, 'lastSignInAt', u.last_sign_in_at
      )
      from auth.users u left join public.profiles p on p.id = u.id
      where u.id = uid
    ),
    'clubs', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'role', m.role, 'joinedAt', m.joined_at) order by m.joined_at), '[]'::jsonb)
      from public.club_members m join public.clubs c on c.id = m.club_id
      where m.user_id = uid
    ),
    'clubsCreated', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'createdAt', c.created_at) order by c.created_at), '[]'::jsonb)
      from public.clubs c where c.created_by = uid
    ),
    'invitesCreated', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'createdAt', i.created_at, 'expiresAt', i.expires_at, 'revokedAt', i.revoked_at) order by i.created_at), '[]'::jsonb)
      from public.club_invites i join public.clubs c on c.id = i.club_id
      where i.created_by = uid
    ),
    'mapVersionsUploaded', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'map', mp.name, 'version', v.version, 'file', v.file_name, 'createdAt', v.created_at) order by v.created_at), '[]'::jsonb)
      from public.map_versions v join public.maps mp on mp.id = v.map_id join public.clubs c on c.id = v.club_id
      where v.created_by = uid
    ),
    'eventsCreated', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'event', e.name, 'date', e.event_date, 'createdAt', e.created_at) order by e.created_at), '[]'::jsonb)
      from public.events e join public.clubs c on c.id = e.club_id
      where e.created_by = uid
    ),
    'eventAccess', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'event', e.name, 'invitedAt', em.invited_at) order by em.invited_at), '[]'::jsonb)
      from public.event_members em join public.events e on e.id = em.event_id join public.clubs c on c.id = e.club_id
      where em.user_id = uid
    ),
    'eventSaves', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'event', e.name, 'savedAt', r.saved_at) order by r.saved_at), '[]'::jsonb)
      from public.event_revisions r join public.events e on e.id = r.event_id join public.clubs c on c.id = e.club_id
      where r.saved_by = uid
    ),
    'exports', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'club', c.name, 'event', e.name, 'libraryCourse', l.name, 'file', x.file_name, 'status', x.status, 'createdAt', x.created_at
      ) order by x.created_at), '[]'::jsonb)
      from public.exports x
      join public.clubs c on c.id = x.club_id
      left join public.events e on e.id = x.event_id
      left join public.library_courses l on l.id = x.library_course_id
      where x.requested_by = uid
    ),
    'imagesUploaded', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', a.name, 'kind', a.kind, 'club', c.name, 'event', e.name, 'personal', a.owner_id is not null, 'createdAt', a.created_at
      ) order by a.created_at), '[]'::jsonb)
      from public.layout_assets a left join public.clubs c on c.id = a.club_id left join public.events e on e.id = a.event_id
      where a.uploaded_by = uid
    ),
    'templates', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', t.name, 'club', c.name, 'personal', t.owner_id is not null, 'createdAt', t.created_at, 'updatedAt', t.updated_at
      ) order by t.created_at), '[]'::jsonb)
      from public.layout_templates t left join public.clubs c on c.id = t.club_id
      where t.created_by = uid or t.owner_id = uid
    ),
    'libraryCoursesPublished', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'club', c.name, 'name', l.name, 'difficulty', l.difficulty, 'area', l.area, 'description', l.description,
        'publishedAt', l.published_at, 'updatedAt', l.updated_at
      ) order by l.published_at), '[]'::jsonb)
      from public.library_courses l join public.clubs c on c.id = l.club_id
      where l.published_by = uid
    ),
    'libraryRatings', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'course', l.name, 'stars', r.stars, 'ratedAt', r.rated_at) order by r.rated_at), '[]'::jsonb)
      from public.library_ratings r join public.library_courses l on l.id = r.course_id join public.clubs c on c.id = l.club_id
      where r.user_id = uid
    ),
    'libraryComments', (
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'course', l.name, 'comment', m.body, 'createdAt', m.created_at) order by m.created_at), '[]'::jsonb)
      from public.library_comments m join public.library_courses l on l.id = m.course_id join public.clubs c on c.id = l.club_id
      where m.author_id = uid
    )
  );
end;
$$;
