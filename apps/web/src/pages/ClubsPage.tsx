import { type FormEvent, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useSession } from '../auth/useSession.ts'
import { BrandMark } from '../components/BrandMark.tsx'
import { ClubBadge } from '../components/ClubBadge.tsx'
import { Button, ClubStripe, EmptyState, ErrorMessage, fieldClass, fileInputClass, Loading, PageHeader, Panel } from '../components/ui.tsx'
import { type MyClub, useMyClubs } from '../lib/api.ts'
import { assetKindOf, IMAGE_ACCEPT, MAX_IMAGE_BYTES } from '../lib/assets.ts'
import { clubColours } from '../lib/clubColours.ts'
import { readableTextOn } from '../lib/contrast.ts'
import { type CreateStage, useCreateClub } from '../lib/createClub.ts'
import { formatBytes } from '../lib/format.ts'
import { logoColours } from '../lib/logoColours.ts'

export function ClubsPage() {
  const session = useSession()
  const clubs = useMyClubs(session?.user.id ?? '')
  return <ClubsView clubs={clubs.data} failed={clubs.isError} />
}

export function ClubsView({ clubs, failed }: { clubs: MyClub[] | undefined; failed: boolean }) {
  const { t } = useTranslation()
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 pt-8 pb-10">
      <PageHeader title={t('clubs.heading')} subtitle={t('app.tagline')} />
      <div className="flex flex-wrap items-start gap-7">
        <section aria-label={t('clubs.heading')} className="min-w-0 flex-[999_1_480px]">
          {failed ? (
            <ErrorMessage>{t('common.error')}</ErrorMessage>
          ) : clubs === undefined ? (
            <Loading label={t('common.loading')} />
          ) : clubs.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface">
              <EmptyState
                icon={
                  <span className="text-faint">
                    <BrandMark size={28} />
                  </span>
                }
                title={t('clubs.emptyTitle')}
              >
                {t('clubs.empty')}
              </EmptyState>
            </div>
          ) : (
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3.5 p-0">
              {clubs.map(club => (
                <li key={club.id}>
                  <ClubCard club={club} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <CreateClubPanel />
      </div>
    </main>
  )
}

/** A club as a card: a stripe in its colours, its mark, name and the user's role in it. */
function ClubCard({ club }: { club: MyClub }) {
  const { t } = useTranslation()
  return (
    <Link
      to={`/clubs/${club.id}`}
      data-testid="club-card"
      className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface text-ink no-underline hover:border-brand-200 hover:text-ink"
    >
      <ClubStripe colours={clubColours(club)} />
      <span className="flex items-center gap-3.5 p-4">
        <ClubBadge name={club.name} logoAssetId={club.logoAssetId} colour={club.colour} size={48} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[15px] font-bold break-words">{club.name}</span>
          <span className="text-[13px] font-medium text-muted">{t(`roles.${club.role}`)}</span>
        </span>
      </span>
    </Link>
  )
}

function CreateClubPanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const createClub = useCreateClub()
  const [name, setName] = useState('')
  const [logo, setLogo] = useState<File | null>(null)
  const [stage, setStage] = useState<CreateStage>('club')
  const [colours, setColours] = useState<string[]>([])
  const [failedLogo, setFailedLogo] = useState<string | null>(null)
  const logoProblem = !logo
    ? null
    : !assetKindOf(logo.name)
      ? t('images.wrongType')
      : logo.size > MAX_IMAGE_BYTES
        ? t('images.tooLarge', { size: formatBytes(logo.size) })
        : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (logoProblem) return
    setFailedLogo(null)
    createClub.mutate(
      { name, logo, colours, onStage: setStage },
      {
        onSuccess: ({ clubId, logoAdded }) => (logoAdded ? navigate(`/clubs/${clubId}`) : setFailedLogo(clubId)),
      },
    )
  }

  return (
    <Panel title={t('clubs.createHeading')} titleId="create-club-heading" className="flex-[1_1_320px]">
      <form onSubmit={submit} className="flex flex-col gap-2.5 px-3.5 py-3">
        <span className="text-body">{t('clubs.createHelp')}</span>
        <label htmlFor="club-name" className="text-[13px] font-semibold">
          {t('clubs.nameLabel')}
        </label>
        <input id="club-name" className={fieldClass} value={name} maxLength={100} required onChange={e => setName(e.target.value)} />
        <label htmlFor="club-logo" className="text-[13px] font-semibold">
          {t('clubs.logoLabel')}
        </label>
        <span className="text-[13px] text-muted">{t('clubs.logoHelp')}</span>
        <input
          id="club-logo"
          type="file"
          accept={IMAGE_ACCEPT}
          className={fileInputClass}
          onChange={e => {
            setLogo(e.target.files?.[0] ?? null)
            setColours([])
          }}
        />
        {logoProblem && <ErrorMessage>{logoProblem}</ErrorMessage>}
        {logo && !logoProblem && <LogoColours logo={logo} chosen={colours} onChoose={setColours} />}
        {createClub.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
        {failedLogo && (
          <ErrorMessage>
            {t('clubs.logoFailed')} <Link to={`/clubs/${failedLogo}/settings`}>{t('clubs.openSettings')}</Link>
          </ErrorMessage>
        )}
        <Button
          type="submit"
          variant="primary"
          disabled={createClub.isPending || name.trim() === '' || logoProblem !== null || failedLogo !== null}
          className="self-start"
        >
          {createClub.isPending ? t(stage === 'logo' ? 'clubs.addingLogo' : 'clubs.creating') : t('clubs.create')}
        </Button>
      </form>
    </Panel>
  )
}

/** The logo, and the colours read from it to choose up to three club colours from, in order. */
function LogoColours({ logo, chosen, onChoose }: { logo: File; chosen: string[]; onChoose: (colours: string[]) => void }) {
  const { t } = useTranslation()
  const [offered, setOffered] = useState<string[] | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setOffered(null)
    logoColours(logo).then(colours => live && setOffered(colours))
    const url = /\.(png|jpe?g|svg)$/i.test(logo.name) ? URL.createObjectURL(logo) : null
    setPreview(url)
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [logo])
  const toggle = (colour: string) =>
    onChoose(chosen.includes(colour) ? chosen.filter(c => c !== colour) : chosen.length < 3 ? [...chosen, colour] : chosen)

  return (
    <div className="flex items-start gap-3">
      {preview && <img src={preview} alt="" className="h-16 w-24 rounded border border-line bg-paper object-contain p-1" />}
      <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1 p-0 text-[13px] font-semibold">{t('clubs.coloursFromLogo')}</legend>
        {offered === null ? (
          <span className="text-[13px] text-muted">{t('common.loading')}</span>
        ) : offered.length === 0 ? (
          <span className="text-[13px] text-muted">{t('clubs.noLogoColours')}</span>
        ) : (
          <>
            <span className="flex flex-wrap gap-1.5">
              {offered.map(colour => {
                const place = chosen.indexOf(colour)
                return (
                  <button
                    key={colour}
                    type="button"
                    aria-pressed={place >= 0}
                    aria-label={place >= 0 ? t('clubs.colourChosen', { colour, place: place + 1 }) : colour}
                    title={colour}
                    onClick={() => toggle(colour)}
                    className={`flex size-8 cursor-pointer items-center justify-center rounded border-2 text-xs font-semibold ${place >= 0 ? 'border-ink' : 'border-line'}`}
                    style={{ backgroundColor: colour, color: readableTextOn(colour) }}
                  >
                    {place >= 0 ? place + 1 : ''}
                  </button>
                )
              })}
            </span>
            <span className="text-xs text-muted">{t('clubs.coloursHelp')}</span>
          </>
        )}
      </fieldset>
    </div>
  )
}
