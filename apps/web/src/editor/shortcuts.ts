// The editor's keyboard shortcuts, all in one place: the keys that run a command (chosen here), and the
// keys handled where they act (undo, delete, drawing, nudging, panning), listed so the shortcut list and
// the tooltips show every key. Keys follow OCAD where a browser allows (V select, A edit points, P last
// tool, Space+drag pan); Ctrl+R (reload), F7 (caret browsing) and Tab (focus order) stay the browser's.
import type { EditorLevel } from '../lib/profile.ts'
import type { Mode } from './EditorPanel.tsx'
import { toolAllowed } from './level.ts'
import type { Tool } from './state.ts'

export type ViewCommand = 'in' | 'out' | 'fit'

export type Command =
  | { kind: 'tool'; tool: Tool }
  | { kind: 'lastTool' }
  | { kind: 'mode'; mode: Mode }
  | { kind: 'view'; view: ViewCommand }
  | { kind: 'help' }
  | { kind: 'fullScreen' }

export const SHORTCUT_GROUPS = ['tools', 'edit', 'view', 'modes'] as const
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number]

export type Shortcut = {
  id: string
  /** The keys as shown: "S", "Ctrl+Z", "Space+drag". */
  keys: string
  /** The `event.key` values that run the command (letters in lower case); none: handled where it acts. */
  match?: readonly string[]
  /** The modes the shortcut works in. */
  modes: readonly Mode[]
  group: ShortcutGroup
  command?: Command
  /** Translation key of what it does. */
  label: string
  /** Only in the Advanced editor (drawing lines and areas). */
  advanced?: true
}

const ALL: readonly Mode[] = ['courses', 'print', 'layout']
const COURSES: readonly Mode[] = ['courses']
const DRAWING: readonly Mode[] = ['courses', 'layout']

const tool = (id: Tool, key: string): Shortcut => ({
  id,
  keys: key.toUpperCase(),
  match: [key],
  modes: COURSES,
  group: 'tools',
  command: { kind: 'tool', tool: id },
  label: `editor.tools.${id}`,
})

const mode = (id: Mode, key: string): Shortcut => ({
  id: `mode-${id}`,
  keys: key,
  match: [key],
  modes: ALL,
  group: 'modes',
  command: { kind: 'mode', mode: id },
  label: `editor.mode.${id}`,
})

export const SHORTCUTS: readonly Shortcut[] = [
  tool('select', 'v'),
  tool('start', 's'),
  tool('control', 'c'),
  tool('finish', 'f'),
  tool('bend', 'a'),
  { id: 'lastTool', keys: 'P', match: ['p'], modes: COURSES, group: 'tools', command: { kind: 'lastTool' }, label: 'shortcuts.lastTool' },
  tool('crossingPoint', 'x'),
  tool('mapIssue', 'm'),
  tool('markedRoute', 'r'),
  tool('oobArea', 'o'),

  { id: 'undo', keys: 'Ctrl+Z', modes: ALL, group: 'edit', label: 'editor.undo' },
  { id: 'redo', keys: 'Ctrl+Y, Ctrl+Shift+Z', modes: ALL, group: 'edit', label: 'editor.redo' },
  { id: 'delete', keys: 'Delete', modes: DRAWING, group: 'edit', label: 'shortcuts.delete' },
  { id: 'removeFromCourse', keys: 'Ctrl+click', modes: COURSES, group: 'edit', label: 'shortcuts.removeFromCourse' },
  { id: 'finishLine', keys: 'Enter', modes: DRAWING, group: 'edit', label: 'shortcuts.finishLine', advanced: true },
  { id: 'removePoint', keys: 'Backspace', modes: DRAWING, group: 'edit', label: 'shortcuts.removePoint', advanced: true },
  { id: 'escape', keys: 'Esc', modes: DRAWING, group: 'edit', label: 'shortcuts.escape' },
  { id: 'drag', keys: 'Drag', modes: DRAWING, group: 'edit', label: 'shortcuts.drag' },
  { id: 'nudgeMap', keys: 'Arrow keys', modes: COURSES, group: 'edit', label: 'shortcuts.nudgeMap' },
  { id: 'nudgeMapFar', keys: 'Shift+arrow keys', modes: COURSES, group: 'edit', label: 'shortcuts.nudgeMapFar' },
  { id: 'nudge', keys: 'Arrow keys', modes: ['layout'], group: 'edit', label: 'shortcuts.nudge' },
  { id: 'nudgeFar', keys: 'Shift+arrow keys', modes: ['layout'], group: 'edit', label: 'shortcuts.nudgeFar' },

  {
    id: 'zoomIn',
    keys: '+',
    match: ['+', '='],
    modes: ALL,
    group: 'view',
    command: { kind: 'view', view: 'in' },
    label: 'shortcuts.zoomIn',
  },
  { id: 'zoomOut', keys: '−', match: ['-'], modes: ALL, group: 'view', command: { kind: 'view', view: 'out' }, label: 'shortcuts.zoomOut' },
  { id: 'fit', keys: 'Home', match: ['Home'], modes: ALL, group: 'view', command: { kind: 'view', view: 'fit' }, label: 'shortcuts.fit' },
  { id: 'pan', keys: 'Space+drag', modes: ALL, group: 'view', label: 'shortcuts.pan' },
  {
    id: 'fullScreen',
    keys: '\\',
    match: ['\\'],
    modes: ALL,
    group: 'view',
    command: { kind: 'fullScreen' },
    label: 'shortcuts.fullScreen',
  },

  mode('courses', '1'),
  mode('print', '2'),
  mode('layout', '3'),
  { id: 'help', keys: '?', match: ['?'], modes: ALL, group: 'modes', command: { kind: 'help' }, label: 'shortcuts.help' },
]

/** What Simple still does in Layout: undo and redo, and dragging the description sheet. */
const SIMPLE_LAYOUT_EDITS = new Set(['undo', 'redo', 'drag'])

/**
 * The shortcuts of an editor level. Simple has no tools beyond start, control and finish, draws no
 * lines or areas, and edits nothing on the page in Layout but the description sheet's place (it
 * applies templates there).
 */
export function shortcutsFor(level: EditorLevel): Shortcut[] {
  if (level === 'advanced') return [...SHORTCUTS]
  return SHORTCUTS.flatMap(s => {
    if (s.advanced || (s.command?.kind === 'tool' && !toolAllowed(level, s.command.tool))) return []
    if (s.group !== 'edit') return [s]
    const modes = SIMPLE_LAYOUT_EDITS.has(s.id) ? s.modes : s.modes.filter(m => m !== 'layout')
    return modes.length ? [{ ...s, modes }] : []
  })
}

/** The command a key press runs in a mode, if any. Keys with Ctrl, Alt or Cmd are left to the browser. */
export function commandFor(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>,
  inMode: Mode,
  level: EditorLevel = 'advanced',
): Command | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
  return shortcutsFor(level).find(s => s.command && s.modes.includes(inMode) && s.match?.includes(key))?.command ?? null
}

/** The keys of a shortcut, as shown ("S"); undefined when it has none. */
export function keysOf(id: string): string | undefined {
  return SHORTCUTS.find(s => s.id === id)?.keys
}

/** A tooltip that ends with the shortcut's keys: "Start (S)". */
export function withKeys(label: string, id: string): string {
  const keys = keysOf(id)
  return keys ? `${label} (${keys})` : label
}

/** The keys for `aria-keyshortcuts` ("S", "Control+Z"), for keys a screen reader can name. */
export function ariaKeysOf(id: string): string | undefined {
  const keys = keysOf(id)
  if (!keys || keys.includes('click') || keys.includes('drag') || keys.includes(' keys')) return undefined
  if (keys === '+') return 'Plus'
  if (keys === '−') return '-'
  return keys.replaceAll('Ctrl', 'Control').replaceAll('Esc', 'Escape').replaceAll(', ', ' ')
}
