import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useSession } from '../auth/useSession.ts'
import { EventCard } from '../components/EventCard.tsx'
import { CalendarIcon } from '../components/icons.tsx'
import { Button, EmptyState, ErrorMessage, fieldClass, Loading, Panel, SectionHeading } from '../components/ui.tsx'
import { type EventSummary, useCreateEvent, useDeleteEvent, useEvents } from '../lib/events.ts'
import { formatDate } from '../lib/format.ts'
import { latestReady, useMaps } from '../lib/maps.ts'
import { useClubContext } from './ClubLayout.tsx'

export function ClubEventsPage() {
  return (
    <main className="mx-auto flex max-w-[1200px] flex-wrap items-start gap-7 px-5 pt-7 pb-10">
      <EventsList />
      <CreateEventPanel />
    </main>
  )
}

function EventsList() {
  const { t } = useTranslation()
  const { club, members } = useClubContext()
  const events = useEvents(club.id)
  const nameOf = (userId: string | null) => members.find(m => m.userId === userId)?.name || null
  return (
    <section aria-labelledby="events-heading" className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5">
      <SectionHeading id="events-heading" title={t('events.heading')} {...(events.data ? { count: events.data.length } : {})} />
      {events.isError ? (
        <ErrorMessage>{t('common.error')}</ErrorMessage>
      ) : events.data === undefined ? (
        <Loading label={t('common.loading')} />
      ) : events.data.length === 0 ? (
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
          {events.data.map(event => (
            <li key={event.id}>
              <EventCard
                event={event}
                setter={nameOf(event.createdBy)}
                to={event.id}
                note={t('events.updated', { date: formatDate(event.updatedAt) })}
                actions={<DeleteEvent event={event} />}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Admins delete any event, others the ones they made. */
function DeleteEvent({ event }: { event: EventSummary }) {
  const { t } = useTranslation()
  const session = useSession()
  const { club, isAdmin } = useClubContext()
  const remove = useDeleteEvent(club.id)
  if (!isAdmin && event.createdBy !== session?.user.id) return null
  return (
    <Button
      size="sm"
      variant="danger"
      aria-label={t('events.deleteNamed', { event: event.name })}
      disabled={remove.isPending}
      onClick={() => window.confirm(t('events.deleteConfirm', { event: event.name })) && remove.mutate(event.id)}
    >
      {t('events.delete')}
    </Button>
  )
}

function CreateEventPanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { club } = useClubContext()
  const maps = useMaps(club.id)
  const create = useCreateEvent(club.id)
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [map, setMap] = useState('')

  const choices = (maps.data ?? []).flatMap(m => {
    const v = latestReady(m)
    return v ? [{ versionId: v.id, label: t('events.mapOption', { map: m.name, version: v.version }) }] : []
  })
  const versionId = map || choices[0]?.versionId || ''

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !versionId) return
    create.mutate({ name, mapVersionId: versionId, date: date || null }, { onSuccess: id => navigate(id) })
  }

  return (
    <Panel title={t('events.createHeading')} titleId="create-event-heading" className="flex-[1_1_320px]">
      {maps.data !== undefined && choices.length === 0 ? (
        <p className="m-0 px-3.5 py-3 text-body">{t('events.noMaps')}</p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-2.5 px-3.5 py-3">
          <span className="text-body">{t('events.createHelp')}</span>
          <label htmlFor="event-name" className="text-[13px] font-semibold">
            {t('events.name')}
          </label>
          <input id="event-name" className={fieldClass} value={name} maxLength={120} required onChange={e => setName(e.target.value)} />
          <label htmlFor="event-date" className="text-[13px] font-semibold">
            {t('events.date')}
          </label>
          <input id="event-date" type="date" className={fieldClass} value={date} onChange={e => setDate(e.target.value)} />
          <label htmlFor="event-map" className="text-[13px] font-semibold">
            {t('events.map')}
          </label>
          <select id="event-map" className={fieldClass} value={versionId} onChange={e => setMap(e.target.value)}>
            {choices.map(c => (
              <option key={c.versionId} value={c.versionId}>
                {c.label}
              </option>
            ))}
          </select>
          {create.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
          <Button type="submit" variant="primary" className="self-start" disabled={!name.trim() || !versionId || create.isPending}>
            {t('events.create')}
          </Button>
        </form>
      )}
    </Panel>
  )
}
