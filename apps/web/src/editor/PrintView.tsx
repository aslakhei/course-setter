// Print mode: the bar above the map (fit, reset, show the whole page) and the panel (the page's paper,
// scale and look in tabs, and which pages to print, making the PDF and downloading recent ones).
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
import { type ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button, ErrorMessage, fieldClass } from '../components/ui.tsx'
import { ApiError, type Member } from '../lib/api.ts'
import { saveFile } from '../lib/download.ts'
import { downloadUrl, type ExportSummary, isPending, useExports, useRequestExport } from '../lib/exports.ts'
import { formatScale } from '../lib/format.ts'
import { type Area, type LibrarySnapshot, usePublishedCourses } from '../lib/library.ts'
import { formatKm } from './CoursePanel.tsx'
import { PanelFooter, PanelHead, PanelSection, PanelTabs } from './EditorPanel.tsx'
import type { AppliesTo } from './layout.ts'
import { PublishDialog } from './PublishDialog.tsx'
import { CELL_SIZES, formatPaper, PRINT_SCALES, parseScale } from './print.ts'
import { ariaKeysOf, withKeys } from './shortcuts.ts'
import { barButtonClass, Divider, MapBar } from './Toolbar.tsx'
import type { SaveStatus } from './useAutosave.ts'

export function Segmented<T extends string>({
  name,
  label,
  options,
  value,
  text,
  onChange,
  wide = false,
}: {
  name: string
  label: string
  options: readonly T[]
  value: T
  text: (option: T) => string
  onChange: (option: T) => void
  /** As wide as its container, the options sharing it equally. */
  wide?: boolean
}) {
  return (
    <fieldset className={`m-0 flex overflow-hidden rounded-lg border border-field p-0 ${wide ? 'w-full' : ''}`}>
      <legend className="sr-only">{label}</legend>
      {options.map((option, i) => (
        <label
          key={option}
          className={`flex h-[30px] cursor-pointer items-center px-2.5 ${wide ? 'grow basis-0 justify-center' : ''} text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${i ? 'border-l border-field' : ''} ${option === value ? 'bg-brand-50 font-semibold text-brand-700' : 'bg-surface hover:bg-subtle'}`}
        >
          <input type="radio" name={name} className="sr-only" checked={option === value} onChange={() => onChange(option)} />
          {text(option)}
        </label>
      ))}
    </fieldset>
  )
}

/** Print mode's bar above the map: what is done to the page on the map. */
export function PrintBar({
  onFit,
  onReset,
  canReset,
  appliesTo,
  own,
  onUseShared,
  onWholePage,
  undo,
}: {
  /** Centre the page on the course and make the scale smaller if it does not fit. */
  onFit: () => void
  /** Put the shared page back to the defaults (centred on all courses). */
  onReset: () => void
  /** Whether the event has a shared page to put back (not before one is placed). */
  canReset: boolean
  appliesTo: AppliesTo
  /** What the course has of its own instead of the shared page and size. */
  own: { page: boolean; size: boolean }
  /** Print the course with the shared page and size again. */
  onUseShared: () => void
  /** Show the whole page on screen. */
  onWholePage: () => void
  undo: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <MapBar label={t('print.toolbar')} hint={t('print.hint')}>
      <button type="button" className={barButtonClass()} onClick={onFit} title={t('print.fitHelp')}>
        {t('print.fit')}
      </button>
      {appliesTo === 'all' ? (
        <button type="button" className={barButtonClass()} onClick={onReset} disabled={!canReset} title={t('print.resetHelp')}>
          {t('print.reset')}
        </button>
      ) : (
        <button
          type="button"
          className={barButtonClass()}
          onClick={onUseShared}
          disabled={!own.page && !own.size}
          title={t('print.useSharedHelp')}
        >
          {t('print.useShared')}
        </button>
      )}
      <button
        type="button"
        className={barButtonClass()}
        onClick={onWholePage}
        title={withKeys(t('editor.wholePageHelp'), 'fit')}
        aria-keyshortcuts={ariaKeysOf('fit')}
      >
        {t('editor.wholePage')}
      </button>
      <Divider />
      {undo}
    </MapBar>
  )
}

/** "Changes apply to": all courses (the shared page and size) or the shown course only. */
export function AppliesToSwitch({
  course,
  appliesTo,
  onAppliesTo,
}: {
  course: Course
  appliesTo: AppliesTo
  onAppliesTo: (to: AppliesTo) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-muted">{t('layout.appliesTo')}</span>
      <Segmented
        name="applies-to"
        label={t('layout.appliesTo')}
        options={['all', 'course'] as const}
        value={appliesTo}
        text={o => (o === 'all' ? t('layout.allCourses') : t('layout.onlyCourse', { course: course.name }))}
        onChange={onAppliesTo}
        wide
      />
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

type PrintTab = 'page' | 'look' | 'output'

export function PrintPanel({
  eventId,
  doc,
  pages,
  shown,
  settings,
  picker,
  appliesTo,
  onAppliesTo,
  own,
  saveStatus,
  settingsOf,
  courseData,
  onShow,
  onPaper,
  onScale,
  onCellSize,
  onDescriptions,
  numberOutline,
  onNumberOutline,
  simple,
  note,
  library,
}: {
  eventId: string
  doc: EventDoc
  /** The courses, and the all-controls page when there are controls. */
  pages: Course[]
  /** What the IOF XML file needs besides the courses. */
  courseData: Omit<CourseDataOptions, 'createTime' | 'creator'>
  /** The course whose page is on the map, and its settings. */
  shown: Course
  settings: PrintSettings
  /** The course picker, as in every mode. */
  picker: ReactNode
  /** Whether changes go to all courses (the shared page and size) or to this course only. */
  appliesTo: AppliesTo
  onAppliesTo: (to: AppliesTo) => void
  /** What the course has of its own instead of the shared page and size. */
  own: { page: boolean; size: boolean }
  saveStatus: SaveStatus
  /** The settings a course prints with. */
  settingsOf: (course: Course) => PrintSettings
  onShow: (courseId: string) => void
  onPaper: (paper: Paper, orientation: Orientation) => void
  onScale: (scale: number) => void
  onCellSize: (size: number) => void
  onDescriptions: (show: boolean) => void
  /** A white outline round the control numbers, on every course. */
  numberOutline: boolean
  onNumberOutline: (on: boolean) => void
  /**
   * The Simple editor: changes go to every course, the description sheet is on the Page tab, and the
   * description size, number outline, one PDF per course and course data are left out.
   */
  simple: boolean
  /** What the Simple editor shows of Advanced content, under the picker. */
  note?: ReactNode
  /** Publishing to the club library: the club, its members, the user, and a course as the library keeps it. */
  library: {
    clubId: string
    clubName: string
    members: Member[]
    userId: string
    /** The area new entries start with. */
    area: Area
    snapshotOf: (courseId: string) => LibrarySnapshot
  }
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<PrintTab>('page')
  // Simple has no Symbols and look tab.
  const shownTab: PrintTab = simple && tab === 'look' ? 'page' : tab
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
  const scales: readonly number[] = PRINT_SCALES.includes(shown.printScale as (typeof PRINT_SCALES)[number])
    ? PRINT_SCALES
    : [...PRINT_SCALES, shown.printScale].sort((a, b) => a - b)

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

  // The club library: which courses are in it, and publishing the chosen ones (not the all-controls page).
  const published = usePublishedCourses(eventId)
  const entryOf = (courseId: string) => published.data?.find(p => p.courseId === courseId)
  const [alsoPublish, setAlsoPublish] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [publishedNow, setPublishedNow] = useState<string[] | null>(null)
  const publishable = pages.filter(c => chosen.has(c.id) && c.id !== ALL_CONTROLS)
  const makePdf = () => {
    request.mutate({ courseIds, separate: !simple && separate && courseIds.length > 1 })
    // The PDF being made shows in Output.
    setTab('output')
  }
  const download = async (x: ExportSummary) => {
    setDownloadError(false)
    try {
      window.location.assign(await downloadUrl(x))
    } catch {
      setDownloadError(true)
    }
  }

  const descriptionsSwitch = (
    <label className="flex items-center gap-2 text-[13px]">
      <input
        type="checkbox"
        className="size-4 accent-brand-600"
        checked={settings.layout.some(e => e.kind === 'descriptions')}
        onChange={e => onDescriptions(e.target.checked)}
      />
      {t('print.descriptions')}
    </label>
  )

  const page = (
    <>
      <PanelSection title={t('print.paper')}>
        <Segmented
          name="print-paper"
          label={t('print.paper')}
          options={Object.keys(PAPERS) as Paper[]}
          value={settings.paper}
          text={p => p}
          onChange={p => onPaper(p, settings.orientation)}
          wide
        />
        <Segmented
          name="print-orientation"
          label={t('print.orientation')}
          options={ORIENTATIONS}
          value={settings.orientation}
          text={o => t(`print.${o}`)}
          onChange={o => onPaper(settings.paper, o)}
          wide
        />
      </PanelSection>
      <PanelSection title={t('print.mapArea')}>
        <span className="flex items-center gap-2">
          <label htmlFor="print-scale" className="text-[13px]">
            {t('print.scale')}
          </label>
          <ScaleField scale={shown.printScale} scales={scales} onScale={onScale} />
        </span>
        <span className="text-xs text-muted">{t('print.scaleHelp')}</span>
      </PanelSection>
      {simple && <PanelSection title={t('print.descriptions')}>{descriptionsSwitch}</PanelSection>}
    </>
  )

  const look = (
    <>
      <PanelSection title={t('print.descriptions')}>
        {descriptionsSwitch}
        <span className="flex items-center gap-2">
          <label htmlFor="print-cell-size" className="text-[13px]">
            {t('print.cellSize')}
          </label>
          <select
            id="print-cell-size"
            className={fieldClass}
            value={shown.descriptionCellSize ?? DEFAULT_CELL_SIZE}
            onChange={e => onCellSize(Number(e.target.value))}
          >
            {CELL_SIZES.map(s => (
              <option key={s} value={s}>
                {t('print.cellSizeOption', { size: s })}
              </option>
            ))}
          </select>
        </span>
        <span className="text-xs text-muted">{t('print.cellSizeHelp')}</span>
      </PanelSection>
      <PanelSection title={t('print.look')}>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            className="size-4 accent-brand-600"
            checked={numberOutline}
            onChange={e => onNumberOutline(e.target.checked)}
          />
          {t('print.numberOutline')}
        </label>
        <span className="text-xs text-muted">{t('print.numberOutlineHelp')}</span>
      </PanelSection>
    </>
  )

  const output = (
    <>
      <div className="flex items-baseline gap-2 px-3 pt-3 pb-2">
        <h3 className="m-0 text-xs font-bold tracking-wide text-muted uppercase">{t('print.pages')}</h3>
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
              {entryOf(c.id) && (
                <span
                  className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold whitespace-nowrap text-brand-700"
                  title={t('library.publish.inLibraryHelp', { name: entryOf(c.id)?.name })}
                >
                  {t('library.publish.inLibrary')}
                </span>
              )}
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
      {!simple && (
        <>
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
        </>
      )}
      <section aria-label={t('print.recent')} className="flex flex-col gap-2 border-t border-line px-3 py-2.5">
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
    </>
  )

  return (
    <>
      <PanelHead>
        {picker}
        {!simple && <AppliesToSwitch course={shown} appliesTo={appliesTo} onAppliesTo={onAppliesTo} />}
        {!simple && (own.page || own.size) && (
          <span className="text-xs text-muted" data-testid="print-own">
            {t(own.page && own.size ? 'print.own.both' : own.page ? 'print.own.page' : 'print.own.size')}
          </span>
        )}
        {note}
      </PanelHead>
      <PanelTabs
        label={t('print.tabs.label')}
        tabs={(simple ? (['page', 'output'] as const) : (['page', 'look', 'output'] as const)).map(id => ({
          id,
          label: t(`print.tabs.${id}`),
        }))}
        value={shownTab}
        onChange={setTab}
      >
        {shownTab === 'page' ? page : shownTab === 'look' ? look : output}
      </PanelTabs>
      <PanelFooter>
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <input
            type="checkbox"
            className="size-4 accent-brand-600"
            checked={alsoPublish}
            onChange={e => {
              setAlsoPublish(e.target.checked)
              setPublishedNow(null)
            }}
          />
          {t('library.publish.also')}
        </label>
        {alsoPublish && publishable.length === 0 && courseIds.length > 0 && (
          <span className="text-xs text-muted">{t('library.publish.nothingToPublish')}</span>
        )}
        {alsoPublish && publishable.length > 0 && publishable.length < courseIds.length && (
          <span className="text-xs text-muted">{t('library.publish.allControlsLeftOut')}</span>
        )}
        <Button
          variant="primary"
          size="lg"
          // Publishing waits to know which courses are in the library already.
          disabled={courseIds.length === 0 || !saved || request.isPending || (alsoPublish && published.data === undefined)}
          onClick={() => (alsoPublish && publishable.length > 0 ? setPublishOpen(true) : makePdf())}
        >
          {t('print.make', { count: courseIds.length })}
        </Button>
        {publishedNow && publishedNow.length > 0 && (
          <span role="status" className="text-xs">
            {t('library.publish.done', { courses: publishedNow.join(', ') })}{' '}
            <Link to={`/clubs/${library.clubId}/library`}>{t('library.publish.open')}</Link>
          </span>
        )}
        {publishOpen && (
          <PublishDialog
            eventId={eventId}
            clubId={library.clubId}
            clubName={library.clubName}
            courses={publishable}
            published={published.data ?? []}
            members={library.members}
            userId={library.userId}
            area={library.area}
            snapshotOf={library.snapshotOf}
            onCancel={() => setPublishOpen(false)}
            onDone={(names, withPdf) => {
              setPublishOpen(false)
              setAlsoPublish(false)
              setPublishedNow(names)
              if (withPdf) makePdf()
            }}
          />
        )}
        {courseIds.length === 0 ? (
          <span className="text-xs text-muted">{t('print.chooseCourse')}</span>
        ) : saveStatus === 'unsaved' || saveStatus === 'saving' ? (
          <span className="text-xs text-muted">{t('print.waitForSave')}</span>
        ) : !saved ? (
          <span className="text-xs text-danger">{t('print.saveFirst')}</span>
        ) : (
          <span className="text-xs text-muted">{t('print.makeWhat', { courses: names(courseIds) })}</span>
        )}
        {request.isError && (
          <ErrorMessage>
            {request.error instanceof ApiError && request.error.code === 'tooManyExports' ? t('print.tooMany') : t('common.error')}
          </ErrorMessage>
        )}
      </PanelFooter>
    </>
  )
}
