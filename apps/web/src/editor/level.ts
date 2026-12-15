// What the Simple editor offers, and what in an event was made with the Advanced one. Simple only hides:
// anything made in Advanced is still drawn and printed, but locked, so nothing is lost by switching.
import { type Course, DEFAULT_CELL_SIZE, type EventDoc, followsPage, followsSize, legKey } from '@course-setter/core'
import type { EditorLevel } from '../lib/profile.ts'
import type { BendRef, Tool } from './state.ts'

/** The tools of the Simple editor: start, controls and finish. */
export const SIMPLE_TOOLS: readonly Tool[] = ['select', 'start', 'control', 'finish']

export function toolAllowed(level: EditorLevel, tool: Tool): boolean {
  return level === 'advanced' || SIMPLE_TOOLS.includes(tool)
}

/** Stops the Simple editor places and edits; the others (crossing points, marked routes, map issue points) are Advanced. */
const SIMPLE_KINDS = new Set(['start', 'control', 'finish'])

/**
 * Whether an object on the map (a control or a special symbol, by id) is locked: in Simple, special
 * symbols and stops other than start, control and finish cannot be selected, moved or deleted.
 */
export function isLocked(level: EditorLevel, doc: EventDoc, id: string | null): boolean {
  if (level === 'advanced' || id === null) return false
  if (doc.specials.some(s => s.id === id)) return true
  const control = doc.controls.find(c => c.id === id)
  return control !== undefined && !SIMPLE_KINDS.has(control.kind)
}

/** Bend points are Advanced: in Simple they are drawn but cannot be selected, moved or removed. */
export function bendsLocked(level: EditorLevel): boolean {
  return level === 'simple'
}

/** The selection with anything locked at this level let go. */
export function allowedSelection(
  level: EditorLevel,
  doc: EventDoc,
  selection: { selected: string | null; bend: BendRef | null },
): { selected: string | null; bend: BendRef | null } {
  return {
    selected: isLocked(level, doc, selection.selected) ? null : selection.selected,
    bend: bendsLocked(level) ? null : selection.bend,
  }
}

/**
 * The bend points on a course's legs. Bends of a leg the course no longer has are kept (they come back
 * with the leg) but are not drawn, so they are not counted.
 */
function bendsOnLegs(course: Course): number {
  const legs = new Set(course.controls.slice(1).map((to, i) => legKey(course.controls[i] ?? '', to)))
  return Object.entries(course.bends).reduce((n, [key, points]) => n + (legs.has(key) ? points.length : 0), 0)
}

/** One kind of thing in an event that only the Advanced editor makes, with how many or where. */
export type AdvancedItem =
  | { kind: 'specials' | 'crossingPoints' | 'markedRoutes' | 'mapIssues' | 'bends' | 'whiteAreas'; count: number }
  | { kind: 'ownPrint' | 'ownLayout'; courses: string[] }
  | { kind: 'cellSize' | 'numberOutline' }

/**
 * What in the event was made with the Advanced editor, in the order the note lists it. Page layouts
 * are not listed: Simple puts them on with templates too (and shows them in Layout).
 */
export function advancedContent(doc: EventDoc): AdvancedItem[] {
  const items: AdvancedItem[] = []
  const count = (kind: 'specials' | 'crossingPoints' | 'markedRoutes' | 'mapIssues' | 'bends' | 'whiteAreas', n: number) => {
    if (n > 0) items.push({ kind, count: n })
  }
  const controls = (kind: string) => doc.controls.filter(c => c.kind === kind).length
  count('specials', doc.specials.length)
  count('crossingPoints', controls('crossingPoint'))
  count('markedRoutes', controls('markedRoute'))
  count('mapIssues', controls('mapIssue'))
  count(
    'bends',
    doc.courses.reduce((n, c) => n + bendsOnLegs(c), 0),
  )
  const ownAreas = doc.courses.reduce((n, c) => n + (c.print?.ownLayout?.whiteAreas?.length ?? 0), 0)
  count('whiteAreas', (doc.printLayout?.whiteAreas?.length ?? 0) + ownAreas)

  const ownPrint = doc.courses.filter(c => !followsPage(doc, c) || !followsSize(doc, c)).map(c => c.name)
  if (ownPrint.length) items.push({ kind: 'ownPrint', courses: ownPrint })
  const ownLayout = doc.courses
    .filter(c => c.print?.ownLayout !== undefined || Object.keys(c.print?.overrides ?? {}).length > 0)
    .map(c => c.name)
  if (ownLayout.length) items.push({ kind: 'ownLayout', courses: ownLayout })

  const cells = [doc.print?.descriptionCellSize, doc.allControls?.descriptionCellSize, ...doc.courses.map(c => c.descriptionCellSize)]
  if (cells.some(size => size !== undefined && size !== DEFAULT_CELL_SIZE)) items.push({ kind: 'cellSize' })
  if (doc.numberOutline) items.push({ kind: 'numberOutline' })
  return items
}
