// Pieces the library pages and the publish dialog share: the difficulty badge, stars, the details form
// (name, difficulty, area, description) and the PDF button that makes a PDF on demand and downloads it.
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, type Member } from '../lib/api.ts'
import { downloadUrl, type ExportSummary, isPending } from '../lib/exports.ts'
import { AREAS, type Area, DIFFICULTIES, type Difficulty, type LibraryDetails, type LibraryEntry } from '../lib/library.ts'
import { Button, ErrorMessage, fieldClass } from './ui.tsx'

const badgeColours: Record<Difficulty, string> = {
  A: 'border-ink bg-ink text-canvas',
  B: 'border-brand-600 bg-brand-600 text-on-brand',
  C: 'border-brand-100 bg-brand-100 text-brand-700',
  N: 'border-brand-600 bg-surface text-brand-700',
}

/** The difficulty letter on its colour: A ink, B purple, C pale purple, N outlined. */
export function DifficultyBadge({ difficulty, size = 26 }: { difficulty: Difficulty; size?: number }) {
  const { t } = useTranslation()
  return (
    <span
      role="img"
      aria-label={t('library.difficultyName', { letter: difficulty, name: t(`library.difficulties.${difficulty}`) })}
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center rounded-[7px] border-2 text-[13px] font-extrabold ${badgeColours[difficulty]}`}
    >
      <span aria-hidden="true">{difficulty}</span>
    </span>
  )
}

export function StarIcon({ size = 16, filled = true, className = '' }: { size?: number; filled?: boolean; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  )
}

const ratingFormat = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const formatRating = (average: number) => ratingFormat.format(average)

/** "4.6 (12)" with a star, or "No ratings yet". */
export function RatingSummary({ entry }: { entry: Pick<LibraryEntry, 'ratingCount' | 'ratingTotal'> }) {
  const { t } = useTranslation()
  if (entry.ratingCount === 0) return <span className="text-muted">{t('library.noRatings')}</span>
  const average = formatRating(entry.ratingTotal / entry.ratingCount)
  return (
    <span
      role="img"
      className="inline-flex items-center gap-1"
      aria-label={t('library.ratingLabel', { average, count: entry.ratingCount })}
    >
      <StarIcon className="text-brand-600" />
      <span aria-hidden="true">
        <b className="text-ink">{average}</b> ({entry.ratingCount})
      </span>
    </span>
  )
}

export const kmOf = (metres: number) => (metres / 1000).toFixed(1)

/** A member's name, or "Former member" for someone no longer in the club (or whose account is deleted). */
export function nameOf(members: Member[], userId: string | null, former: string): string {
  return members.find(m => m.userId === userId)?.name || former
}

/** Options side by side, one chosen (radio buttons). */
export function Choice<T extends string>({
  name,
  label,
  options,
  value,
  text,
  onChange,
  help,
}: {
  name: string
  label: string
  options: readonly T[]
  value: T | null
  text: (option: T) => ReactNode
  onChange: (option: T) => void
  help?: string
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-xs font-bold text-muted">{label}</legend>
      <div className="flex w-fit gap-1 rounded-[10px] bg-subtle p-[3px]">
        {options.map(option => (
          <label
            key={option}
            className={`flex h-[34px] min-w-10 cursor-pointer items-center justify-center rounded-lg px-3 text-[14px] font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${option === value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            <input type="radio" name={name} className="sr-only" checked={option === value} onChange={() => onChange(option)} />
            {text(option)}
          </label>
        ))}
      </div>
      {help && <span className="text-xs font-medium text-muted">{help}</span>}
    </fieldset>
  )
}

export type DetailsDraft = Omit<LibraryDetails, 'difficulty'> & { difficulty: Difficulty | null }

/** The details form: name, difficulty, area and description. `id` keeps the field ids apart. */
export function LibraryDetailsFields({
  id,
  value,
  onChange,
}: {
  id: string
  value: DetailsDraft
  onChange: (value: DetailsDraft) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={`${id}-name`} className="flex flex-col gap-1.5 text-xs font-bold text-muted">
        {t('library.details.name')}
        <input
          id={`${id}-name`}
          className={`${fieldClass} h-10 text-base font-semibold text-ink`}
          value={value.name}
          maxLength={80}
          required
          onChange={e => onChange({ ...value, name: e.target.value })}
        />
      </label>
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <Choice
          name={`${id}-difficulty`}
          label={t('library.details.difficulty')}
          options={DIFFICULTIES}
          value={value.difficulty}
          text={d => d}
          onChange={difficulty => onChange({ ...value, difficulty })}
          help={t('library.difficultyHelp')}
        />
        <Choice
          name={`${id}-area`}
          label={t('library.details.area')}
          options={AREAS}
          value={value.area}
          text={a => t(`library.areas.${a}`)}
          onChange={(area: Area) => onChange({ ...value, area })}
        />
      </div>
      <label htmlFor={`${id}-description`} className="flex flex-col gap-1.5 text-xs font-bold text-muted">
        {t('library.details.description')}
        <textarea
          id={`${id}-description`}
          className={`${fieldClass} h-auto min-h-16 py-2 text-base font-medium text-ink`}
          rows={2}
          maxLength={2000}
          value={value.description}
          onChange={e => onChange({ ...value, description: e.target.value })}
        />
      </label>
    </div>
  )
}

/** Whether the details can be saved: a name and a difficulty. */
export const detailsReady = (d: DetailsDraft): d is LibraryDetails => d.name.trim().length > 0 && d.difficulty !== null

/** The user's PDF of the entry as it is now: one made before the entry was last updated does not count. */
export function currentExport(entry: Pick<LibraryEntry, 'updatedAt'>, x: ExportSummary | undefined): ExportSummary | undefined {
  return x && x.createdAt >= entry.updatedAt ? x : undefined
}

/**
 * Make a PDF of an entry, then download it: "PDF" asks for one, "Making…" while the worker makes it,
 * "Download" once it is ready. `big` is the entry page's wide button.
 */
export function LibraryPdfButton({
  entry,
  made,
  onRequest,
  requesting,
  requestError,
  big = false,
}: {
  entry: Pick<LibraryEntry, 'name' | 'updatedAt'>
  made: ExportSummary | undefined
  onRequest: () => void
  requesting: boolean
  requestError: Error | null
  big?: boolean
}) {
  const { t } = useTranslation()
  const [downloadFailed, setDownloadFailed] = useState(false)
  const x = currentExport(entry, made)
  const download = async (ready: ExportSummary) => {
    setDownloadFailed(false)
    try {
      window.location.assign(await downloadUrl(ready))
    } catch {
      setDownloadFailed(true)
    }
  }
  const pending = requesting || (x !== undefined && isPending(x))
  const size = big ? 'lg' : 'md'
  const wide = big ? 'h-12 w-full rounded-xl text-base font-extrabold' : ''
  // Which course, for screen readers: the name starts with what the button shows.
  const named = (text: string) => ({ text, label: `${text}${t('library.forCourse', { name: entry.name })}` })
  const making = named(big ? t('library.entry.makingPdf') : t('library.making'))
  const save = named(big ? t('library.entry.savePdf') : t('library.download'))
  const ask = named(big ? t('library.entry.downloadPdf') : t('library.pdf'))
  return (
    <span className={`flex flex-col gap-1 ${big ? 'items-stretch' : 'items-start'}`}>
      {pending ? (
        <Button size={size} variant={big ? 'primary' : 'secondary'} className={wide} disabled aria-label={making.label}>
          <span aria-hidden="true" className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-line border-t-brand-600" />
          {making.text}
        </Button>
      ) : x?.status === 'ready' ? (
        <Button size={size} variant="primary" className={wide} aria-label={save.label} onClick={() => void download(x)}>
          <DownloadIcon />
          {save.text}
        </Button>
      ) : (
        <Button
          size={size}
          variant={big ? 'primary' : 'secondary'}
          className={`${wide} ${big ? '' : 'font-bold text-brand-700'}`}
          aria-label={ask.label}
          onClick={onRequest}
        >
          {big && <DownloadIcon />}
          {ask.text}
        </Button>
      )}
      {x?.status === 'failed' && !pending && <span className="text-xs text-danger">{t('library.failed')}</span>}
      {requestError && (
        <ErrorMessage>
          {requestError instanceof ApiError && requestError.code === 'tooManyExports' ? t('print.tooMany') : t('common.error')}
        </ErrorMessage>
      )}
      {downloadFailed && <ErrorMessage>{t('print.downloadFailed')}</ErrorMessage>}
    </span>
  )
}

function DownloadIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
