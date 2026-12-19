-- Placing a map version on the earth by hand.
--
-- OCAD files with coordinates in a known grid are placed by their own georef (read by the app, nothing
-- stored here). Any other version is placed by an admin, who matches three or more points on the map
-- with points on a background map; the app fits a similarity from the map frame to the WGS84 UTM zone of
-- those points and saves it here. A hand placement wins over the file's coordinates, so it also corrects
-- a file whose georeferencing is wrong. Versions without either take their place from a version they
-- are lined up with (transform_from_previous), worked out by the app.

alter table public.map_versions
  add column placement jsonb,
  add column placed_at timestamptz;

comment on column public.map_versions.placement is
  'Hand placement: {epsg (WGS84 UTM), transform {a, b, tx, ty} map frame -> grid, method "points", rms (m), points [{frame [x, y], lonLat [lon, lat]}]}.';

-- Save a hand placement, or take it away with null.
create function public.place_map_version(map_version_id uuid, placement jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_variable
declare
  v public.map_versions;
  t jsonb := placement -> 'transform';
  code numeric;
  epsg integer;
  scale double precision;
  pts jsonb := placement -> 'points';
  p jsonb;
  cleaned jsonb := '[]'::jsonb;
begin
  select * into v from public.map_versions where id = map_version_id for update;
  if not found or not private.is_club_admin(v.club_id) or v.status <> 'ready' then
    raise exception 'map version not found' using errcode = '42501';
  end if;

  if placement is null or jsonb_typeof(placement) = 'null' then
    update public.map_versions set placement = null, placed_at = null where id = v.id;
    return;
  end if;

  if jsonb_typeof(placement) is distinct from 'object'
    or jsonb_typeof(placement -> 'epsg') is distinct from 'number'
    or jsonb_typeof(t) is distinct from 'object'
    or exists (select 1 from unnest(array['a', 'b', 'tx', 'ty']) k where jsonb_typeof(t -> k) is distinct from 'number')
    or jsonb_typeof(placement -> 'rms') is distinct from 'number'
    or jsonb_typeof(pts) is distinct from 'array'
  then
    raise exception 'placement must be {epsg, transform {a, b, tx, ty}, rms, points}' using errcode = '22023';
  end if;

  code := (placement ->> 'epsg')::numeric;
  if code % 1 <> 0 or not (code between 32601 and 32660 or code between 32701 and 32760) then
    raise exception 'a hand placement is in a WGS84 UTM zone' using errcode = '22023';
  end if;
  epsg := code::integer;
  -- A map given the wrong scale fits at that factor; more than twice off is a mistake, not a map.
  scale := sqrt((t ->> 'a')::double precision ^ 2 + (t ->> 'b')::double precision ^ 2);
  if scale not between 0.5 and 2 or (placement ->> 'rms')::double precision < 0 then
    raise exception 'placement is not plausible' using errcode = '22023';
  end if;

  if jsonb_array_length(pts) not between 3 and 50 then
    raise exception 'a placement takes 3 to 50 points' using errcode = '22023';
  end if;
  for p in select * from jsonb_array_elements(pts) loop
    if jsonb_typeof(p -> 'frame') is distinct from 'array' or jsonb_array_length(p -> 'frame') <> 2
      or jsonb_typeof(p -> 'frame' -> 0) is distinct from 'number' or jsonb_typeof(p -> 'frame' -> 1) is distinct from 'number'
      or jsonb_typeof(p -> 'lonLat') is distinct from 'array' or jsonb_array_length(p -> 'lonLat') <> 2
      or jsonb_typeof(p -> 'lonLat' -> 0) is distinct from 'number' or jsonb_typeof(p -> 'lonLat' -> 1) is distinct from 'number'
      or abs((p -> 'lonLat' ->> 0)::double precision) > 180 or abs((p -> 'lonLat' ->> 1)::double precision) > 85
    then
      raise exception 'each point is {frame [x, y], lonLat [lon, lat]}' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_array(jsonb_build_object('frame', p -> 'frame', 'lonLat', p -> 'lonLat'));
  end loop;

  update public.map_versions
  set placement = jsonb_build_object(
        'epsg', epsg,
        'transform', jsonb_build_object(
          'a', (t ->> 'a')::double precision, 'b', (t ->> 'b')::double precision,
          'tx', (t ->> 'tx')::double precision, 'ty', (t ->> 'ty')::double precision),
        'method', 'points',
        'rms', (placement ->> 'rms')::double precision,
        'points', cleaned),
      placed_at = now()
  where id = v.id;
end;
$$;

revoke execute on function public.place_map_version(uuid, jsonb) from public, anon;
grant execute on function public.place_map_version(uuid, jsonb) to authenticated;
