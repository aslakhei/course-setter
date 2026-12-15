import { SPECIALS_BY_STANDARD, type Standard } from '@course-setter/core'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Menu, menuItemClass } from '../components/Menu.tsx'
import { ariaKeysOf, withKeys } from './shortcuts.ts'
import type { Tool } from './state.ts'

const icons: Record<Tool, ReactNode> = {
  select: <path d="M5 3l14 8-6 2-2 6z" stroke="currentColor" />,
  start: <path d="M12 4l8 15H4z" className="stroke-course" />,
  control: <circle cx="12" cy="12" r="7" className="stroke-course" />,
  finish: (
    <g className="stroke-course">
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="9" />
    </g>
  ),
  // An hourglass: ")(".
  crossingPoint: (
    <g className="stroke-course">
      <path d="M8 4c4 5 4 11 0 16" />
      <path d="M16 4c-4 5-4 11 0 16" />
    </g>
  ),
  bend: <path d="M4 18l6-10 10 4" stroke="currentColor" />,
  // The same hourglass, lighter: not part of any course.
  optionalCrossing: (
    <g className="stroke-course" strokeDasharray="3 2">
      <path d="M8 4c4 5 4 11 0 16" />
      <path d="M16 4c-4 5-4 11 0 16" />
    </g>
  ),
  mapIssue: <path d="M6 12h12" className="stroke-course" strokeWidth="4" />,
  markedRoute: <path d="M3 19L21 5" className="stroke-course" strokeDasharray="5 2.5" />,
  oobBoundary: <path d="M3 19L21 5" className="stroke-course" strokeWidth="4" />,
  oobArea: (
    <g className="stroke-course" strokeWidth="1.5">
      <rect x="4" y="4" width="16" height="16" />
      <path d="M4 12l8-8M4 20L20 4M12 20l8-8M12 4l8 8M4 4l16 16M4 12l8 8" />
    </g>
  ),
  oobRoute: <path d="M3 9l4 4m0-4l-4 4M10 9l4 4m0-4l-4 4M17 9l4 4m0-4l-4 4" className="stroke-course" />,
  crossingSection: <path d="M3 6q2 3 5 3h13M3 18q2-3 5-3h13" className="stroke-course" />,
  firstAid: <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" className="fill-course" />,
  refreshment: (
    <g className="stroke-course">
      <ellipse cx="12" cy="6" rx="7" ry="2" />
      <path d="M5 6l3 13h8l3-13" />
    </g>
  ),
  temporaryConstruction: <path d="M4 10l6-6 10 10-6 6z" strokeWidth="1" className="fill-course stroke-course" fillOpacity="0.5" />,
}

/**
 * Special course planning symbols (ISOM 2017-2 / ISSprOM 2019-2, 7xx): the crossing point (a stop on the
 * course) and the special symbols of the event's standard.
 */
const specialTools = (standard: Standard): Tool[] => [
  'crossingPoint',
  'optionalCrossing',
  'mapIssue',
  'markedRoute',
  ...SPECIALS_BY_STANDARD[standard].filter(kind => kind !== 'optionalCrossing'),
]

function Icon({ tool }: { tool: Tool }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" strokeWidth="2" aria-hidden="true">
      {icons[tool]}
    </svg>
  )
}

export function Divider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />
}

/** A button in the bar above the map; `active` for the chosen tool. */
export const barButtonClass = (active = false) =>
  `flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] disabled:text-faint disabled:hover:bg-transparent ${active ? 'border-brand-200 bg-brand-50 font-semibold' : 'border-transparent hover:bg-subtle'}`

/** The bar above the map: what is placed or done on the map in each mode, and a hint at the end. */
export function MapBar({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="flex min-h-11 flex-wrap items-center gap-1 border-t border-line-soft bg-surface px-3 py-1"
    >
      {children}
      {/* One line in every mode, so the map stays put when the mode changes; the whole hint on hover. */}
      <span title={hint} className="min-w-0 flex-1 truncate pl-3 text-right text-[13px] text-muted">
        {hint}
      </span>
    </div>
  )
}

export function UndoRedo({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        title={withKeys(t('editor.undo'), 'undo')}
        aria-keyshortcuts={ariaKeysOf('undo')}
        className={barButtonClass()}
      >
        {t('editor.undo')}
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        title={withKeys(t('editor.redo'), 'redo')}
        aria-keyshortcuts={ariaKeysOf('redo')}
        className={barButtonClass()}
      >
        {t('editor.redo')}
      </button>
    </>
  )
}

export function Toolbar({
  standard,
  simple,
  tool,
  onTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  hint,
}: {
  standard: Standard
  /** The Simple editor: start, controls and finish only (no special symbols, no bends). */
  simple: boolean
  tool: Tool
  onTool: (tool: Tool) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  hint: string
}) {
  const { t } = useTranslation()
  const toolButton = (name: Tool) => (
    <button
      key={name}
      type="button"
      aria-pressed={tool === name}
      title={withKeys(t(`editor.tools.${name}`), name)}
      aria-keyshortcuts={ariaKeysOf(name)}
      onClick={() => onTool(name)}
      className={barButtonClass(tool === name)}
    >
      <Icon tool={name} />
      {t(`editor.tools.${name}`)}
    </button>
  )
  const specials = specialTools(standard)
  const special = specials.includes(tool) ? tool : null

  return (
    <MapBar label={t('editor.tools.label')} hint={hint}>
      {toolButton('select')}
      <Divider />
      {(['start', 'control', 'finish'] as const).map(toolButton)}
      {!simple && (
        <>
          <Menu
            label={t('editor.tools.special')}
            buttonClassName={barButtonClass(special !== null)}
            button={
              <>
                {special && <Icon tool={special} />}
                {special ? t(`editor.tools.${special}`) : t('editor.tools.special')}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </>
            }
          >
            {close => (
              <ul className="m-0 list-none p-0">
                {specials.map(name => (
                  <li key={name}>
                    <button
                      type="button"
                      className={`${menuItemClass} ${tool === name ? 'font-semibold' : ''}`}
                      aria-pressed={tool === name}
                      title={withKeys(t(`editor.tools.${name}`), name)}
                      aria-keyshortcuts={ariaKeysOf(name)}
                      onClick={() => {
                        onTool(name)
                        close()
                      }}
                    >
                      <Icon tool={name} />
                      {t(`editor.tools.${name}`)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Menu>
          <Divider />
          {toolButton('bend')}
        </>
      )}
      <Divider />
      <UndoRedo canUndo={canUndo} canRedo={canRedo} onUndo={onUndo} onRedo={onRedo} />
    </MapBar>
  )
}
