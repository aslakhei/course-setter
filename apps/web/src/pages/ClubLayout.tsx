import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router'
import { useSession } from '../auth/useSession.ts'
import { ClubBadge } from '../components/ClubBadge.tsx'
import { CourseMotif } from '../components/CourseMotif.tsx'
import { ClubStripe, ErrorMessage, Loading } from '../components/ui.tsx'
import { type Club, type Member, useClub, useMembers } from '../lib/api.ts'
import { clubColours } from '../lib/clubColours.ts'

export type ClubContext = { club: Club; members: Member[]; me: Member; isAdmin: boolean }

/** The club's pages get the club, its members and the signed-in user's membership from here. */
export function useClubContext(): ClubContext {
  return useOutletContext<ClubContext>()
}

// Tabs on the header band; the current one is a tab in the page colour, joined to the page below.
const tabClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-t-[10px] px-4 py-2.5 no-underline focus-visible:outline-on-hero ${isActive ? 'bg-canvas font-bold text-ink hover:text-ink' : 'font-medium text-on-hero hover:bg-on-hero/10 hover:text-on-hero'}`

export function ClubLayout() {
  const { t } = useTranslation()
  const { clubId = '' } = useParams()
  const session = useSession()
  const club = useClub(clubId)
  const members = useMembers(clubId)

  if (club.isError || members.isError) {
    return (
      <main className="mx-auto max-w-[1200px] px-5 py-6">
        <ErrorMessage>{t('common.error')}</ErrorMessage>
      </main>
    )
  }
  if (club.data === undefined || members.data === undefined) return <Loading label={t('common.loading')} />

  const me = members.data.find(m => m.userId === session?.user.id)
  if (club.data === null || !me) {
    return (
      <main className="mx-auto flex max-w-[1200px] flex-col items-start gap-2 px-5 py-6">
        <p className="m-0">{t('club.notFound')}</p>
        <Link to="/">{t('club.backToClubs')}</Link>
      </main>
    )
  }

  const isAdmin = me.role === 'admin'
  const context: ClubContext = { club: club.data, members: members.data, me, isAdmin }

  return (
    <>
      <div className="relative overflow-hidden text-on-hero [background-image:linear-gradient(100deg,var(--color-hero-from),var(--color-hero-to))]">
        <CourseMotif className="opacity-40" />
        <ClubStripe colours={clubColours(club.data)} className="absolute inset-x-0 top-0" />
        <div className="relative mx-auto flex max-w-[1200px] flex-col gap-5 px-5 pt-7">
          <div className="flex flex-wrap items-center gap-4">
            <ClubBadge name={club.data.name} logoAssetId={club.data.logoAssetId} colour={club.data.colour} size={60} round />
            <div className="flex flex-col gap-0.5">
              <h1 className="m-0 text-[28px] leading-tight font-extrabold tracking-[-0.02em]">{club.data.name}</h1>
              <span className="font-medium">
                {t('club.memberCount', { count: members.data.length })} · {t(`roles.${me.role}`)}
              </span>
            </div>
          </div>
          <nav aria-label={t('club.tabs.label')} className="flex gap-1 overflow-x-auto">
            <NavLink to="" end className={tabClass}>
              {t('club.tabs.overview')}
            </NavLink>
            <NavLink to="maps" className={tabClass}>
              {t('club.tabs.maps')}
            </NavLink>
            <NavLink to="events" className={tabClass}>
              {t('club.tabs.events')}
            </NavLink>
            <NavLink to="library" className={tabClass}>
              {t('club.tabs.library')}
            </NavLink>
            <NavLink to="members" className={tabClass}>
              {t('club.tabs.members')}
            </NavLink>
            {isAdmin && (
              <NavLink to="settings" className={tabClass}>
                {t('club.tabs.settings')}
              </NavLink>
            )}
          </nav>
        </div>
      </div>
      <Outlet context={context} />
    </>
  )
}
