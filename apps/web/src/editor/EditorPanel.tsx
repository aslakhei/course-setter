// The editor's side panel, the same in every mode: the mode switch, the course picker, what the mode
// shows for the course, its tabs, and its main action at the bottom.
import { type Course, courseLength, type EventDoc } from '@course-setter/core'
import { type FormEvent, type KeyboardEvent, type ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, fieldClass } from '../components/ui.tsx'
import { formatKm } from './CoursePanel.tsx'
import type { AdvancedItem } from './level.ts'
import { ariaKeysOf, withKeys } from './shortcuts.ts'
import { ALL_CONTROLS } from './state.ts'

export const MODES = ['courses', 'print', 'layout'] as const
export type Mode = (typeof MODES)[number]

/** The mode in the URL (`?mode=print`, `?mode=layout`; none: Courses). Older print links (`?view=print`) still work. */
export function modeOf(params: URLSearchParams): Mode {
  const mode = params.get('mode')
  if (mode === 'layout') return 'layout'
  if (mode === 'print' || params.get('view') === 'print') return 'print'
  return 'courses'
}

const modeIcons: Record<Mode, ReactNode> = {
  // A start triangle, a control circle and the leg between.
  courses: (
    <>
      <path d="M5 4l4 7H1z" />
      <circle cx="18" cy="17" r="4" />
      <path d="M8 10l7 5" />
    </>
  ),
  // A printer.
  print: (
    <>
      <path d="M7 9V3h10v6" />
      <rect x="3" y="9" width="18" height="8" rx="2" />
      <path d="M7 14h10v7H7z" />
    </>
  ),
  // A page with blocks on it.
  layout: (
    <>
      <rect x="4" y="2" width="16" height="20" rx="1.5" />
      <path d="M8 6h8M8 10h4M8 15h8v3H8z" />
    </>
  ),
}

export function EditorPanel({
  mode,
  onMode,
  canPrint,
  hidden = false,
  children,
}: {
  mode: Mode
  onMode: (mode: Mode) => void
  /** Whether there is a page to print (a course, or controls). */
  canPrint: boolean
  /** Hidden in full screen; kept, so its tabs and fields stay as they were. */
  hidden?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <aside
      hidden={hidden}
      aria-label={t(`editor.mode.${mode}`)}
      className="flex min-h-0 flex-[1_1_320px] flex-col border-l border-line bg-surface md:max-w-[340px]"
    >
      <fieldset className="m-3 mb-2.5 grid grid-cols-3 gap-1 rounded-xl border-0 bg-subtle p-1">
        <legend className="sr-only">{t('editor.mode.label')}</legend>
        {MODES.map(m => (
          <button
            key={m}
            type="button"
            aria-pressed={m === mode}
            title={withKeys(t(`editor.mode.${m}`), `mode-${m}`)}
            aria-keyshortcuts={ariaKeysOf(`mode-${m}`)}
            disabled={m !== 'courses' && !canPrint}
            onClick={() => m !== mode && onMode(m)}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-[13px] disabled:text-faint ${m === mode ? 'bg-surface font-semibold text-brand-700 shadow-sm' : 'text-body enabled:hover:text-ink'}`}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {modeIcons[m]}
            </svg>
            {t(`editor.mode.${m}`)}
          </button>
        ))}
      </fieldset>
      {children}
    </aside>
  )
}

/** The top of the panel: the course picker and what the mode shows for the course. */
export function PanelHead({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2.5 border-b border-line px-3 pb-3">{children}</div>
}

/**
 * The course picker, the same in every mode: All controls (when it can be shown) and the courses, and
 * a new course.
 */
export function CoursePicker({
  doc,
  value,
  allControls,
  onCourse,
  onNewCourse,
}: {
  doc: EventDoc
  /** A course id, or ALL_CONTROLS. */
  value: string
  /** Whether All controls is offered (printing needs controls). */
  allControls: boolean
  onCourse: (courseId: string) => void
  onNewCourse: (name: string) => void
}) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const addCourse = (e: FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    onNewCourse(newName)
    setNewName('')
    setAdding(false)
  }
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex gap-1.5">
        <label htmlFor="editor-course" className="sr-only">
          {t('editor.course')}
        </label>
        <select id="editor-course" className={`${fieldClass} grow font-semibold`} value={value} onChange={e => onCourse(e.target.value)}>
          {allControls && <option value={ALL_CONTROLS}>{t('editor.allControls', { count: doc.controls.length })}</option>}
          {doc.courses.map((c: Course) => (
            <option key={c.id} value={c.id}>
              {t('editor.courseOption', { name: c.name, length: t('editor.km', { km: formatKm(courseLength(doc, c)) }) })}
            </option>
          ))}
        </select>
        <Button aria-label={t('editor.newCourse')} title={t('editor.newCourse')} aria-expanded={adding} onClick={() => setAdding(a => !a)}>
          +
        </Button>
      </span>
      {adding && (
        <form onSubmit={addCourse} className="flex gap-1.5">
          <label htmlFor="new-course" className="sr-only">
            {t('editor.newCourseName')}
          </label>
          <input
            id="new-course"
            className={`${fieldClass} grow`}
            placeholder={t('editor.newCourseName')}
            maxLength={60}
            value={newName}
            onChange={e => setNewName(e.target.value)}
          />
          <Button type="submit" variant="primary" disabled={!newName.trim()}>
            {t('editor.addCourse')}
          </Button>
        </form>
      )}
    </div>
  )
}

/** The mode's tabs and the shown tab's content, which scrolls on its own. */
export function PanelTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  children,
}: {
  label: string
  tabs: readonly { id: T; label: string }[]
  value: T
  onChange: (tab: T) => void
  children: ReactNode
}) {
  const base = useId()
  // Arrow keys move between the tabs, as in any tab list.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const at = tabs.findIndex(tab => tab.id === value)
    const next = tabs[(at + step + tabs.length) % tabs.length]
    if (!next) return
    onChange(next.id)
    document.getElementById(`${base}-${next.id}`)?.focus()
  }
  return (
    <>
      <div role="tablist" aria-label={label} className="flex shrink-0 gap-4 border-b border-line px-3" onKeyDown={onKey}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            id={`${base}-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={tab.id === value}
            aria-controls={`${base}-panel`}
            tabIndex={tab.id === value ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={`py-2.5 text-[13px] ${tab.id === value ? 'font-semibold text-ink shadow-[inset_0_-2px_0_var(--color-brand-600)]' : 'text-body hover:text-ink'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${value}`} className="flex min-h-0 grow flex-col overflow-auto">
        {children}
      </div>
    </>
  )
}

/** The panel's content without tabs (All controls), scrolling like a tab's. */
export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 grow flex-col overflow-auto">{children}</div>
}

/** A group of settings in a tab, with a small heading. */
export function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col items-start gap-2 border-b border-line-soft px-3 py-3 last:border-b-0">
      <h3 id={id} className="m-0 text-xs font-bold tracking-wide text-muted uppercase">
        {title}
      </h3>
      {children}
    </section>
  )
}

/**
 * In the Simple editor: what the event has that only the Advanced editor makes or changes. It is kept
 * and printed; the button switches to Advanced.
 */
export function AdvancedNote({ items, onAdvanced }: { items: AdvancedItem[]; onAdvanced: () => void }) {
  const { t } = useTranslation()
  if (items.length === 0) return null
  const list = items
    .map(item =>
      'count' in item
        ? t(`level.note.${item.kind}`, { count: item.count })
        : 'courses' in item
          ? t(`level.note.${item.kind}`, { courses: item.courses.join(', ') })
          : t(`level.note.${item.kind}`),
    )
    .join(', ')
  return (
    <div role="note" data-testid="advanced-note" className="flex flex-col items-start gap-1.5 rounded-lg bg-subtle px-2.5 py-2 text-xs">
      <span>
        <strong className="font-semibold text-ink">{t('level.note.heading')}:</strong> {list}.
      </span>
      <span className="text-muted">{t('level.note.kept')}</span>
      <Button size="sm" onClick={onAdvanced}>
        {t('level.note.switch')}
      </Button>
    </div>
  )
}

/** The mode's main action, at the bottom of the panel. */
export function PanelFooter({ children }: { children: ReactNode }) {
  return <div className="flex shrink-0 flex-col gap-2 border-t border-line px-3 py-3">{children}</div>
}
