import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { CopyButton } from '../components/CopyButton.tsx'
import { EventCard } from '../components/EventCard.tsx'
import { CalendarIcon, MapIcon } from '../components/icons.tsx'
import { MapCard } from '../components/MapCard.tsx'
import { Avatar, EmptyState, Loading, Panel } from '../components/ui.tsx'
import { inviteUrl, isActive, useInvites } from '../lib/api.ts'
import { useEvents } from '../lib/events.ts'
import { formatDate } from '../lib/format.ts'
import { useMaps } from '../lib/maps.ts'
import { useClubContext } from './ClubLayout.tsx'

const MEMBERS_SHOWN = 8

export function ClubOverviewPage() {
  const { t } = useTranslation()
  const { members, me, isAdmin } = useClubContext()

  return (
    <main className="mx-auto flex max-w-[1200px] flex-wrap items-start gap-7 px-5 pt-7 pb-10">
      <OverviewEvents />

      <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-7">
        <OverviewMaps />

        <Panel
          title={
            <>
              {t('members.heading')} <span className="font-normal text-muted">{members.length}</span>
            </>
          }
          titleId="overview-members"
          actions={
            <Link to="members" className="text-[13px]">
              {isAdmin ? t('members.manage') : t('members.viewAll')}
            </Link>
          }
        >
          <ul className="m-0 list-none py-1 pl-0">
            {members.slice(0, MEMBERS_SHOWN).map(member => (
              <li key={member.userId} className="flex items-center gap-2.5 px-3.5 py-1.5">
                <Avatar name={member.name || t('members.unnamed')} url={member.avatarUrl} seed={member.userId} size={26} />
                <span className="grow">
                  {member.name || t('members.unnamed')}{' '}
                  {member.userId === me.userId && <span className="text-muted">{t('common.you')}</span>}
                </span>
                <span className={`text-[13px] ${member.role === 'admin' ? 'font-semibold' : 'text-muted'}`}>
                  {t(`roles.${member.role}`)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        {isAdmin && <InviteSummary />}
      </div>
    </main>
  )
}

const MAPS_SHOWN = 6
const EVENTS_SHOWN = 5

/** A section heading with links on the right, as on the overview. */
function SectionHeading({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h2 id={id} className="m-0 grow text-[19px] font-extrabold tracking-[-0.01em] text-ink">
        {title}
      </h2>
      {children}
    </div>
  )
}

function OverviewEvents() {
  const { t } = useTranslation()
  const { club, members } = useClubContext()
  const events = useEvents(club.id)
  const shown = events.data?.slice(0, EVENTS_SHOWN)
  const nameOf = (userId: string | null) => members.find(m => m.userId === userId)?.name || null
  return (
    <section aria-labelledby="overview-events" className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5">
      <SectionHeading id="overview-events" title={t('events.recent')}>
        <Link to="events" className="font-semibold no-underline">
          {t('events.all')}
        </Link>
        <Link
          to="events"
          className="flex h-9 items-center rounded-[10px] bg-brand-600 px-4 font-bold text-on-brand no-underline hover:bg-brand-700 hover:text-on-brand"
        >
          {t('events.newEvent')}
        </Link>
      </SectionHeading>
      {shown === undefined ? (
        <Loading label={t('common.loading')} />
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EmptyState
            icon={
              <span className="text-faint">
                <CalendarIcon />
              </span>
            }
            title={t('events.empty')}
          >
            {t('events.emptyHelp')}
          </EmptyState>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {shown.map(event => (
            <li key={event.id}>
              <EventCard event={event} setter={nameOf(event.createdBy)} to={`events/${event.id}`} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function OverviewMaps() {
  const { t } = useTranslation()
  const { club, isAdmin } = useClubContext()
  const maps = useMaps(club.id)
  const shown = maps.data?.slice(0, MAPS_SHOWN)

  return (
    <section aria-labelledby="overview-maps" className="flex flex-col gap-3.5">
      <SectionHeading id="overview-maps" title={t('maps.heading')}>
        <Link to="maps" className="font-semibold no-underline">
          {t('maps.all')}
        </Link>
      </SectionHeading>
      {shown === undefined ? (
        <Loading label={t('common.loading')} />
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EmptyState
            icon={
              <span className="text-faint">
                <MapIcon />
              </span>
            }
            title={t('maps.empty')}
          >
            {isAdmin ? t('maps.emptyAdmin') : t('maps.emptyMember')}
          </EmptyState>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {shown.map(map => (
            <li key={map.id}>
              <MapCard map={map} to={`maps/${map.id}`} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function InviteSummary() {
  const { t } = useTranslation()
  const { club } = useClubContext()
  const invites = useInvites(club.id, true)
  const latest = invites.data?.find(i => isActive(i))

  return (
    <Panel title={t('invites.inviteHeading')} titleId="overview-invite">
      <div className="flex flex-col gap-2.5 px-3.5 py-3">
        <span className="text-body">{t('invites.shareHelp')}</span>
        {latest ? (
          <>
            <div className="flex items-center gap-2 rounded border border-line bg-canvas px-2.5 py-2">
              <code className="min-w-0 grow truncate font-mono text-xs">{inviteUrl(latest.token)}</code>
              <CopyButton text={inviteUrl(latest.token)} label={t('invites.linkLabel')} />
            </div>
            <span className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-muted">
              <span>{t('invites.expires', { date: formatDate(latest.expiresAt) })}</span>
              <Link to="members" className="ml-auto">
                {t('invites.manage')}
              </Link>
            </span>
          </>
        ) : (
          <span className="flex flex-wrap gap-x-3 text-[13px] text-muted">
            <span>{t('invites.none')}</span>
            <Link to="members" className="ml-auto">
              {t('invites.create')}
            </Link>
          </span>
        )}
      </div>
    </Panel>
  )
}
