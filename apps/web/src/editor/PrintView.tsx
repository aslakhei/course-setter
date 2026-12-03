// The print view's toolbar (which course's page is shown, paper, orientation) and panel (which courses
// to print, one PDF or one per course, making the PDF and downloading recent ones).
import {
  ALL_CONTROLS,
  type Course,
  type CourseDataOptions,
  courseDataXml,
  courseLength,
  DEFAULT_CELL_SIZE,
  type EventDoc,
  ORIENTATIONS,
  type Orientation,
  PAPERS,
  type Paper,
  type PrintSettings,
  safeFileName,
} from '@course-setter/core'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button, ErrorMessage, fieldClass } from '../components/ui.tsx'
import { ApiError } from '../lib/api.ts'
import { saveFile } from '../lib/download.ts'
import { downloadUrl, type ExportSummary, isPending, useExports, useRequestExport } from '../lib/exports.ts'
import { formatScale } from '../lib/format.ts'
import { formatKm } from './CoursePanel.tsx'
import type { AppliesTo } from './layout.ts'
import { CELL_SIZES, formatPaper, PRINT_SCALES, parseScale } from './print.ts'
import type { SaveStatus } from './useAutosave.ts'

export function Segmented<T extends string>({
  name,
  label,
  options,
  value,
  text,
  onChange,
}: {
  name: string
  label: string
  options: readonly T[]
  value: T
  text: (option: T) => string
  onChange: (option: T) => void
}) {
  return (
    <fieldset className="m-0 flex overflow-hidden rounded border border-field p-0">
      <legend className="sr-only">{label}</legend>
      {options.map((option, i) => (
        <label
          key={option}
          className={`flex h-[30px] cursor-pointer items-center px-2.5 text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${i ? 'border-l border-field' : ''} ${option === value ? 'bg-brand-50 font-semibold text-brand-700' : 'bg-surface hover:bg-subtle'}`}
        >
          <input type="radio" name={name} className="sr-only" checked={option === value} onChange={() => onChange(option)} />
          {text(option)}
        </label>
      ))}
    </fieldset>
  )
}

export function PrintToolbar({
  pages,
  course,
  settings,
  onCourse,
  onPaper,
  onScale,
  onFit,
  onCellSize,
  onDescriptions,
  numberOutline,
  onNumberOutline,
  onReset,
  canReset,
  appliesTo,
  onAppliesTo,
  own,
  onUseShared,
  onBack,
  mode,
  onMode,
}: {
  /** The courses, and the all-controls page when there are controls. */
  pages: Course[]
  course: Course
  settings: PrintSettings
  onCourse: (courseId: string) => void
  onPaper: (paper: Paper, orientation: Orientation) => void
  onScale: (scale: number) => void
  /** Centre the page on the course and make the scale smaller if it does not fit. */
  onFit: () => void
  onCellSize: (size: number) => void
  onDescriptions: (show: boolean) => void
  /** A white outline round the control numbers, on every course. */
  numberOutline: boolean
  onNumberOutline: (on: boolean) => void
  /** Put the shared page back to the defaults (centred on all courses). */
  onReset: () => void
  /** Whether the event has a shared page to put back (not before one is placed). */
  canReset: boolean
  /** Whether changes go to all courses (the shared page and size) or to this course only. */
  appliesTo: AppliesTo
  onAppliesTo: (to: AppliesTo) => void
  /** What the course has of its own instead of the shared page and size. */
  own: { page: boolean; size: boolean }
  /** Print the course with the shared page and size again. */
  onUseShared: () => void
  onBack: () => void
  /** Placing the page on the map, or editing its layout. */
  mode: 'page' | 'layout'
  onMode: (mode: 'page' | 'layout') => void
}) {
  const { t } = useTranslation()
  const scales: readonly number[] = PRINT_SCALES.includes(course.printScale as (typeof PRINT_SCALES)[number])
    ? PRINT_SCALES
    : [...PRINT_SCALES, course.printScale].sort((a, b) => a - b)
  return (
    <div
      role="toolbar"
      aria-label={t('print.toolbar')}
      className="flex min-h-11 flex-wrap items-center gap-2.5 border-t border-line-soft bg-surface px-3 py-1"
    >
      <Button onClick={onBack}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" />
        </svg>
        {t('print.back')}
      </Button>
      <span aria-hidden="true" className="h-5 w-px bg-line" />
      <Segmented
        name="print-mode"
        label={t('layout.modeLabel')}
        options={['page', 'layout'] as const}
        value={mode}
        text={m => t(`layout.mode.${m}`)}
        onChange={onMode}
      />
      <label htmlFor="print-course" className="text-[13px] text-muted">
        {t('print.pageOf')}
      </label>
      <select id="print-course" className={fieldClass} value={course.id} onChange={e => onCourse(e.target.value)}>
        {pages.map(c => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <Segmented
        name="print-applies-to"
        label={t('layout.appliesTo')}
        options={['all', 'course'] as const}
        value={appliesTo}
        text={o => (o === 'all' ? t('layout.allCourses') : t('layout.onlyCourse', { course: course.name }))}
        onChange={onAppliesTo}
      />
      {(own.page || own.size) && (
        <span className="text-[13px] text-muted" data-testid="print-own">
          {t(own.page && own.size ? 'print.own.both' : own.page ? 'print.own.page' : 'print.own.size')}
        </span>
      )}
      <span aria-hidden="true" className="h-5 w-px bg-line" />
      <Segmented
        name="print-paper"
        label={t('print.paper')}
        options={Object.keys(PAPERS) as Paper[]}
        value={settings.paper}
        text={p => p}
        onChange={p => onPaper(p, settings.orientation)}
      />
      <Segmented
        name="print-orientation"
        label={t('print.orientation')}
        options={ORIENTATIONS}
        value={settings.orientation}
        text={o => t(`print.${o}`)}
        onChange={o => onPaper(settings.paper, o)}
      />
      <label htmlFor="print-scale" className="text-[13px] text-muted">
        {t('print.scale')}
      </label>
      <ScaleField scale={course.printScale} scales={scales} onScale={onScale} />
      <Button size="sm" onClick={onFit} title={t('print.fitHelp')}>
        {t('print.fit')}
      </Button>
      <label htmlFor="print-cell-size" className="text-[13px] text-muted">
        {t('print.cellSize')}
      </label>
      <select
        id="print-cell-size"
        className={fieldClass}
        value={course.descriptionCellSize ?? DEFAULT_CELL_SIZE}
        title={t('print.cellSizeHelp')}
        onChange={e => onCellSize(Number(e.target.value))}
      >
        {CELL_SIZES.map(s => (
          <option key={s} value={s}>
            {t('print.cellSizeOption', { size: s })}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-1.5 text-[13px]">
        <input
          type="checkbox"
          className="size-4 accent-brand-600"
          checked={settings.layout.some(e => e.kind === 'descriptions')}
          onChange={e => onDescriptions(e.target.checked)}
        />
        {t('print.descriptions')}
      </label>
      <label className="flex items-center gap-1.5 text-[13px]" title={t('print.numberOutlineHelp')}>
        <input
          type="checkbox"
          className="size-4 accent-brand-600"
          checked={numberOutline}
          onChange={e => onNumberOutline(e.target.checked)}
        />
        {t('print.numberOutline')}
      </label>
      {appliesTo === 'all' ? (
        <Button size="sm" onClick={onReset} disabled={!canReset} title={t('print.resetHelp')}>
          {t('print.reset')}
        </Button>
      ) : (
        <Button size="sm" onClick={onUseShared} disabled={!own.page && !own.size} title={t('print.useSharedHelp')}>
          {t('print.useShared')}
        </Button>
      )}
      <span className="grow" />
      <span className="text-[13px] text-muted">{mode === 'layout' ? t('layout.hint') : t('print.hint')}</span>
    </div>
  )
}

const OTHER_SCALE = 'other'

/** The print scale: one of the usual ones from a list, or any other typed in. */
function ScaleField({ scale, scales, onScale }: { scale: number; scales: readonly number[]; onScale: (scale: number) => void }) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState<string | null>(null)
  if (typed === null) {
    return (
      <select
        id="print-scale"
        className={fieldClass}
        value={scale}
        title={t('print.scaleHelp')}
        onChange={e => (e.target.value === OTHER_SCALE ? setTyped(String(scale)) : onScale(Number(e.target.value)))}
      >
        {scales.map(s => (
          <option key={s} value={s}>
            {formatScale(s)}
          </option>
        ))}
        <option value={OTHER_SCALE}>{t('print.otherScale')}</option>
      </select>
    )
  }
  const parsed = parseScale(typed)
  const commit = () => {
    if (parsed === null) return
    setTyped(null)
    if (parsed !== scale) onScale(parsed)
  }
  return (
    <span className="flex items-center gap-1 text-[13px]">
      1:
      <input
        id="print-scale"
        className={`${fieldClass} w-20 ${parsed === null ? 'ring-1 ring-danger' : ''}`}
        inputMode="numeric"
        value={typed}
        title={parsed === null ? t('print.badScale') : t('print.scaleInputHelp')}
        aria-invalid={parsed === null}
        // biome-ignore lint/a11y/noAutofocus: the field opens when "Other scale" is chosen
        autoFocus
        onChange={e => setTyped(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setTyped(null)
        }}
        onBlur={() => (parsed === null ? setTyped(null) : commit())}
      />
    </span>
  )
}

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

export function PrintPanel({
  eventId,
  doc,
  pages,
  shown,
  saveStatus,
  settingsOf,
  courseData,
  onShow,
}: {
  eventId: string
  doc: EventDoc
  /** The courses, and the all-controls page when there are controls. */
  pages: Course[]
  /** What the IOF XML file needs besides the courses. */
  courseData: Omit<CourseDataOptions, 'createTime' | 'creator'>
  /** The course whose page is on the map. */
  shown: Course
  saveStatus: SaveStatus
  /** The settings a course prints with. */
  settingsOf: (course: Course) => PrintSettings
  onShow: (courseId: string) => void
}) {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState<Set<string>>(() => new Set([shown.id]))
  const [separate, setSeparate] = useState(false)
  const exports = useExports(eventId)
  const request = useRequestExport(eventId)
  const [downloadError, setDownloadError] = useState(false)
  const leftOut = useMemo(() => courseDataXml(doc, courseData).skipped, [doc, courseData])
  const downloadXml = () => {
    const { xml } = courseDataXml(doc, courseData)
    saveFile(`${safeFileName(courseData.eventName)}.xml`, new Blob([xml], { type: 'application/xml' }))
  }

  // In the event's order; courses deleted meanwhile drop out.
  const courseIds = pages.filter(c => chosen.has(c.id)).map(c => c.id)
  const toggle = (id: string) =>
    setChosen(old => {
      const next = new Set(old)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const names = (ids: string[]) =>
    ids
      .map(id => pages.find(c => c.id === id)?.name)
      .filter(Boolean)
      .join(', ')

  // The export prints the event as saved: wait for the latest changes to be saved.
  const saved = saveStatus === 'saved'
  const download = async (x: ExportSummary) => {
    setDownloadError(false)
    try {
      window.location.assign(await downloadUrl(x))
    } catch {
      setDownloadError(true)
    }
  }

  return (
    <aside
      aria-label={t('print.panel')}
      className="flex min-h-0 flex-[1_1_320px] flex-col overflow-auto border-l border-line bg-surface md:max-w-[340px]"
    >
      <div className="flex items-baseline gap-2 px-3 pt-3 pb-2">
        <h2 className="m-0 text-[15px] font-semibold">{t('print.panel')}</h2>
        <span className="text-xs text-muted">{t('print.selected', { count: courseIds.length, total: pages.length })}</span>
      </div>
      <ul className="m-0 list-none p-0">
        {pages.map(c => {
          const s = settingsOf(c)
          const isShown = c.id === shown.id
          return (
            <li key={c.id} className={`flex items-center gap-2.5 border-t border-line-soft px-3 py-2 ${isShown ? 'bg-select' : ''}`}>
              <input
                type="checkbox"
                id={`print-${c.id}`}
                className="size-4 accent-brand-600"
                checked={chosen.has(c.id)}
                onChange={() => toggle(c.id)}
              />
              <label htmlFor={`print-${c.id}`} className="flex grow flex-col text-[13px]">
                <span className={isShown ? 'font-semibold' : ''}>{c.name}</span>
                <span className="text-xs text-muted">
                  {c.id === ALL_CONTROLS
                    ? t('print.summaryAll', {
                        paper: formatPaper(s.paper, s.orientation, t),
                        scale: formatScale(c.printScale),
                        count: doc.controls.filter(x => x.kind === 'control').length,
                      })
                    : t('print.summary', {
                        paper: formatPaper(s.paper, s.orientation, t),
                        scale: formatScale(c.printScale),
                        length: formatKm(courseLength(doc, c)),
                      })}
                </span>
              </label>
              {isShown ? (
                <span className="text-xs text-info">{t('print.shown')}</span>
              ) : (
                <Button size="sm" aria-label={t('print.showCourse', { name: c.name })} onClick={() => onShow(c.id)}>
                  {t('print.show')}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <fieldset className="m-0 flex flex-col gap-1.5 border-0 border-t border-line px-3 py-3">
        <legend className="float-left mb-1 text-[13px] font-semibold">{t('print.files')}</legend>
        {[false, true].map(value => (
          <label key={String(value)} className="clear-both flex items-center gap-2 text-[13px]">
            <input
              type="radio"
              name="print-files"
              className="accent-brand-600"
              checked={separate === value}
              disabled={courseIds.length < 2}
              onChange={() => setSeparate(value)}
            />
            {value ? t('print.zip') : t('print.onePdf')}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <Button
          variant="primary"
          size="lg"
          disabled={courseIds.length === 0 || !saved || request.isPending}
          onClick={() => request.mutate({ courseIds, separate: separate && courseIds.length > 1 })}
        >
          {t('print.make', { count: courseIds.length })}
        </Button>
        {courseIds.length === 0 ? (
          <span className="text-xs text-muted">{t('print.chooseCourse')}</span>
        ) : saveStatus === 'unsaved' || saveStatus === 'saving' ? (
          <span className="text-xs text-muted">{t('print.waitForSave')}</span>
        ) : !saved ? (
          <span className="text-xs text-danger">{t('print.saveFirst')}</span>
        ) : null}
        {request.isError && (
          <ErrorMessage>
            {request.error instanceof ApiError && request.error.code === 'tooManyExports' ? t('print.tooMany') : t('common.error')}
          </ErrorMessage>
        )}
      </div>
      <section aria-labelledby="course-data-heading" className="flex flex-col items-start gap-1.5 border-t border-line px-3 py-3">
        <h3 id="course-data-heading" className="m-0 text-[13px] font-semibold">
          {t('print.courseData')}
        </h3>
        <span className="text-xs text-muted">{t('print.courseDataHelp')}</span>
        <Button onClick={downloadXml}>{t('print.downloadXml')}</Button>
        {leftOut.length > 0 && <span className="text-xs text-muted">{t('print.leftOut', { courses: leftOut.join(', ') })}</span>}
        <Link to="/help/livelox" target="_blank" className="text-[13px]">
          {t('print.liveloxHelp')}
        </Link>
      </section>
      <section aria-label={t('print.recent')} className="mt-auto flex flex-col gap-2 border-t border-line px-3 py-2.5">
        <h3 className="m-0 text-xs font-normal text-muted">{t('print.recent')}</h3>
        {exports.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
        {exports.data?.length === 0 && <span className="text-[13px] text-muted">{t('print.none')}</span>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {exports.data?.map(x => (
            <li key={x.id} data-testid="export" className="flex items-center gap-2 text-[13px]">
              {isPending(x) ? (
                <>
                  <span
                    aria-hidden="true"
                    className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-line border-t-brand-600"
                  />
                  <span className="grow">{t('print.making', { courses: names(x.courseIds) })}</span>
                </>
              ) : x.status === 'ready' ? (
                <>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    className="text-success"
                    strokeWidth="2.4"
                    aria-hidden="true"
                  >
                    <path d="M5 12l5 5 9-10" />
                  </svg>
                  <span className="flex grow flex-col">
                    <span className="break-all">{x.fileName}</span>
                    <span className="text-xs text-muted">{timeFormat.format(new Date(x.finishedAt ?? x.createdAt))}</span>
                  </span>
                  <Button size="sm" aria-label={t('print.downloadLabel', { name: x.fileName })} onClick={() => void download(x)}>
                    {t('print.download')}
                  </Button>
                </>
              ) : (
                <span className="flex grow flex-col">
                  <span className="text-danger">{t('print.failed', { courses: names(x.courseIds) })}</span>
                  {x.error && <span className="text-xs text-muted">{x.error}</span>}
                </span>
              )}
            </li>
          ))}
        </ul>
        {downloadError && <ErrorMessage>{t('print.downloadFailed')}</ErrorMessage>}
      </section>
    </aside>
  )
}
