-- The club course library: publishing, who sees and changes what, ratings, comments, PDFs, and what
-- happens to entries when maps, events and accounts go. Run with: pnpm db:test
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Ada: admin. Cleo: creates the event and publishes. Mo and Pia: members without access to the event.
-- Oz: outsider.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select ('dddddddd-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       name || '@example.com', jsonb_build_object('full_name', name), now(), now()
from (values (1, 'Ada'), (2, 'Cleo'), (3, 'Mo'), (4, 'Oz'), (5, 'Pia')) as u (n, name);

create function pg_temp.sign_in(n integer) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'dddddddd-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.uid(n integer) returns uuid language sql as $$ select ('dddddddd-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.event() returns uuid language sql as $$ select current_setting('test.event')::uuid $$;
create function pg_temp.entry() returns uuid language sql as $$ select current_setting('test.entry')::uuid $$;
grant execute on function pg_temp.uid(integer), pg_temp.event(), pg_temp.entry() to authenticated;

select pg_temp.sign_in(1);
select set_config('test.club', public.create_club('Library club')::text, true);
reset role;
insert into public.club_members (club_id, user_id) select current_setting('test.club')::uuid, pg_temp.uid(n) from (values (2), (3), (5)) v (n);
insert into public.maps (id, club_id, name) values ('cccccccc-1111-0000-0000-000000000001', current_setting('test.club')::uuid, 'Skogen');
insert into public.map_versions (id, map_id, club_id, version, kind, status, file_name, original_path, scale) values
  ('cccccccc-2222-0000-0000-000000000001', 'cccccccc-1111-0000-0000-000000000001', current_setting('test.club')::uuid, 1, 'ocad', 'ready', 'a.ocd', 'library-test/a', 10000);
insert into public.layout_assets (id, club_id, name, kind, status, original_path) values
  ('cccccccc-3333-0000-0000-000000000001', current_setting('test.club')::uuid, 'Logo', 'png', 'ready', 'library-test/logo.png');

select pg_temp.sign_in(2);
select set_config('test.event', public.create_event(current_setting('test.club')::uuid, 'Tuesday', 'cccccccc-2222-0000-0000-000000000001', '2026-12-08')::text, true);
select public.save_event(pg_temp.event(), '{"schemaVersion": 1, "controls": [], "courses": [{"id": "A"}, {"id": "B"}]}', 1);

-- Publishing.
select set_config('test.entry', public.publish_library_course(
  pg_temp.event(), 'A', '{"schemaVersion": 1, "courses": [{"id": "A"}]}', ' Long A ', 'A', 'forest', 'Hilly.', 6800, 145, 18,
  array['cccccccc-3333-0000-0000-000000000001', 'cccccccc-3333-0000-0000-0000000000ff']::uuid[]
)::text, true);
select results_eq(
  $$ select name, difficulty, area, description, length_m, climb_m, control_count, title, event_date, setter_id, published_by, map_version_id, source_course_id, asset_ids
     from public.library_courses where id = pg_temp.entry() $$,
  $$ values ('Long A', 'A', 'forest', 'Hilly.', 6800, 145, 18, 'Tuesday', '2026-12-08'::date, pg_temp.uid(2), pg_temp.uid(2),
             'cccccccc-2222-0000-0000-000000000001'::uuid, 'A', array['cccccccc-3333-0000-0000-000000000001']::uuid[]) $$,
  'someone with access publishes a course; the page title, date, setter and map come from the event, and only images it may print are kept'
);
select throws_ok(
  $$ select public.publish_library_course(pg_temp.event(), 'Z', '{"courses": [{"id": "Z"}]}', 'Z', 'A', 'forest') $$,
  '22023', null, 'only courses of the event'
);
select throws_ok(
  $$ select public.publish_library_course(pg_temp.event(), 'B', '{"courses": [{"id": "A"}, {"id": "B"}]}', 'B', 'A', 'forest') $$,
  '22023', null, 'the snapshot holds the one course'
);
select throws_ok(
  $$ select public.publish_library_course(pg_temp.event(), 'B', '{"courses": [{"id": "B"}]}', 'B', 'X', 'forest') $$,
  '23514', null, 'difficulty is A, B, C or N'
);
select throws_ok(
  $$ select public.publish_library_course(pg_temp.event(), 'B', jsonb_build_object('courses', jsonb_build_array(jsonb_build_object('id', 'B')), 'pad', repeat('x', 1100000)), 'B', 'A', 'forest') $$,
  '54000', null, 'a snapshot is at most 1 MB'
);
select throws_ok(
  $$ select public.publish_library_course(pg_temp.event(), 'A', '{"courses": [{"id": "A"}]}', 'Again', 'A', 'forest') $$,
  '23505', null, 'a course is published once'
);
reset role;

select pg_temp.sign_in(3);
select throws_ok(
  $$ select public.publish_library_course(pg_temp.event(), 'B', '{"courses": [{"id": "B"}]}', 'B', 'B', 'forest') $$,
  '42501', null, 'a member without access to the event cannot publish from it'
);
select results_eq($$ select name from public.library_courses where club_id = current_setting('test.club')::uuid $$, $$ values ('Long A') $$,
  'members without access to the event see the entry');
select throws_ok($$ update public.library_courses set name = 'Mine' where id = pg_temp.entry() $$, '42501', null, 'nobody writes entries directly');
select throws_ok($$ delete from public.library_courses where id = pg_temp.entry() $$, '42501', null, 'nor deletes them directly');
select throws_ok($$ select public.edit_library_course(pg_temp.entry(), 'Mine', 'A', 'forest') $$, '42501', null, 'members cannot change others'' entries');
select throws_ok($$ select public.delete_library_course(pg_temp.entry()) $$, '42501', null, 'nor delete them');
reset role;

select pg_temp.sign_in(4);
select is_empty($$ select * from public.library_courses where club_id = current_setting('test.club')::uuid $$, 'outsiders see nothing');
select throws_ok($$ select public.rate_library_course(pg_temp.entry(), 5) $$, '42501', null, 'outsiders cannot rate');
select throws_ok($$ select public.add_library_comment(pg_temp.entry(), 'Hi') $$, '42501', null, 'nor comment');
select throws_ok($$ select public.request_library_export(pg_temp.entry()) $$, '42501', null, 'nor print');
reset role;

select pg_temp.sign_in(1);
select throws_ok($$ select public.edit_library_course(pg_temp.entry(), 'Admin', 'A', 'forest') $$, '42501', null, 'only the publisher edits, admins neither');
reset role;

select pg_temp.sign_in(2);
select public.edit_library_course(pg_temp.entry(), 'Long A, north', 'B', 'forest', '');
select results_eq($$ select name, difficulty, description from public.library_courses where id = pg_temp.entry() $$,
  $$ values ('Long A, north', 'B', '') $$, 'the publisher edits the details');
reset role;

-- Ratings: one each, changeable, counted on the entry.
select pg_temp.sign_in(3);
select public.rate_library_course(pg_temp.entry(), 4);
select public.rate_library_course(pg_temp.entry(), 5);
select throws_ok($$ select public.rate_library_course(pg_temp.entry(), 6) $$, '22023', null, 'a rating is 1 to 5 stars');
select throws_ok($$ insert into public.library_ratings (course_id, user_id, stars) values (pg_temp.entry(), pg_temp.uid(5), 1) $$, '42501', null, 'nobody rates for someone else');
reset role;
select pg_temp.sign_in(5);
select public.rate_library_course(pg_temp.entry(), 3);
select throws_ok($$ update public.library_ratings set stars = 1 where user_id = pg_temp.uid(3) $$, '42501', null, 'members cannot change others'' ratings');
select results_eq($$ select rating_count, rating_total from public.library_courses where id = pg_temp.entry() $$, $$ values (2, 8) $$,
  'one rating per member, the last one counts');
select public.rate_library_course(pg_temp.entry(), null);
select results_eq($$ select rating_count, rating_total from public.library_courses where id = pg_temp.entry() $$, $$ values (1, 5) $$,
  'a rating can be taken back');
select public.rate_library_course(pg_temp.entry(), 3);
reset role;

-- Comments: authors and admins delete them.
select pg_temp.sign_in(3);
select set_config('test.comment.mo', public.add_library_comment(pg_temp.entry(), ' Great legs. ')::text, true);
select set_config('test.comment.mo2', public.add_library_comment(pg_temp.entry(), 'Control 7 is hard at night.')::text, true);
select throws_ok($$ select public.add_library_comment(pg_temp.entry(), '   ') $$, '23514', null, 'no empty comments');
reset role;
select pg_temp.sign_in(5);
select set_config('test.comment.pia', public.add_library_comment(pg_temp.entry(), 'Agreed.')::text, true);
select throws_ok($$ select public.delete_library_comment(current_setting('test.comment.mo')::uuid) $$, '42501', null, 'members cannot delete others'' comments');
select throws_ok($$ delete from public.library_comments where id = current_setting('test.comment.mo')::uuid $$, '42501', null, 'nor directly');
reset role;
select pg_temp.sign_in(3);
select public.delete_library_comment(current_setting('test.comment.mo')::uuid);
reset role;
select pg_temp.sign_in(1);
select public.delete_library_comment(current_setting('test.comment.pia')::uuid);
select results_eq($$ select body from public.library_comments where course_id = pg_temp.entry() $$, $$ values ('Control 7 is hard at night.') $$,
  'the author and admins delete comments');
select results_eq($$ select comment_count from public.library_courses where id = pg_temp.entry() $$, $$ values (1) $$, 'the entry counts its comments');
reset role;

-- Republishing keeps details, ratings and comments.
select pg_temp.sign_in(3);
select throws_ok($$ select public.republish_library_course(pg_temp.entry(), '{"courses": [{"id": "A"}]}', 1) $$, '42501', null, 'only the publisher republishes');
reset role;
select pg_temp.sign_in(2);
select public.republish_library_course(pg_temp.entry(), '{"schemaVersion": 1, "courses": [{"id": "A", "name": "Long"}]}', 7000, null, 19);
select results_eq(
  $$ select snapshot -> 'courses' -> 0 ->> 'name', length_m, control_count, name, rating_count, comment_count
     from public.library_courses where id = pg_temp.entry() $$,
  $$ values ('Long', 7000, 19, 'Long A, north', 2, 1) $$,
  'the publisher puts in the course as it is now; details, ratings and comments stay'
);
select throws_ok($$ select public.republish_library_course(pg_temp.entry(), '{"courses": [{"id": "B"}]}', 1) $$, '22023', null, 'with the same course');
reset role;

-- PDFs: any member asks for one; it counts in the export limit; only they download it.
select pg_temp.sign_in(3);
select set_config('test.export', public.request_library_export(pg_temp.entry())::text, true);
select results_eq(
  $$ select event_id, revision, library_course_id, course_ids, separate, status::text from public.exports where id = current_setting('test.export')::uuid $$,
  $$ values (null::uuid, null::integer, pg_temp.entry(), array['A'], false, 'queued') $$,
  'a member without access to the event asks for the PDF of a library course'
);
reset role;
select results_eq($$ select type from public.jobs where payload ->> 'export_id' = current_setting('test.export') $$, $$ values ('export_pdf') $$,
  'an export_pdf job is queued');
select throws_ok(
  $$ insert into public.exports (event_id, library_course_id, club_id, revision, course_ids) values (pg_temp.event(), pg_temp.entry(), current_setting('test.club')::uuid, 1, array['A']) $$,
  '23514', null, 'an export is of an event or of a library course'
);
update public.exports set status = 'ready', path = current_setting('test.club') || '/library/' || pg_temp.entry() || '/' || current_setting('test.export') || '/export.pdf'
where id = current_setting('test.export')::uuid;
insert into storage.objects (bucket_id, name) values ('exports', current_setting('test.club') || '/library/' || pg_temp.entry() || '/' || current_setting('test.export') || '/export.pdf');
insert into public.exports (club_id, library_course_id, requested_by, course_ids, created_at)
select current_setting('test.club')::uuid, pg_temp.entry(), pg_temp.uid(3), array['A'], now() from generate_series(1, 19);
select pg_temp.sign_in(3);
select results_eq($$ select count(*)::integer from storage.objects where bucket_id = 'exports' and name like current_setting('test.club') || '/library/%' $$,
  $$ values (1) $$, 'the requester downloads the file');
select throws_ok($$ select public.request_library_export(pg_temp.entry()) $$, '54000', null, 'library PDFs count in the 20 an hour');
reset role;
select pg_temp.sign_in(5);
select is_empty($$ select * from public.exports where library_course_id = pg_temp.entry() $$, 'others do not see someone else''s exports');
select is_empty($$ select * from storage.objects where bucket_id = 'exports' and name like current_setting('test.club') || '/library/%' $$, 'nor their files');
reset role;

-- My data.
select pg_temp.sign_in(3);
select results_eq(
  $$ select (d -> 'libraryRatings' -> 0 ->> 'stars')::integer, d -> 'libraryComments' -> 0 ->> 'comment', d -> 'exports' -> 0 ->> 'libraryCourse'
     from (select public.my_data() d) x $$,
  $$ values (5, 'Control 7 is hard at night.', 'Long A, north') $$,
  'my data has my ratings, comments and library PDFs'
);
reset role;
select pg_temp.sign_in(2);
select results_eq($$ select public.my_data() -> 'libraryCoursesPublished' -> 0 ->> 'name' $$, $$ values ('Long A, north') $$, 'and the courses I published');
reset role;

-- A map version with library courses on it stays; the entry outlives its event.
select pg_temp.sign_in(1);
select throws_ok($$ select public.delete_map_version('cccccccc-2222-0000-0000-000000000001') $$, '23503', null, 'not while events use the version');
reset role;
delete from public.events where id = pg_temp.event();
select results_eq($$ select source_event_id from public.library_courses where id = pg_temp.entry() $$, $$ values (null::uuid) $$,
  'the entry stays when its event is deleted');
select pg_temp.sign_in(1);
select throws_ok($$ select public.delete_map_version('cccccccc-2222-0000-0000-000000000001') $$, '23503', 'library courses use this map version',
  'nor while library courses print on it');
reset role;
select pg_temp.sign_in(2);
select throws_ok($$ select public.republish_library_course(pg_temp.entry(), '{"courses": [{"id": "A"}]}', 1) $$, '22023', null, 'without the event there is nothing to update from');
reset role;

-- Accounts: the entry stays without its publisher; ratings and comments go with their author.
select pg_temp.sign_in(3);
select public.delete_my_account();
reset role;
select results_eq($$ select rating_count, comment_count from public.library_courses where id = pg_temp.entry() $$, $$ values (1, 0) $$,
  'a deleted account takes its ratings and comments');
select pg_temp.sign_in(2);
select public.delete_my_account();
reset role;
select results_eq($$ select published_by, setter_id, name from public.library_courses where id = pg_temp.entry() $$,
  $$ values (null::uuid, null::uuid, 'Long A, north') $$, 'the entry stays without its publisher');

-- Deleting: admins (and publishers); exports and their files go too.
select pg_temp.sign_in(5);
select throws_ok($$ select public.delete_library_course(pg_temp.entry()) $$, '42501', null, 'a member cannot delete an entry');
reset role;
select pg_temp.sign_in(1);
select public.delete_library_course(pg_temp.entry());
reset role;
select is_empty($$ select * from public.library_courses where id = pg_temp.entry() $$, 'an admin deletes an entry');
select is_empty($$ select * from public.library_ratings where course_id = pg_temp.entry() $$, 'with its ratings');
select ok(exists (select 1 from public.jobs where type = 'delete_files' and payload::text like '%/library/' || pg_temp.entry() || '/%'),
  'and the removal of its PDFs is queued');

-- A club with library courses can be deleted.
select pg_temp.sign_in(1);
select set_config('test.event', public.create_event(current_setting('test.club')::uuid, 'Again', 'cccccccc-2222-0000-0000-000000000001')::text, true);
select public.save_event(pg_temp.event(), '{"schemaVersion": 1, "controls": [], "courses": [{"id": "A"}]}', 1);
select public.publish_library_course(pg_temp.event(), 'A', '{"courses": [{"id": "A"}]}', 'Short', 'C', 'sprint');
select lives_ok($$ select public.delete_club(current_setting('test.club')::uuid) $$, 'a club with library courses can be deleted');
reset role;
select is_empty($$ select * from public.library_courses where club_id = current_setting('test.club')::uuid $$, 'its library goes with it');

select * from finish();
rollback;
