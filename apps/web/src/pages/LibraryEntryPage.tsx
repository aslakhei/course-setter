// A course in the club library: the page it prints (as published), its details, the PDF, ratings and
// comments; for the publisher, editing the details, updating it from the event and deleting it (admins
// delete too).
import { type PageContext, parseDoc, printPage, printSettingsOf } from '@course-setter/core'
import { type FormEvent, type ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import {
  type DetailsDraft,
  DifficultyBadge,
  detailsReady,
  formatRating,
  kmOf,
  LibraryDetailsFields,
  LibraryPdfButton,
  nameOf,
  StarIcon,
} from '../components/library.tsx'
import { PrintedPage } from '../components/PrintedPage.tsx'
import { Avatar, Button, ErrorMessage, fieldClass, Loading } from '../components/ui.tsx'
import { Modal } from '../editor/Dialogs.tsx'
import { ApiError } from '../lib/api.ts'
import { useAssetImages } from '../lib/assets.ts'
import { formatDate, formatScale } from '../lib/format.ts'
import {
  type LibraryEntryDetail,
  starCounts,
  UpdateError,
  useAddLibraryComment,
  useDeleteLibraryComment,
  useDeleteLibraryCourse,
  useEditLibraryCourse,
  useLibraryComments,
  useLibraryCourse,
  useLibraryExports,
  useLibraryRatings,
  useRateLibraryCourse,
  useRequestLibraryExport,
  useUpdateFromEvent,
} from '../lib/library.ts'
import { useMapVersion, useTilesUrl } from '../lib/maps.ts'
import { useClubContext } from './ClubLayout.tsx'

/** /clubs/:clubId/library/:entryId */
export function LibraryEntryPage() {
  const { t } = useTranslation()
  const { entryId = '' } = useParams()
  const entry = useLibraryCourse(entryId)
  if (entry.isError) {
    return (
      <main className="mx-auto max-w-[1200px] px-5 py-6">
        <ErrorMessage>{t('common.error')}</ErrorMessage>
      </main>
    )
  }
  if (entry.data === undefined) return <Loading label={t('common.loading')} />
  if (entry.data === null) {
    return (
      <main className="mx-auto flex max-w-[1200px] flex-col items-start gap-2 px-5 py-6">
        <p className="m-0">{t('library.entry.notFound')}</p>
        <Link to=".." relative="path">
          {t('library.entry.back')}
        </Link>
      </main>
    )
  }
  return <Entry entry={entry.data} />
}

function Entry({ entry }: { entry: LibraryEntryDetail }) {
  const { t } = useTranslation()
  const { club } = useClubContext()
  const made = useLibraryExports(club.id)
  const request = useRequestLibraryExport(club.id)
  const updated = entry.updatedAt.slice(0, 16) !== entry.publishedAt.slice(0, 16)
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-4.5 px-4 pt-5.5 pb-12 sm:px-5">
      <nav aria-label={t('library.entry.breadcrumb')} className="flex gap-2 font-semibold text-muted">
        <Link to=".." relative="path" className="no-underline">
          {t('club.tabs.library')}
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{entry.name}</span>
      </nav>
      {/* A phone shows the course and its PDF first, then the page and the comments; wide screens the
          page and the comments on the left, the course beside them. */}
      <div className="grid items-start gap-x-7 gap-y-6.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr]">
        <aside aria-label={entry.name} className="flex min-w-0 flex-col gap-4.5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <DifficultyBadge difficulty={entry.difficulty} />
              <span className="font-bold text-ink">{t(`library.difficulties.${entry.difficulty}`)}</span>
              <span className="ml-1 rounded-lg bg-subtle px-2.5 py-1 text-[13px] font-bold text-ink">
                {t(`library.areas.${entry.area}`)}
              </span>
            </div>
            <h2 className="m-0 text-[32px] leading-[1.05] font-extrabold tracking-[-0.02em] text-ink">{entry.name}</h2>
            <span className="font-semibold text-muted">
              {entry.mapScale
                ? t('library.entry.mapLine', { map: entry.mapName, scale: formatScale(printScaleOf(entry) ?? entry.mapScale) })
                : entry.mapName}
            </span>
          </div>
          <dl className="m-0 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line">
            <Fact label={t('library.entry.length')} value={t('library.km', { km: kmOf(entry.lengthM) })} />
            <Fact
              label={t('library.entry.climb')}
              value={
                entry.climbM === null ? (
                  <>
                    <span aria-hidden="true">–</span>
                    <span className="sr-only">{t('library.entry.noClimb')}</span>
                  </>
                ) : (
                  t('library.metres', { m: entry.climbM })
                )
              }
            />
            <Fact label={t('library.entry.controls')} value={String(entry.controlCount)} />
          </dl>
          <div className="flex flex-col gap-1.5">
            <LibraryPdfButton
              entry={entry}
              made={made.data?.get(entry.id)}
              onRequest={() => request.mutate(entry.id)}
              requesting={request.isPending}
              requestError={request.error}
              big
            />
            <span className="text-[13px] font-medium text-muted">{t('library.entry.pdfHelp')}</span>
          </div>
          {entry.description && <p className="m-0 leading-relaxed whitespace-pre-line">{entry.description}</p>}
          <Ratings entry={entry} />
          <Publisher entry={entry} />
        </aside>
        <figure className="m-0 flex min-w-0 flex-col gap-2.5 lg:col-start-1 lg:row-start-1">
          <EntryPage entry={entry} />
          <figcaption className="font-medium text-muted">
            {t(updated ? 'library.entry.previewCaptionUpdated' : 'library.entry.previewCaption', {
              date: formatDate(updated ? entry.updatedAt : entry.publishedAt),
            })}
          </figcaption>
        </figure>
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <Comments entry={entry} />
        </div>
      </div>
    </main>
  )
}

/** The print scale the snapshot's course prints at. */
function printScaleOf(entry: LibraryEntryDetail): number | null {
  const courses = (entry.snapshot as { courses?: { printScale?: unknown }[] } | null)?.courses
  const scale = courses?.[0]?.printScale
  return typeof scale === 'number' ? scale : null
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="bg-surface px-3.5 py-3">
      <dt className="text-xs font-bold text-muted">{label}</dt>
      <dd className="m-0 mt-0.5 text-[22px] font-extrabold text-ink">{value}</dd>
    </div>
  )
}

/** The page the PDF prints, drawn from the snapshot on its map version. */
function EntryPage({ entry }: { entry: LibraryEntryDetail }) {
  const { t } = useTranslation()
  const { club, members } = useClubContext()
  const version = useMapVersion(entry.mapVersionId)
  const tilesUrl = useTilesUrl(version.data?.tilesPath)
  const { images, loaded } = useAssetImages(entry.assetIds)
  // biome-ignore lint/correctness/useExhaustiveDependencies: drawn again as images come in
  const imageOf = useMemo(() => (id: string) => images.get(id) ?? null, [images, loaded])
  const page = useMemo(() => {
    if (!version.data) return null
    try {
      const doc = parseDoc(entry.snapshot, version.data.scale ?? 15000)
      const course = doc.courses[0]
      if (!course) return null
      const context: PageContext = {
        eventDate: entry.eventDate,
        clubName: club.name,
        setter: members.find(m => m.userId === entry.setterId)?.name ?? null,
        map: { name: entry.mapName, contour: version.data.contourInterval, mapper: version.data.mapper, year: version.data.year },
      }
      return printPage(doc, course, entry.title, printSettingsOf(doc, course, entry.title), context)
    } catch {
      return null
    }
  }, [entry, version.data, club.name, members])
  if (version.isError) return <ErrorMessage>{t('common.error')}</ErrorMessage>
  if (!page) return <Loading label={t('common.loading')} />
  return (
    <PrintedPage
      page={page}
      grid={version.data?.tiles ?? null}
      tilesUrl={tilesUrl.data ?? null}
      images={imageOf}
      label={t('library.entry.previewLabel', { name: entry.name })}
    />
  )
}

function Ratings({ entry }: { entry: LibraryEntryDetail }) {
  const { t } = useTranslation()
  const { me } = useClubContext()
  const ratings = useLibraryRatings(entry.id)
  const rate = useRateLibraryCourse(entry)
  const all = ratings.data ?? []
  const mine = all.find(r => r.userId === me.userId)?.stars ?? null
  // While a rating is being saved, it shows as chosen.
  const shownMine = rate.isPending ? (rate.variables ?? null) : mine
  const counts = starCounts(all)
  const average = all.length ? formatRating(all.reduce((sum, r) => sum + r.stars, 0) / all.length) : null
  return (
    <section aria-labelledby="ratings-heading" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <h3 id="ratings-heading" className="m-0 text-[15px] font-extrabold text-ink">
        {t('library.entry.ratings')}
      </h3>
      {ratings.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
      {average === null ? (
        <span className="text-muted">{t('library.noRatings')}</span>
      ) : (
        <div className="flex items-center gap-4.5">
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-[40px] leading-none font-extrabold tracking-[-0.02em] text-ink">{average}</span>
            <span className="text-[13px] font-semibold text-muted">{t('library.entry.ratingCount', { count: all.length })}</span>
          </div>
          <ul className="m-0 flex grow list-none flex-col gap-1 p-0">
            {counts.map(c => (
              <li
                key={c.stars}
                className="flex items-center gap-2 text-xs font-bold text-muted"
                aria-label={t('library.entry.starsShown', { count: c.stars, ratings: c.count })}
              >
                <span aria-hidden="true" className="w-2.5">
                  {c.stars}
                </span>
                <span aria-hidden="true" className="h-2 grow overflow-hidden rounded-full bg-subtle">
                  <span className="block h-full rounded-full bg-brand-600" style={{ width: `${(c.count / all.length) * 100}%` }} />
                </span>
                <span aria-hidden="true" className="w-4 text-right">
                  {c.count}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <fieldset className="m-0 border-0 border-t border-line p-0 pt-3">
        <legend className="float-left mb-1 p-0 font-bold text-ink">{t('library.entry.yourRating')}</legend>
        <div className="clear-both flex flex-wrap items-center gap-1">
          {[1, 2, 3, 4, 5].map(stars => (
            <button
              key={stars}
              type="button"
              aria-label={t('library.entry.rate', { count: stars })}
              aria-pressed={shownMine === stars}
              disabled={rate.isPending}
              onClick={() => rate.mutate(stars)}
              className={`flex size-10 items-center justify-center rounded-lg hover:bg-subtle ${shownMine !== null && stars <= shownMine ? 'text-brand-600' : 'text-muted'}`}
            >
              <StarIcon size={28} filled={shownMine !== null && stars <= shownMine} />
            </button>
          ))}
          {mine !== null && (
            <Button size="sm" variant="danger" className="ml-auto" disabled={rate.isPending} onClick={() => rate.mutate(null)}>
              {t('library.entry.takeBack')}
            </Button>
          )}
        </div>
      </fieldset>
      {rate.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
    </section>
  )
}

function Comments({ entry }: { entry: LibraryEntryDetail }) {
  const { t } = useTranslation()
  const { members, me, isAdmin } = useClubContext()
  const comments = useLibraryComments(entry.id)
  const add = useAddLibraryComment(entry)
  const remove = useDeleteLibraryComment(entry)
  const [body, setBody] = useState('')
  const former = t('library.formerMember')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    add.mutate(body, { onSuccess: () => setBody('') })
  }
  const list = comments.data ?? []
  return (
    <section aria-labelledby="comments-heading" className="flex flex-col gap-3.5">
      <h2 id="comments-heading" className="m-0 text-[19px] font-extrabold text-ink">
        {t('library.entry.comments')} {comments.data && <span className="font-semibold text-muted">{list.length}</span>}
      </h2>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="new-comment" className="font-bold text-ink">
          {t('library.entry.addComment')}
        </label>
        <textarea
          id="new-comment"
          rows={3}
          maxLength={2000}
          className={`${fieldClass} h-auto py-2.5 text-base`}
          placeholder={t('library.entry.commentPlaceholder')}
          value={body}
          onChange={e => setBody(e.target.value)}
        />
        {add.isError && (
          <ErrorMessage>
            {add.error instanceof ApiError && add.error.code === 'tooManyComments' ? t('library.entry.tooManyComments') : t('common.error')}
          </ErrorMessage>
        )}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" size="lg" disabled={!body.trim() || add.isPending}>
            {t('library.entry.post')}
          </Button>
        </div>
      </form>
      {comments.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
      {comments.data && list.length === 0 && <span className="text-muted">{t('library.entry.noComments')}</span>}
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {list.map(c => {
          const name = nameOf(members, c.authorId, former)
          const member = members.find(m => m.userId === c.authorId)
          return (
            <li key={c.id}>
              <article aria-label={name} className="flex gap-3 rounded-xl border border-line bg-surface px-4 py-3.5">
                <Avatar name={name} url={member?.avatarUrl ?? null} seed={c.authorId} size={34} />
                <div className="flex min-w-0 grow flex-col gap-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-extrabold text-ink">{name}</span>
                    <span className="text-[13px] font-medium text-muted">{formatDate(c.createdAt)}</span>
                    <span className="grow" />
                    {(c.authorId === me.userId || isAdmin) && (
                      <Button
                        size="sm"
                        variant="danger"
                        aria-label={t('library.entry.deleteCommentLabel', { name })}
                        disabled={remove.isPending}
                        onClick={() => window.confirm(t('library.entry.deleteCommentConfirm')) && remove.mutate(c.id)}
                      >
                        {t('library.entry.deleteComment')}
                      </Button>
                    )}
                  </div>
                  <p className="m-0 leading-normal break-words whitespace-pre-line">{c.body}</p>
                </div>
              </article>
            </li>
          )
        })}
      </ul>
      {remove.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
    </section>
  )
}

/** For the publisher: edit, update from the event, delete. For admins: delete. */
function Publisher({ entry }: { entry: LibraryEntryDetail }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { club, members, me, isAdmin } = useClubContext()
  const mine = entry.publishedBy === me.userId
  const remove = useDeleteLibraryCourse(entry)
  const update = useUpdateFromEvent(entry)
  const [editing, setEditing] = useState(false)
  const [updatedNow, setUpdatedNow] = useState(false)
  if (!mine && !isAdmin) return null
  const updated = entry.updatedAt.slice(0, 16) !== entry.publishedAt.slice(0, 16)
  const eventLink = entry.sourceEventId ? (
    <Link to={`/clubs/${club.id}/events/${entry.sourceEventId}`} className="font-bold">
      {entry.title}
    </Link>
  ) : null
  const updateError =
    update.error instanceof UpdateError
      ? t(`library.entry.${update.error.code}`)
      : update.error instanceof ApiError && ['eventGone', 'noEventAccess', 'courseGone'].includes(update.error.code)
        ? t(`library.entry.${update.error.code as 'eventGone' | 'noEventAccess' | 'courseGone'}`)
        : update.error
          ? t('common.error')
          : null
  return (
    <section aria-labelledby="publisher-heading" className="flex flex-col gap-2.5 rounded-xl bg-subtle p-4">
      <h3 id="publisher-heading" className="m-0 text-[15px] font-extrabold text-ink">
        {mine
          ? t('library.entry.publishedByYou')
          : t('library.entry.publishedBy', { name: nameOf(members, entry.publishedBy, t('library.formerMember')) })}
      </h3>
      <span className="leading-normal">
        {eventLink ? (
          <>
            {t('library.entry.publishedFrom', { date: formatDate(entry.publishedAt) })} {eventLink}.
          </>
        ) : (
          t('library.entry.publishedFromGone', { date: formatDate(entry.publishedAt), event: entry.title })
        )}{' '}
        {updated && t('library.entry.updatedOn', { date: formatDate(entry.updatedAt) })}
      </span>
      {!mine && <span className="text-[13px] text-muted">{t('library.entry.adminHelp')}</span>}
      <div className="flex flex-wrap gap-2">
        {mine && (
          <>
            <Button size="lg" onClick={() => setEditing(true)}>
              {t('library.entry.editDetails')}
            </Button>
            <Button
              size="lg"
              disabled={update.isPending || !entry.sourceEventId}
              onClick={() => {
                setUpdatedNow(false)
                update.mutate(undefined, { onSuccess: () => setUpdatedNow(true) })
              }}
            >
              {t('library.entry.updateFromEvent')}
            </Button>
          </>
        )}
        <Button
          size="lg"
          variant="danger"
          disabled={remove.isPending}
          onClick={() =>
            window.confirm(t('library.entry.deleteConfirm', { name: entry.name })) &&
            remove.mutate(undefined, { onSuccess: () => navigate(`/clubs/${club.id}/library`) })
          }
        >
          {t('library.entry.delete')}
        </Button>
      </div>
      {mine && (
        <span className="text-[13px] font-medium text-muted">
          {entry.sourceEventId ? t('library.entry.updateHelp', { event: entry.title }) : t('library.entry.eventGone')}
        </span>
      )}
      {updatedNow && (
        <span role="status" className="text-[13px] font-semibold text-success">
          {t('library.entry.updated')}
        </span>
      )}
      {updateError && <ErrorMessage>{updateError}</ErrorMessage>}
      {remove.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
      {editing && <EditDetails entry={entry} onClose={() => setEditing(false)} />}
    </section>
  )
}

function EditDetails({ entry, onClose }: { entry: LibraryEntryDetail; onClose: () => void }) {
  const { t } = useTranslation()
  const edit = useEditLibraryCourse(entry)
  const [draft, setDraft] = useState<DetailsDraft>({
    name: entry.name,
    difficulty: entry.difficulty,
    area: entry.area,
    description: entry.description,
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (detailsReady(draft)) edit.mutate(draft, { onSuccess: onClose })
  }
  return (
    <Modal titleId="edit-details-heading" onClose={onClose} wide>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 id="edit-details-heading" className="m-0 text-[22px] font-extrabold text-ink">
          {t('library.entry.editHeading')}
        </h2>
        <LibraryDetailsFields id="edit-details" value={draft} onChange={setDraft} />
        {edit.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
        <div className="flex justify-end gap-2.5">
          <Button size="lg" onClick={onClose}>
            {t('library.publish.cancel')}
          </Button>
          <Button type="submit" size="lg" variant="primary" disabled={!detailsReady(draft) || edit.isPending}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
