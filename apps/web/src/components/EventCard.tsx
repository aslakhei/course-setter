import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { EventSummary } from '../lib/events.ts'
import { dateParts, formatDate } from '../lib/format.ts'

/** Course pills shown on a card; the rest are counted. */
const COURSES_SHOWN = 4

/**
 * An event as a card: its date on a tile, name, map and who made it, and its courses. `setter` is the
 * name of whoever made it (null when they have left the club).
 */
export function EventCard({ event, setter, to }: { event: EventSummary; setter: string | null; to: string }) {
  const { t } = useTranslation()
  const shown = event.courseNames.slice(0, COURSES_SHOWN)
  const more = event.courseNames.length - shown.length
  return (
    <Link
      to={to}
      data-testid="event-card"
      className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3.5 no-underline hover:border-brand-200"
    >
      <DateTile date={event.date} />
      <span className="flex min-w-0 flex-[1_1_200px] flex-col gap-0.5">
        <span className="text-[15px] font-bold text-ink">{event.name}</span>
        <span className="font-medium text-muted">{[event.mapName, setter].filter(Boolean).join(' · ')}</span>
      </span>
      {shown.length > 0 && (
        <span className="flex flex-wrap gap-1">
          <span className="sr-only">{t('events.courses')}</span>
          {shown.map((name, i) => (
            // Course names need not be unique.
            // biome-ignore lint/suspicious/noArrayIndexKey: the list is only shown, never reordered
            <span key={i} className="rounded-full border border-line px-2.5 py-0.5 text-xs font-semibold text-body">
              {name}
            </span>
          ))}
          {more > 0 && <span className="px-1 py-0.5 text-xs font-semibold text-muted">{t('events.moreCourses', { count: more })}</span>}
        </span>
      )}
    </Link>
  )
}

/** Month and day on a soft tile; a small course (start, leg, control) when the event has no date. */
function DateTile({ date }: { date: string | null }) {
  const { t } = useTranslation()
  const parts = date ? dateParts(date) : null
  return (
    <span className="flex h-[52px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[10px] bg-subtle">
      {parts && date ? (
        <>
          <span aria-hidden="true" className="text-[11px] font-extrabold tracking-[0.04em] text-brand-600 uppercase">
            {parts.month}
          </span>
          <span aria-hidden="true" className="text-[21px] leading-none font-extrabold tracking-[-0.02em] text-ink">
            {parts.day}
          </span>
          <span className="sr-only">{formatDate(date)}</span>
        </>
      ) : (
        <>
          <svg viewBox="0 0 40 28" className="h-7 w-10 text-course" aria-hidden="true">
            <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M3 24 L9 13 L15 24 Z" />
              <line x1="14" y1="17" x2="24" y2="11" />
              <circle cx="30" cy="8" r="6" />
            </g>
          </svg>
          <span className="sr-only">{t('events.noDate')}</span>
        </>
      )}
    </span>
  )
}
