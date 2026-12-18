// The texts every template prints besides each course's own: the event's title and date (the event's
// name and date, as everywhere in the app) and a note ({note}, kept in the event document, so undo
// covers it). Course, length, climb, scale and contour come from each course.
import { type EventDoc, PRINT_NOTE_MAX, setPrintNote } from '@course-setter/core'
import { useTranslation } from 'react-i18next'
import { ErrorMessage, fieldClass } from '../components/ui.tsx'
import { type EventDetail, useUpdateEventDetails } from '../lib/events.ts'
import { CommitText, Field } from './LayoutProperties.tsx'

/** The longest event name the database takes. */
const NAME_MAX = 120

export function PageTexts({ doc, event, onEdit }: { doc: EventDoc; event: EventDetail; onEdit: (doc: EventDoc) => void }) {
  const { t } = useTranslation()
  const update = useUpdateEventDetails(event.clubId, event.id)
  return (
    <section aria-labelledby="page-texts-heading" className="flex flex-col gap-2.5 px-3 py-3">
      <h3 id="page-texts-heading" className="m-0 text-xs font-bold tracking-wide text-muted uppercase">
        {t('pageTexts.heading')}
      </h3>
      <div className="grid grid-cols-[1fr_9.5rem] gap-2.5">
        <Field label={t('pageTexts.title')} htmlFor="page-title">
          <CommitText
            id="page-title"
            value={event.name}
            maxLength={NAME_MAX}
            valid={v => v.trim() !== ''}
            onCommit={name => update.mutate({ name })}
          />
        </Field>
        <Field label={t('pageTexts.date')} htmlFor="page-date">
          <input
            id="page-date"
            type="date"
            className={`${fieldClass} w-full`}
            value={event.date ?? ''}
            onChange={e => update.mutate({ date: e.target.value || null })}
          />
        </Field>
      </div>
      <Field label={t('pageTexts.note')} htmlFor="page-note">
        <CommitText
          id="page-note"
          multiline
          value={doc.printNote ?? ''}
          maxLength={PRINT_NOTE_MAX}
          onCommit={note => onEdit(setPrintNote(doc, note))}
        />
      </Field>
      <p className="m-0 text-xs text-muted">{t('pageTexts.help')}</p>
      {update.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
    </section>
  )
}
