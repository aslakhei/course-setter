// The club's course library: every course members have published, to filter, sort and print. A table on
// wide screens, cards on a phone; each course opens its own page (ratings, comments, the page it prints).
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DifficultyBadge, kmOf, LibraryPdfButton, nameOf, RatingSummary } from '../components/library.tsx'
import { Button, EmptyState, ErrorMessage, fieldClass, Loading } from '../components/ui.tsx'
import type { Member } from '../lib/api.ts'
import { formatDate } from '../lib/format.ts'
import {
  AREAS,
  type Area,
  averageRating,
  DIFFICULTIES,
  type Difficulty,
  type LibraryEntry,
  useLibraryCourses,
  useLibraryExports,
  useRequestLibraryExport,
} from '../lib/library.ts'
import { useClubContext } from './ClubLayout.tsx'

export const SORTS = ['newest', 'rated', 'shortest', 'longest'] as const
export type Sort = (typeof SORTS)[number]

export type LibraryFilter = { search: string; difficulty: Difficulty | null; area: Area | null; mapName: string | null; sort: Sort }
const NO_FILTER: LibraryFilter = { search: '', difficulty: null, area: null, mapName: null, sort: 'newest' }

/** The entries the filter lets through, in its order. `names` finds the publisher's and setter's names. */
export function filterEntries(entries: LibraryEntry[], f: LibraryFilter, names: (userId: string | null) => string): LibraryEntry[] {
  const words = f.search.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = entries.filter(e => {
    if (f.difficulty && e.difficulty !== f.difficulty) return false
    if (f.area && e.area !== f.area) return false
    if (f.mapName !== null && e.mapName !== f.mapName) return false
    const text = [e.name, e.mapName, e.title, names(e.publishedBy), names(e.setterId)].join(' ').toLowerCase()
    return words.every(w => text.includes(w))
  })
  const newest = (a: LibraryEntry, b: LibraryEntry) => b.publishedAt.localeCompare(a.publishedAt)
  const by: Record<Sort, (a: LibraryEntry, b: LibraryEntry) => number> = {
    newest,
    // Unrated last; equal averages: more ratings first.
    rated: (a, b) => (averageRating(b) ?? -1) - (averageRating(a) ?? -1) || b.ratingCount - a.ratingCount || newest(a, b),
    shortest: (a, b) => a.lengthM - b.lengthM || newest(a, b),
    longest: (a, b) => b.lengthM - a.lengthM || newest(a, b),
  }
  return shown.sort(by[f.sort])
}

export function ClubLibraryPage() {
  const { t } = useTranslation()
  const { club, members } = useClubContext()
  const entries = useLibraryCourses(club.id)
  const [filter, setFilter] = useState<LibraryFilter>(NO_FILTER)
  const former = t('library.formerMember')
  const shown = useMemo(
    () => filterEntries(entries.data ?? [], filter, userId => (userId ? (members.find(m => m.userId === userId)?.name ?? '') : '')),
    [entries.data, filter, members],
  )
  const mapNames = useMemo(() => [...new Set((entries.data ?? []).map(e => e.mapName))].sort((a, b) => a.localeCompare(b)), [entries.data])

  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-5 px-4 pt-6 pb-10 sm:px-5 sm:pt-7">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
          <h2 className="m-0 text-[22px] font-extrabold tracking-[-0.01em] text-ink">{t('library.heading')}</h2>
          <p className="m-0 font-medium text-muted">{t('library.intro')}</p>
        </div>
        {entries.data && <span className="font-semibold text-muted">{t('library.count', { count: entries.data.length })}</span>}
      </div>
      {entries.isError ? (
        <ErrorMessage>{t('common.error')}</ErrorMessage>
      ) : entries.data === undefined ? (
        <Loading label={t('common.loading')} />
      ) : entries.data.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EmptyState title={t('library.empty')}>{t('library.emptyHelp')}</EmptyState>
        </div>
      ) : (
        <>
          <Filters filter={filter} onFilter={setFilter} mapNames={mapNames} />
          {shown.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-xl border border-line bg-surface px-4 py-4">
              <span>{t('library.noMatch')}</span>
              <Button onClick={() => setFilter(NO_FILTER)}>{t('library.clearFilters')}</Button>
            </div>
          ) : (
            <>
              <LibraryTable entries={shown} members={members} former={former} />
              <LibraryCards entries={shown} />
              <p className="m-0 hidden font-medium text-muted md:block">{t('library.pdfNote')}</p>
            </>
          )}
        </>
      )}
    </main>
  )
}

function Toggle<T extends string>({
  id,
  label,
  options,
  value,
  text,
  onChange,
}: {
  id: string
  label: string
  options: readonly T[]
  value: T | null
  text: (option: T) => string
  onChange: (option: T | null) => void
}) {
  const { t } = useTranslation()
  const all: (T | null)[] = [null, ...options]
  return (
    <fieldset id={id} className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-xs font-bold text-muted">{label}</legend>
      <div className="flex w-fit gap-1 rounded-[10px] bg-subtle p-[3px]">
        {all.map(option => (
          <button
            key={option ?? 'all'}
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option)}
            className={`h-[34px] min-w-10 rounded-lg px-2.5 font-bold ${option === value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            {option === null ? t('library.all') : text(option)}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function Filters({ filter, onFilter, mapNames }: { filter: LibraryFilter; onFilter: (f: LibraryFilter) => void; mapNames: string[] }) {
  const { t } = useTranslation()
  const field = `${fieldClass} h-10 text-[15px] font-semibold text-ink`
  return (
    <search
      aria-label={t('library.filters')}
      className="flex flex-wrap items-end gap-x-4.5 gap-y-3 rounded-xl border border-line bg-surface px-4 py-3.5"
    >
      <label htmlFor="library-search" className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5 text-xs font-bold text-muted">
        {t('library.search')}
        <input
          id="library-search"
          type="search"
          className={`${field} font-medium`}
          placeholder={t('library.searchPlaceholder')}
          value={filter.search}
          onChange={e => onFilter({ ...filter, search: e.target.value })}
        />
      </label>
      <Toggle
        id="library-difficulty"
        label={t('library.difficulty')}
        options={DIFFICULTIES}
        value={filter.difficulty}
        text={d => d}
        onChange={difficulty => onFilter({ ...filter, difficulty })}
      />
      <Toggle
        id="library-area"
        label={t('library.area')}
        options={AREAS}
        value={filter.area}
        text={a => t(`library.areas.${a}`)}
        onChange={area => onFilter({ ...filter, area })}
      />
      <label htmlFor="library-map" className="flex flex-col gap-1.5 text-xs font-bold text-muted">
        {t('library.map')}
        <select
          id="library-map"
          className={field}
          value={filter.mapName ?? ''}
          onChange={e => onFilter({ ...filter, mapName: e.target.value === '' ? null : e.target.value })}
        >
          <option value="">{t('library.allMaps')}</option>
          {mapNames.map(name => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor="library-sort" className="flex flex-col gap-1.5 text-xs font-bold text-muted">
        {t('library.sort')}
        <select
          id="library-sort"
          className={field}
          value={filter.sort}
          onChange={e => onFilter({ ...filter, sort: e.target.value as Sort })}
        >
          {SORTS.map(s => (
            <option key={s} value={s}>
              {t(`library.sortBy.${s}`)}
            </option>
          ))}
        </select>
      </label>
    </search>
  )
}

const cell = 'border-b border-line px-3.5 py-3 text-left align-middle font-medium'

function LibraryTable({ entries, members, former }: { entries: LibraryEntry[]; members: Member[]; former: string }) {
  const { t } = useTranslation()
  const { club } = useClubContext()
  const made = useLibraryExports(club.id)
  const request = useRequestLibraryExport(club.id)
  return (
    <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface md:block">
      <table className="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="bg-subtle text-xs font-bold text-muted">
            <th scope="col" className={`${cell} w-[30%] font-bold`}>
              {t('library.columns.course')}
            </th>
            <th scope="col" className={`${cell} w-[10%] font-bold`}>
              {t('library.columns.level')}
            </th>
            <th scope="col" className={`${cell} w-[9%] font-bold`}>
              {t('library.columns.area')}
            </th>
            <th scope="col" className={`${cell} w-[8%] text-right font-bold`}>
              {t('library.columns.length')}
            </th>
            <th scope="col" className={`${cell} w-[8%] text-right font-bold`}>
              {t('library.columns.controls')}
            </th>
            <th scope="col" className={`${cell} w-[13%] font-bold`}>
              {t('library.columns.rating')}
            </th>
            <th scope="col" className={`${cell} w-[13%] font-bold`}>
              {t('library.columns.published')}
            </th>
            <th scope="col" className={`${cell} w-[9%]`}>
              <span className="sr-only">{t('library.columns.download')}</span>
            </th>
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>*]:border-b-0">
          {entries.map(e => (
            <tr key={e.id}>
              <th scope="row" className={cell}>
                <span className="flex flex-col gap-0.5">
                  <Link to={e.id} className="text-[15px] font-extrabold text-ink no-underline hover:underline">
                    {e.name}
                  </Link>
                  <span className="text-muted">{e.mapName}</span>
                </span>
              </th>
              <td className={cell}>
                <span className="inline-flex items-center gap-2">
                  <DifficultyBadge difficulty={e.difficulty} />
                  <span aria-hidden="true">{t(`library.difficulties.${e.difficulty}`)}</span>
                </span>
              </td>
              <td className={cell}>{t(`library.areas.${e.area}`)}</td>
              <td className={`${cell} text-right`}>{t('library.km', { km: kmOf(e.lengthM) })}</td>
              <td className={`${cell} text-right`}>{e.controlCount}</td>
              <td className={cell}>
                <RatingSummary entry={e} />
              </td>
              <td className={cell}>
                <span className={members.some(m => m.userId === e.publishedBy) ? '' : 'text-muted'}>
                  {nameOf(members, e.publishedBy, former)}
                </span>
                <br />
                <span className="text-muted">{formatDate(e.publishedAt)}</span>
              </td>
              <td className={cell}>
                <LibraryPdfButton
                  entry={e}
                  made={made.data?.get(e.id)}
                  onRequest={() => request.mutate(e.id)}
                  requesting={request.isPending && request.variables === e.id}
                  requestError={request.variables === e.id ? request.error : null}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** On a phone: a card per course, the whole card a link to its page. */
function LibraryCards({ entries }: { entries: LibraryEntry[] }) {
  const { t } = useTranslation()
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0 md:hidden">
      {entries.map(e => (
        <li key={e.id}>
          <Link
            to={e.id}
            className="flex items-center gap-3 rounded-[14px] border border-line bg-surface p-3 text-body no-underline hover:border-brand-200 hover:text-body"
          >
            <DifficultyBadge difficulty={e.difficulty} size={40} />
            <span className="flex min-w-0 grow flex-col gap-0.5">
              <span className="text-base font-extrabold text-ink">{e.name}</span>
              <span className="truncate text-[13px] font-semibold text-muted">
                {e.mapName} · {t('library.km', { km: kmOf(e.lengthM) })} · {t('library.controlCount', { count: e.controlCount })}
              </span>
              <span className="flex items-center gap-1 text-[13px]">
                <RatingSummary entry={e} />
                <span className="text-muted">· {t(`library.areas.${e.area}`)}</span>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
