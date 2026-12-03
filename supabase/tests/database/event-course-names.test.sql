-- events.course_names follows the courses in the document. Run with: pnpm db:test
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('ffffffff-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'course-names@example.com', '{"full_name": "Cora"}', now(), now());

select set_config('request.jwt.claims', '{"sub": "ffffffff-0000-0000-0000-0000000000c1", "role": "authenticated"}', true);
select set_config('role', 'authenticated', true);
select set_config('test.club', public.create_club('Course names club')::text, true);
reset role;
insert into public.maps (id, club_id, name) values ('aaaaaaaa-1111-0000-0000-0000000000c1', current_setting('test.club')::uuid, 'Skogen');
insert into public.map_versions (id, map_id, club_id, version, kind, status, file_name, original_path, scale) values
  ('aaaaaaaa-2222-0000-0000-0000000000c1', 'aaaaaaaa-1111-0000-0000-0000000000c1', current_setting('test.club')::uuid, 1, 'ocad', 'ready', 'a.ocd', 'course-names-test/a', 10000);

select set_config('role', 'authenticated', true);
select set_config('test.event', public.create_event(current_setting('test.club')::uuid, 'Tuesday', 'aaaaaaaa-2222-0000-0000-0000000000c1', null)::text, true);

select is(
  (select course_names from public.events where id = current_setting('test.event')::uuid),
  '[]'::jsonb,
  'a new event has no courses'
);

select public.save_event(
  current_setting('test.event')::uuid,
  '{"schemaVersion": 1, "controls": [], "courses": [{"id": "a", "name": "Long", "controls": []}, {"id": "b", "name": "Short", "controls": []}]}'::jsonb,
  1
);
select is(
  (select course_names from public.events where id = current_setting('test.event')::uuid),
  '["Long", "Short"]'::jsonb,
  'the course names, in order, after a save'
);

select public.save_event(
  current_setting('test.event')::uuid,
  '{"schemaVersion": 1, "controls": [], "courses": [{"id": "b", "name": "Short", "controls": []}]}'::jsonb,
  2
);
select is(
  (select course_names from public.events where id = current_setting('test.event')::uuid),
  '["Short"]'::jsonb,
  'a removed course leaves the list'
);

select throws_ok(
  $$ update public.events set course_names = '["x"]' where id = current_setting('test.event')::uuid $$,
  '428C9',
  null,
  'nobody writes the names directly (the database keeps them)'
);

select * from finish();
rollback;
