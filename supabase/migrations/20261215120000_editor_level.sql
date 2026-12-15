-- Simple or Advanced editor, per user (stored on the profile). Users who signed up before this start
-- in Advanced, so nothing they used goes away; new users start in Simple.

alter table public.profiles
  add column editor_level text not null default 'advanced' check (editor_level in ('simple', 'advanced'));
alter table public.profiles alter column editor_level set default 'simple';

comment on column public.profiles.editor_level is 'Which editor the user sees: simple (the basics) or advanced (everything).';

grant update (editor_level) on public.profiles to authenticated;

-- Download my data: the editor level too.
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
      select coalesce(jsonb_agg(jsonb_build_object('club', c.name, 'event', e.name, 'file', x.file_name, 'status', x.status, 'createdAt', x.created_at) order by x.created_at), '[]'::jsonb)
      from public.exports x join public.events e on e.id = x.event_id join public.clubs c on c.id = x.club_id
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
    )
  );
end;
$$;
