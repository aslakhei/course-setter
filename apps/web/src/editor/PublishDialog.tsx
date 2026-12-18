// Publishing courses to the club library from the Print tab: for each chosen course its details (a new
// entry), or whether to update the entry already there (the publisher's own), or a note that someone
// else published it. Publishes, then makes the PDF too or not.
import type { Course } from '@course-setter/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type DetailsDraft, detailsReady, LibraryDetailsFields, nameOf } from '../components/library.tsx'
import { Button, ErrorMessage } from '../components/ui.tsx'
import { ApiError, type Member } from '../lib/api.ts'
import { formatDate } from '../lib/format.ts'
import { type Area, type LibrarySnapshot, type PublishedCourse, publishCourse, republishCourse, useLibraryRefresh } from '../lib/library.ts'
import { Modal } from './Dialogs.tsx'

type Plan =
  | { kind: 'new'; draft: DetailsDraft }
  | { kind: 'mine'; entry: PublishedCourse; update: boolean }
  | { kind: 'other'; entry: PublishedCourse }

/** What to do with each course: a new entry, or the entry it has (an update by default when it is the user's). */
export function initialPlans(courses: Course[], published: PublishedCourse[], userId: string, area: Area): Map<string, Plan> {
  return new Map(
    courses.map((c): [string, Plan] => {
      const entry = published.find(p => p.courseId === c.id)
      if (!entry) return [c.id, { kind: 'new', draft: { name: c.name, difficulty: null, area, description: '' } }]
      return [c.id, entry.publishedBy === userId ? { kind: 'mine', entry, update: true } : { kind: 'other', entry }]
    }),
  )
}

export function PublishDialog({
  eventId,
  clubId,
  clubName,
  courses,
  published,
  members,
  userId,
  area,
  snapshotOf,
  onCancel,
  onDone,
}: {
  eventId: string
  clubId: string
  clubName: string
  /** The chosen courses (not the all-controls page). */
  courses: Course[]
  published: PublishedCourse[]
  members: Member[]
  userId: string
  /** The area new entries start with (from the map's scale). */
  area: Area
  snapshotOf: (courseId: string) => LibrarySnapshot
  onCancel: () => void
  /** Published: the names now in the library; `makePdf` whether the PDF is to be made too. */
  onDone: (names: string[], makePdf: boolean) => void
}) {
  const { t } = useTranslation()
  const refresh = useLibraryRefresh()
  const [plans, setPlans] = useState(() => initialPlans(courses, published, userId, area))
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const setPlan = (courseId: string, plan: Plan) => setPlans(old => new Map(old).set(courseId, plan))
  const drafts = [...plans.values()].flatMap(p => (p.kind === 'new' ? [p.draft] : []))
  const missingName = drafts.some(d => !d.name.trim())
  const missingDifficulty = drafts.some(d => d.difficulty === null)
  const ready = drafts.every(detailsReady)

  const submit = async (makePdf: boolean) => {
    setBusy(true)
    setErrors([])
    const done: string[] = []
    const failed: string[] = []
    for (const course of courses) {
      const plan = plans.get(course.id)
      try {
        if (plan?.kind === 'new' && detailsReady(plan.draft)) {
          await publishCourse(eventId, course.id, snapshotOf(course.id), plan.draft)
          done.push(plan.draft.name.trim())
        } else if (plan?.kind === 'mine' && plan.update) {
          await republishCourse(plan.entry.id, snapshotOf(course.id))
          done.push(plan.entry.name)
        }
      } catch (error) {
        const code = error instanceof ApiError ? error.code : 'unknown'
        failed.push(
          code === 'alreadyPublished' || code === 'libraryFull' || code === 'snapshotTooLarge'
            ? t(`library.publish.${code}`, { course: course.name })
            : t('library.publish.failed', { course: course.name }),
        )
      }
    }
    await refresh({ clubId, eventId })
    setBusy(false)
    if (failed.length) setErrors(failed)
    else onDone(done, makePdf)
  }

  return (
    <Modal titleId="publish-heading" onClose={busy ? undefined : onCancel} wide>
      <div className="flex flex-col gap-1.5">
        <h2 id="publish-heading" className="m-0 text-[22px] font-extrabold tracking-[-0.01em] text-ink">
          {t('library.publish.heading')}
        </h2>
        <p className="m-0 leading-normal">{t('library.publish.intro', { club: clubName })}</p>
      </div>
      <div className="flex flex-col gap-3.5">
        {courses.map(course => {
          const plan = plans.get(course.id)
          if (!plan) return null
          return (
            <fieldset key={course.id} className="m-0 flex flex-col gap-3 rounded-xl border border-line px-4 pt-2 pb-4">
              <legend className="px-1.5 font-extrabold text-ink">
                {plan.kind === 'new'
                  ? t('library.publish.newEntry', { course: course.name })
                  : plan.kind === 'mine'
                    ? t('library.publish.inLibraryMine', {
                        course: course.name,
                        name: plan.entry.name,
                        date: formatDate(plan.entry.publishedAt),
                      })
                    : t('library.publish.inLibraryOther', { course: course.name, name: plan.entry.name })}
              </legend>
              {plan.kind === 'new' ? (
                <LibraryDetailsFields
                  id={`publish-${course.id}`}
                  value={plan.draft}
                  onChange={draft => setPlan(course.id, { ...plan, draft })}
                />
              ) : plan.kind === 'mine' ? (
                <div className="flex flex-col gap-2.5">
                  <label className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name={`publish-${course.id}`}
                      className="mt-0.5 size-4.5 accent-brand-600"
                      checked={plan.update}
                      onChange={() => setPlan(course.id, { ...plan, update: true })}
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="font-bold text-ink">{t('library.publish.update')}</span>
                      <span className="text-muted">{t('library.publish.updateHelp')}</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name={`publish-${course.id}`}
                      className="mt-0.5 size-4.5 accent-brand-600"
                      checked={!plan.update}
                      onChange={() => setPlan(course.id, { ...plan, update: false })}
                    />
                    <span className="font-bold text-ink">{t('library.publish.leave')}</span>
                  </label>
                </div>
              ) : (
                <span className="text-muted">
                  {t('library.publish.otherHelp', { publisher: nameOf(members, plan.entry.publishedBy, t('library.formerMember')) })}
                </span>
              )}
            </fieldset>
          )
        })}
      </div>
      {missingName && <span className="text-[13px] text-muted">{t('library.publish.nameMissing')}</span>}
      {missingDifficulty && <span className="text-[13px] text-muted">{t('library.publish.chooseDifficulty')}</span>}
      {errors.map(e => (
        <ErrorMessage key={e}>{e}</ErrorMessage>
      ))}
      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-3.5">
        <span className="grow basis-60 text-[13px] text-muted">{t('library.publish.footer')}</span>
        <Button size="lg" disabled={busy} onClick={onCancel}>
          {t('library.publish.cancel')}
        </Button>
        <Button size="lg" disabled={busy || !ready} onClick={() => void submit(false)}>
          {t('library.publish.onlyPublish')}
        </Button>
        <Button size="lg" variant="primary" disabled={busy || !ready} onClick={() => void submit(true)}>
          {t('library.publish.makeAndPublish')}
        </Button>
      </div>
    </Modal>
  )
}
