-- Placing map versions on the earth by hand, and who sees where a club's maps are. Run with: pnpm db:test
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Ada: admin of the club. Mo: member. Oz: admin of another club.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('c1c1c1c1-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ada@example.com', '{"full_name": "Ada"}', now(), now()),
  ('c1c1c1c1-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'mo@example.com', '{"full_name": "Mo"}', now(), now()),
  ('c1c1c1c1-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'oz@example.com', '{"full_name": "Oz"}', now(), now());

create function pg_temp.sign_in(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

select pg_temp.sign_in('c1c1c1c1-0000-0000-0000-000000000001');
select set_config('test.club', public.create_club('Club')::text, true);
reset role;
select pg_temp.sign_in('c1c1c1c1-0000-0000-0000-000000000003');
select set_config('test.other', public.create_club('Other club')::text, true);
reset role;
insert into public.club_members (club_id, user_id) values (current_setting('test.club')::uuid, 'c1c1c1c1-0000-0000-0000-000000000002');

-- A PDF map with a ready version and one still processing.
insert into public.maps (id, club_id, name) values ('d1d1d1d1-0000-0000-0000-000000000001', current_setting('test.club')::uuid, 'Sentrum');
insert into public.map_versions (id, map_id, club_id, version, kind, status, file_name, original_path, scale) values
  ('e1e1e1e1-0000-0000-0000-000000000001', 'd1d1d1d1-0000-0000-0000-000000000001', current_setting('test.club')::uuid, 1, 'pdf', 'ready', 'a.pdf', 'pp1', 4000),
  ('e1e1e1e1-0000-0000-0000-000000000002', 'd1d1d1d1-0000-0000-0000-000000000001', current_setting('test.club')::uuid, 2, 'pdf', 'processing', 'b.pdf', 'pp2', 4000);

create function pg_temp.placement(changes jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object(
    'epsg', 32632,
    'transform', jsonb_build_object('a', 0.998, 'b', 0.05, 'tx', 569000.5, 'ty', 7034000.25, 'extra', 1),
    'method', 'points',
    'rms', 2.7,
    'points', jsonb_build_array(
      jsonb_build_object('frame', jsonb_build_array(0, 0), 'lonLat', jsonb_build_array(10.39, 63.43), 'note', 'x'),
      jsonb_build_object('frame', jsonb_build_array(300, 10), 'lonLat', jsonb_build_array(10.396, 63.431)),
      jsonb_build_object('frame', jsonb_build_array(150, 250), 'lonLat', jsonb_build_array(10.393, 63.433))),
    'placedBy', 'someone'
  ) || changes
$$;
grant execute on function pg_temp.placement(jsonb) to authenticated;

-- Who may place.
select pg_temp.sign_in('c1c1c1c1-0000-0000-0000-000000000002');
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', pg_temp.placement()) $$,
  '42501', null, 'members cannot place maps'
);
reset role;
select pg_temp.sign_in('c1c1c1c1-0000-0000-0000-000000000003');
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', pg_temp.placement()) $$,
  '42501', null, 'admins of another club cannot place the club''s maps'
);
reset role;

select pg_temp.sign_in('c1c1c1c1-0000-0000-0000-000000000001');
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000002', pg_temp.placement()) $$,
  '42501', null, 'a version that is not ready cannot be placed'
);

-- What a placement must look like.
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', pg_temp.placement('{"epsg": 25832}')) $$,
  '22023', 'a hand placement is in a WGS84 UTM zone', 'a hand placement is in a WGS84 UTM zone'
);
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', pg_temp.placement('{"epsg": 32632.5}')) $$,
  '22023', null, 'the zone is a whole number'
);
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', pg_temp.placement('{"transform": {"a": 1, "b": 0, "tx": 0}}')) $$,
  '22023', null, 'the transform needs all four numbers'
);
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', pg_temp.placement('{"transform": {"a": 3, "b": 0, "tx": 0, "ty": 0}}')) $$,
  '22023', 'placement is not plausible', 'a map three times off in scale is refused'
);
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', pg_temp.placement('{"rms": -1}')) $$,
  '22023', 'placement is not plausible', 'a negative error is refused'
);
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001',
       pg_temp.placement('{"points": [{"frame": [0, 0], "lonLat": [10, 63]}, {"frame": [1, 1], "lonLat": [10, 63]}]}')) $$,
  '22023', 'a placement takes 3 to 50 points', 'two points are too few'
);
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001',
       pg_temp.placement('{"points": [{"frame": [0, 0], "lonLat": [10, 95]}, {"frame": [1, 1], "lonLat": [10, 63]}, {"frame": [2, 1], "lonLat": [10, 63]}]}')) $$,
  '22023', null, 'a point off the earth is refused'
);
select throws_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001',
       pg_temp.placement('{"points": [{"frame": [0], "lonLat": [10, 63]}, {"frame": [1, 1], "lonLat": [10, 63]}, {"frame": [2, 1], "lonLat": [10, 63]}]}')) $$,
  '22023', null, 'a point needs both frame coordinates'
);

select lives_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', pg_temp.placement()) $$,
  'an admin places a ready version'
);
reset role;

select results_eq(
  $$ select placement, placed_at is not null from public.map_versions where id = 'e1e1e1e1-0000-0000-0000-000000000001' $$,
  $$ values ('{"epsg": 32632, "method": "points", "rms": 2.7,
               "transform": {"a": 0.998, "b": 0.05, "tx": 569000.5, "ty": 7034000.25},
               "points": [{"frame": [0, 0], "lonLat": [10.39, 63.43]}, {"frame": [300, 10], "lonLat": [10.396, 63.431]},
                          {"frame": [150, 250], "lonLat": [10.393, 63.433]}]}'::jsonb, true) $$,
  'the placement is saved with only the parts the app uses, and when'
);

-- Who sees it.
select pg_temp.sign_in('c1c1c1c1-0000-0000-0000-000000000002');
select results_eq(
  $$ select placement ->> 'epsg' from public.map_versions where id = 'e1e1e1e1-0000-0000-0000-000000000001' $$,
  $$ values ('32632') $$,
  'members see where their club''s maps are'
);
reset role;
select pg_temp.sign_in('c1c1c1c1-0000-0000-0000-000000000003');
select is_empty(
  $$ select * from public.map_versions where club_id = current_setting('test.club')::uuid $$,
  'other clubs never see the club''s maps or where they are'
);
select is_empty(
  $$ select * from public.maps where club_id = current_setting('test.club')::uuid $$,
  'nor the maps themselves'
);
reset role;

-- Taking it away.
select pg_temp.sign_in('c1c1c1c1-0000-0000-0000-000000000001');
select lives_ok(
  $$ select public.place_map_version('e1e1e1e1-0000-0000-0000-000000000001', null) $$,
  'an admin takes a placement away'
);
reset role;
select results_eq(
  $$ select placement is null, placed_at is null from public.map_versions where id = 'e1e1e1e1-0000-0000-0000-000000000001' $$,
  $$ values (true, true) $$,
  'the version is not placed by hand any more'
);

select * from finish();
rollback;
